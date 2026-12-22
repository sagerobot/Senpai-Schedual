import { SEASON_SLUGS, currentSeason, isSeasonSlug, type SeasonSlug } from '../routes/season';
import type { AnimeMedia, EpisodeLog, LibraryEntry } from '../types';

const DAY_MS = 24 * 3600 * 1000;

/** How far a watch may trail an episode and still be "as it came out". */
const KEPT_UP_DAYS = 21;

/** When someone watched a show, from a MAL export. Either side may be missing. */
export interface WatchDates {
  start: number | null;
  finish: number | null;
}

export function showSeason(anime: AnimeMedia): { year: number; season: SeasonSlug } | null {
  const slug = anime.season?.toLowerCase();
  if (slug && isSeasonSlug(slug) && anime.seasonYear) return { year: anime.seasonYear, season: slug };
  const { year, month } = anime.startDate ?? {};
  return year && month ? currentSeason(new Date(year, month - 1, 1)) : null;
}

function firstAired(anime: AnimeMedia): number | null {
  const { year, month, day } = anime.startDate ?? {};
  if (year && month) return new Date(year, month - 1, day ?? 1).getTime();
  const own = showSeason(anime);
  return own && new Date(own.year, SEASON_SLUGS.indexOf(own.season) * 3, 1).getTime();
}

/**
 * Roughly when an episode came out: spread evenly over the run when its end or
 * next episode is known, else weekly. AniList has no dates for old episodes.
 */
export function episodeAirTime(anime: AnimeMedia, episode: number, now: number): number | null {
  const start = firstAired(anime);
  if (start === null) return null;
  const { year, month, day } = anime.endDate ?? {};
  const end = year && month ? new Date(year, month - 1, day ?? 1).getTime() : null;
  const next = anime.nextAiringEpisode;
  let step = 7 * DAY_MS;
  if (end !== null && anime.episodes && anime.episodes > 1) step = (end - start) / (anime.episodes - 1);
  else if (next && next.episode > 1) step = (next.airingAt * 1000 - start) / (next.episode - 1);
  return Math.min(start + (episode - 1) * Math.max(step, 0), end ?? now, now);
}

/** Library shows with watched episodes nobody knows the date of. */
export function undatedShows(library: LibraryEntry[], logs: EpisodeLog[]): LibraryEntry[] {
  const logged = new Set<number>();
  const undated = new Set<number>();
  for (const log of logs) {
    logged.add(log.showId);
    if (log.watchedAt <= 0) undated.add(log.showId);
  }
  return library.filter((e) => undated.has(e.showId) || (e.status === 'completed' && !logged.has(e.showId)));
}

/**
 * A guess to start the picker from: the MAL dates fit the run, or a later
 * episode was logged soon after it came out.
 */
export function likelyAsAired(anime: AnimeMedia, logs: EpisodeLog[], dates: WatchDates | undefined, now: number): boolean {
  const keptUp = (episode: number, watchedAt: number) => {
    const aired = episodeAirTime(anime, episode, now);
    return aired !== null && Math.abs(watchedAt - aired) <= KEPT_UP_DAYS * DAY_MS;
  };
  if (dates && (dates.start !== null || dates.finish !== null)) {
    return (
      (dates.start === null || keptUp(1, dates.start)) &&
      (dates.finish === null || keptUp(anime.episodes ?? 1, dates.finish))
    );
  }
  return logs.some((l) => l.watchedAt > 0 && keptUp(l.episodeNumber, l.watchedAt));
}
