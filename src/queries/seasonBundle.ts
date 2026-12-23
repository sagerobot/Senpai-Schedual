import { z } from 'zod';
import type { AnimeMedia } from '../api/anilist/schemas';
import { isBundleFresh, parseSeasonBundle, type SeasonBundle } from '../lib/seasonBundle';
import { currentSeason, type SeasonSlug } from '../routes/season';
import type { SeriesGraph } from '../series/labeling';
import { useUserData, type SeriesOverrides } from '../stores/userData';
import { queryClient } from './client';
import { queryKeys } from './keys';

/**
 * Bundle-first schedule loading.
 *
 * `GET /api/season` returns one precomputed file — the season's shows, their
 * franchise graphs, and their AI summaries — so a cold visitor pays one
 * same-origin request instead of ~25 rate-limited AniList round-trips.
 *
 * The governing rule is that **a missing, stale, or malformed bundle must never
 * make the app worse than it was without one.** Every failure path here returns
 * `null`, and `null` means "take the live path you would have taken anyway".
 * That is why nothing in this module throws and why the fetch carries its own
 * timeout: a server still loading the bundle upstream must not hold the
 * schedule hostage.
 */

/** The coming season has a file of its own, for the season picker. */
type BundleId = 'current' | 'next';
const ENDPOINTS: Record<BundleId, string> = { current: '/api/season', next: '/api/season/next' };

/**
 * Shorter than the server's own 15s upstream timeout, deliberately. If the
 * server is cold-loading the bundle, this visitor should start the live fetch
 * rather than wait; the next visitor gets the now-warm bundle.
 */
const REQUEST_TIMEOUT_MS = 10_000;

const responseSchema = z.object({ status: z.literal('ok'), bundle: z.unknown() });

/**
 * The bundle's own records, kept out of the query cache.
 *
 * Bundle shows carry `description`, which is exactly what the persisted query
 * cache must not hold (it was the bulk of the old quota problem). So the shows
 * handed to the cache are stripped, and the originals live here for the detail
 * modal to read instead of re-fetching them by id.
 */
interface BundleIndex {
  shows: Map<number, AnimeMedia>;
  summaries: Map<number, string>;
}
const held = new Map<BundleId, BundleIndex>();

/** The full AniList record (with synopsis) for a show a bundle covers. */
export function getBundleShow(showId: number): AnimeMedia | undefined {
  return held.get('current')?.shows.get(showId) ?? held.get('next')?.shows.get(showId);
}

/** The precomputed spoiler-free summary for a show, if a bundle has one. */
export function getBundleSummary(showId: number): string | undefined {
  return held.get('current')?.summaries.get(showId) ?? held.get('next')?.summaries.get(showId);
}

/** Test hook: forget everything a bundle left behind. */
export function resetSeasonBundle(): void {
  held.clear();
  requests.clear();
  warmed = null;
}

/**
 * Which bundle graphs may be primed, given the user's overrides.
 *
 * A user who merged or split a franchise has told us the bundle's version of it
 * is wrong. Priming it would overwrite their correction with the very graph
 * they rejected — and because the query cache *is* the series reverse map, that
 * wrong graph would then be handed to every member card.
 *
 * So any graph touching an override is skipped entirely and left to the live
 * resolver, which applies overrides properly. Three ways a graph is touched:
 * a member is a merge source, a member is a merge target, or a member is split.
 * Bundles themselves are override-free by construction — they are built once for
 * everyone.
 */
export function selectPrimableGraphs(graphs: SeriesGraph[], overrides: SeriesOverrides): SeriesGraph[] {
  const touched = new Set<number>(overrides.splits);
  for (const [source, target] of Object.entries(overrides.merges)) {
    touched.add(Number(source));
    touched.add(target);
  }
  if (touched.size === 0) return graphs;

  return graphs.filter((graph) => !graph.entries.some((entry) => touched.has(entry.id)));
}

/**
 * Seed the series query cache from the bundle.
 *
 * Every member id gets the same graph object, which is the invariant the
 * resolver relies on (`resolver.ts`: "the query cache is the reverse map").
 * Priming is unconditional for the graphs that pass the override filter —
 * React Query's structural sharing keeps the existing object when the incoming
 * graph is deep-equal, so re-priming an unchanged franchise costs no re-render.
 *
 * Returns the number of graphs primed, for logging.
 */
export function primeSeriesFromBundle(bundle: SeasonBundle): number {
  const overrides = useUserData.getState().overrides;
  const primable = selectPrimableGraphs(Object.values(bundle.seriesGraphs), overrides);

  for (const graph of primable) {
    for (const entry of graph.entries) {
      queryClient.setQueryData(queryKeys.seriesByShow(entry.id), graph);
    }
  }
  return primable.length;
}

/**
 * The shows that go into the query cache.
 *
 * Two adjustments, both of which keep a bundled show indistinguishable from a
 * freshly fetched one:
 *
 * - `description` is dropped, matching `MEDIA_FIELDS` — the persisted schedule
 *   must not carry synopses.
 * - `timeUntilAiring` is recomputed from `airingAt`. AniList's value is a
 *   countdown frozen at *its* response time; in a bundle built hours ago it
 *   would be hours wrong, and three views sort and label by it.
 */
function materializeShows(shows: AnimeMedia[], now = Date.now()): AnimeMedia[] {
  const nowSeconds = Math.floor(now / 1000);

  return shows.map((show) => {
    const next = show.nextAiringEpisode;
    const copy: AnimeMedia = { ...show };
    delete copy.description;
    if (next !== null) {
      copy.nextAiringEpisode = { ...next, timeUntilAiring: next.airingAt - nowSeconds };
    }
    return copy;
  });
}

function adopt(id: BundleId, bundle: SeasonBundle): void {
  const summaries = new Map(
    Object.entries(bundle.summaries).flatMap(([key, summary]) => {
      const showId = Number(key);
      return Number.isFinite(showId) ? [[showId, summary] as [number, string]] : [];
    }),
  );
  held.set(id, { shows: new Map(bundle.shows.map((show) => [show.id, show])), summaries });

  const primed = primeSeriesFromBundle(bundle);
  console.info(
    `[season] ${id} bundle ${bundle.generatedAt}: ${bundle.shows.length} shows, ${primed} series graphs, ${summaries.size} summaries`,
  );
}

/** One download serves the line-up and its summaries when both ask at once. */
const SHARE_MS = 60_000;
const requests = new Map<BundleId, { at: number; bundle: Promise<SeasonBundle | null> }>();

function loadBundle(id: BundleId): Promise<SeasonBundle | null> {
  const recent = requests.get(id);
  if (recent && Date.now() - recent.at < SHARE_MS) return recent.bundle;
  const request = {
    at: Date.now(),
    bundle: requestBundle(id).then((bundle) => {
      // A failure is not worth remembering: the next ask tries again.
      if (bundle === null) requests.delete(id);
      return bundle;
    }),
  };
  requests.set(id, request);
  return request.bundle;
}

let warmed: Promise<unknown> | null = null;

/**
 * Have the current bundle in memory, asking at most once per page load. A
 * schedule restored from localStorage is often fresh enough that nothing else
 * downloads the bundle, and the detail modal reads its text from it.
 */
export function warmSeasonBundle(): Promise<unknown> {
  warmed ??= held.has('current') ? Promise.resolve() : loadBundle('current');
  return warmed;
}

/** The current schedule from the bundle, or `null` to fetch AniList live. */
export async function loadScheduleFromBundle(): Promise<AnimeMedia[] | null> {
  const bundle = await loadBundle('current');
  return bundle && materializeShows(bundle.shows);
}

const covers = (bundle: SeasonBundle, year: number, season: SeasonSlug) =>
  bundle.season?.year === year && bundle.season.season === season;

/** The coming season's line-up, most awaited first, or `null` to fetch AniList live. */
export async function loadSeasonFromBundle(year: number, season: SeasonSlug): Promise<AnimeMedia[] | null> {
  const bundle = await loadBundle('next');
  return bundle && covers(bundle, year, season) ? materializeShows(bundle.shows) : null;
}

/** Written summaries by show id. Empty when no bundle covers this season. */
export async function loadSeasonSummaries(year: number, season: SeasonSlug): Promise<Record<string, string>> {
  const now = currentSeason();
  const isCurrent = now.year === year && now.season === season;
  const bundle = await loadBundle(isCurrent ? 'current' : 'next');
  return bundle && (isCurrent || covers(bundle, year, season)) ? bundle.summaries : {};
}

/**
 * Fetch one bundle and keep it, or `null` to fall back.
 *
 * `null` covers every non-ok outcome — no bundle configured (404), a network or
 * timeout failure, a payload that does not parse, and a bundle older than the
 * freshness gate. None of those are errors worth surfacing: the caller fetches
 * AniList live instead.
 */
async function requestBundle(id: BundleId): Promise<SeasonBundle | null> {
  let payload: unknown;
  try {
    const response = await fetch(ENDPOINTS[id], {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // 404 { status: "unavailable" } is the configured-off answer, not a failure.
    if (!response.ok) return null;
    payload = await response.json();
  } catch {
    return null;
  }

  const envelope = responseSchema.safeParse(payload);
  if (!envelope.success) return null;

  const bundle = parseSeasonBundle(envelope.data.bundle);
  if (bundle === null) {
    console.warn('[season] bundle failed validation; using the live path.');
    return null;
  }
  if (!isBundleFresh(bundle.generatedAt)) {
    console.warn(`[season] bundle from ${bundle.generatedAt} is stale; using the live path.`);
    return null;
  }
  if (bundle.shows.length === 0) return null;

  adopt(id, bundle);
  return bundle;
}
