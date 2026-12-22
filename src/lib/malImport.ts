import { EpisodeLog, LibraryEntry, LibraryStatus } from '../types';
import { fetchAnimeByMalIds } from '../api/anilist/queries';
import type { WatchDates } from './asAired';
import { MalEntry, parseMalXml } from './malParser';

export interface MalImportResult {
  entries: LibraryEntry[];
  logs: EpisodeLog[];
  /** When each show was watched, for those the export has dates for. */
  dates: Map<number, WatchDates>;
  /** MAL entries that could not be matched to an AniList id. */
  failed: number;
}

/** The file itself is the problem; the message is written for the person who picked it. */
export class MalFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MalFileError';
  }
}

/** MAL numeric status codes → LibraryStatus. Unknown codes fall back to plan_to_watch. */
const MAL_STATUS_MAP: Record<number, LibraryStatus> = {
  1: 'watching',
  2: 'completed',
  3: 'on_hold',
  4: 'dropped',
  6: 'plan_to_watch',
};

/**
 * Pure mapping from parsed MAL entries to library entries + synthesized episode
 * logs (one log per watched episode, so imported history participates in
 * catch-up and recap). Exported separately so it is testable without the
 * network half.
 *
 * The logs carry `watchedAt: 0`, "watched, time unknown", like the onboarding
 * backfill. MAL doesn't say when each episode was seen, and stamping the import
 * time made Up Next call years of history "12 episodes this week".
 */
export function mapMalEntries(
  malEntries: MalEntry[],
  malToAnilist: Record<number, number>,
  now: number = Date.now(),
): MalImportResult {
  const entries: LibraryEntry[] = [];
  const logs: EpisodeLog[] = [];
  const dates = new Map<number, WatchDates>();
  let failed = 0;

  for (const entry of malEntries) {
    const showId = malToAnilist[entry.series_animedb_id];
    if (showId === undefined) {
      failed++;
      continue;
    }

    entries.push({
      showId,
      idMal: entry.series_animedb_id,
      status: MAL_STATUS_MAP[entry.my_status] ?? 'plan_to_watch',
      showScore: entry.my_score > 0 ? entry.my_score : null,
      source: 'mal_import',
      updatedAt: now,
    });

    if (entry.watched.start !== null || entry.watched.finish !== null) dates.set(showId, entry.watched);
    for (let episodeNumber = 1; episodeNumber <= entry.my_watched_episodes; episodeNumber++) {
      logs.push({ showId, episodeNumber, watchedAt: 0, score: null });
    }
  }

  return { entries, logs, dates, failed };
}

async function readFileText(file: File): Promise<string> {
  if (file.name.toLowerCase().endsWith('.gz')) {
    const ds = new DecompressionStream('gzip');
    const decompressed = file.stream().pipeThrough(ds);
    return await new Response(decompressed).text();
  }
  return await file.text();
}

/**
 * Parse a MAL XML export (transparently gunzipping `.gz`), batch-resolve MAL
 * ids to AniList ids, and map the result to library entries + logs. Throws a
 * MalFileError for an unusable file, or whatever the AniList resolution threw —
 * the caller owns the error UI.
 */
export async function importMalFile(
  file: File,
  onProgress?: (current: number, total: number) => void,
): Promise<MalImportResult> {
  let text: string;
  try {
    text = await readFileText(file);
  } catch {
    throw new MalFileError(
      'Could not read that file. Export your list from MyAnimeList as XML (or .xml.gz) and try again.',
    );
  }
  const malEntries = parseMalXml(text);
  if (malEntries.length === 0) {
    throw new MalFileError(
      'No anime found in that file. On MyAnimeList, export your anime list (not manga) and pick the .xml or .xml.gz it gives you.',
    );
  }
  onProgress?.(0, malEntries.length);

  const matched = await fetchAnimeByMalIds(
    malEntries.map((e) => e.series_animedb_id),
    onProgress,
  );

  const malToAnilist: Record<number, number> = {};
  for (const media of matched) {
    if (media.idMal != null) malToAnilist[media.idMal] = media.id;
  }

  return mapMalEntries(malEntries, malToAnilist);
}
