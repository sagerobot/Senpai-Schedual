import type { QueryKey } from '@tanstack/react-query';
import type { SeasonSlug } from '../routes/season';

/**
 * Every query key in the app. Keys are built here and nowhere else so the
 * persistence allowlist below can be exhaustive by construction.
 */
export const queryKeys = {
  /** The current season + everything releasing — the schedule and watching views. */
  schedule: () => ['schedule', 'current'] as const,
  season: (year: number, season: SeasonSlug) => ['season', year, season] as const,
  /** The written summaries for one season's shows, out of its bundle. */
  seasonSummaries: (year: number, season: SeasonSlug) => ['seasonSummaries', year, season] as const,
  search: (term: string) => ['search', term] as const,
  /** One AniList media record, resolved through the id_in micro-batcher. */
  media: (id: number) => ['media', id] as const,
  /** One part of the detail modal; each source loads and is cached on its own. */
  showDetails: (id: number, part: 'kitsu' | 'synopsis' | 'summary') => ['showDetails', id, part] as const,
  /**
   * One franchise graph, stored under *every* member id — this family is the
   * series reverse map, which is why it is keyed by show and not by series.
   */
  seriesByShow: (showId: number) => ['series', 'byShow', showId] as const,
  /** The whole family, for the wholesale invalidation an override edit forces. */
  series: () => ['series'] as const,
  /** Every remembered r/anime episode sentiment, in one relayed file. */
  vibes: () => ['vibes'] as const,
};

/**
 * Query families written to localStorage. Search is deliberately absent:
 * results are cheap to re-run, worthless on the next visit, and would other-
 * wise grow the persisted blob by one entry per keystroke-debounced term.
 * Vibes are absent for the same reason from the other direction: the file is
 * served hot from the server's own memory, it is rewritten hourly, and it is
 * the largest single payload the app fetches. Season summaries likewise come
 * back with the bundle, and are text the storage quota should not carry.
 */
const PERSISTED_ROOTS: ReadonlySet<string> = new Set([
  'schedule',
  'season',
  'media',
  'showDetails',
  'series',
]);

export function isPersistedKey(key: QueryKey): boolean {
  return typeof key[0] === 'string' && PERSISTED_ROOTS.has(key[0]);
}
