import type { EpisodeLog } from '../types';

/** One import wrote all its logs in a single loop; a hand can't rate two shows this fast. */
const SAME_INSTANT_MS = 5;

/**
 * Until Dec 2026 a MAL import stamped every episode with the moment of the
 * import, so years of history read as watched that day. Logs of different shows
 * written in the same instant give such an import away; their time goes back to
 * 0, "watched, time unknown". Returns the same object when there is nothing to fix.
 */
export function clearImportDates(logs: Record<string, EpisodeLog>): Record<string, EpisodeLog> {
  const dated = Object.entries(logs)
    .filter(([, log]) => log.watchedAt > 0)
    .sort(([, a], [, b]) => a.watchedAt - b.watchedAt);
  const fixed: Record<string, EpisodeLog> = {};
  let start = 0;
  let severalShows = false;
  for (let i = 1; i <= dated.length; i++) {
    if (i < dated.length && dated[i][1].watchedAt - dated[i - 1][1].watchedAt <= SAME_INSTANT_MS) {
      severalShows ||= dated[i][1].showId !== dated[start][1].showId;
      continue;
    }
    if (severalShows) for (const [key, log] of dated.slice(start, i)) fixed[key] = { ...log, watchedAt: 0 };
    start = i;
    severalShows = false;
  }
  return Object.keys(fixed).length > 0 ? { ...logs, ...fixed } : logs;
}
