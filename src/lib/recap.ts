import { SEASON_SLUGS, currentSeason, type SeasonSlug } from '../routes/season';
import type { AnimeMedia, EpisodeLog, LibraryEntry } from '../types';
import { episodeAirTime, showSeason } from './asAired';

/**
 * The season recap, pure. `groupBySeason` decides which season every watched
 * episode belongs to, once; `buildRecap` turns one season's share into the page.
 */

export interface RecapSeason {
  year: number;
  season: SeasonSlug;
}

/**
 * `aired` ran during the season; `older` had already ended and was only marked
 * as watched in it. Rating a backlog says nothing about what someone was
 * watching that season, so the two never share a total. A long-runner still on
 * air can sit in both: its weekly episodes here, a filled-in backlog there.
 */
export type RecapGroup = 'aired' | 'older';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How far a watch may stray over a season boundary and still count for the
 * show's own season: finales run into the new season, premieres jump ahead of it.
 */
const GRACE_DAYS = 14;

/** AniList leaves the runtime of many announced and older shows blank. */
const DEFAULT_EPISODE_MINUTES = 24;

/**
 * Three or more episodes of one show, each logged within minutes of the last,
 * is someone filling in the past. Two can be a double bill rated at the end.
 */
const BULK_GAP_MS = 5 * 60 * 1000;
const MIN_BULK_EPISODES = 3;
/** The same across shows. Higher, since an evening's few shows may all be rated at bedtime. */
const MIN_BULK_SITTING = 8;

/** One perfect premiere must not outrank a season of nines. */
const MIN_EPISODES_TO_RANK = 3;

/** Score points between the halves of a run before it counts as a trend. */
const TREND_POINTS = 0.7;
const MIN_SCORES_FOR_TREND = 4;

/** Points away from AniList's average before an opinion is a hot take. */
const HOT_TAKE_POINTS = 1;

const MIN_EPISODES_FOR_TYPE = 5;

export function recapKey({ year, season }: RecapSeason): string {
  return `${year}-${season}`;
}

/** The season people want recapped: the last one, until the new one has got going. */
export function defaultRecapSeason(date = new Date()): RecapSeason {
  return currentSeason(new Date(date.getTime() - GRACE_DAYS * DAY_MS));
}

/** Was a show from an earlier season still on in this one? A finale just spilling over doesn't count. */
function airedDuring(anime: AnimeMedia, { year, season }: RecapSeason): boolean {
  const start = anime.startDate;
  if (!start?.year || !start.month) return false;
  const seasonMonth = SEASON_SLUGS.indexOf(season) * 3;
  const startedAt = new Date(start.year, start.month - 1, start.day ?? 1);
  if (startedAt >= new Date(year, seasonMonth + 3, 1)) return false;
  if (anime.status === 'RELEASING') return true;
  const end = anime.endDate;
  const endedAt =
    end?.year && end.month
      ? new Date(end.year, end.month - 1, end.day ?? 1).getTime()
      : // Records cached before end dates were fetched: assume weekly episodes.
        startedAt.getTime() + ((anime.episodes ?? 1) - 1) * 7 * DAY_MS;
  return endedAt >= new Date(year, seasonMonth, 1 + GRACE_DAYS).getTime();
}

/** The calendar decides, but a late finale or early premiere stays with its show. */
function seasonOfWatch(watchedAt: number, own: RecapSeason | null): RecapSeason {
  if (own) {
    const nearby = [-GRACE_DAYS, GRACE_DAYS].map((days) => recapKey(currentSeason(new Date(watchedAt + days * DAY_MS))));
    if (nearby.includes(recapKey(own))) return own;
  }
  return currentSeason(new Date(watchedAt));
}

interface ShowShare {
  anime: AnimeMedia;
  entry: LibraryEntry | undefined;
  logs: EpisodeLog[];
  /** When its episodes were watched, leaving out any that were filled in later. */
  watchTimes: number[];
  /** Every episode logged, this season or before, or marked Completed. */
  finished: boolean;
}

export interface SeasonShare extends RecapSeason, Record<RecapGroup, Map<number, ShowShare>> {}

/** The logs that were filled in after the fact: `minimum` or more in one go. */
function bulkLogs(logs: EpisodeLog[], minimum: number): Set<EpisodeLog> {
  const sorted = logs.filter((l) => l.watchedAt > 0).sort((a, b) => a.watchedAt - b.watchedAt);
  const bulk = new Set<EpisodeLog>();
  let start = 0;
  for (let i = 1; i <= sorted.length; i++) {
    if (i < sorted.length && sorted[i].watchedAt - sorted[i - 1].watchedAt < BULK_GAP_MS) continue;
    if (i - start >= minimum) for (const log of sorted.slice(start, i)) bulk.add(log);
    start = i;
  }
  return bulk;
}

/**
 * Only episodes with a known time belong to a season. Undated ones (imports,
 * backfills) count when the user said they watched the show as it aired.
 */
export function groupBySeason(
  library: LibraryEntry[],
  logs: EpisodeLog[],
  media: AnimeMedia[],
  now = Date.now(),
): Map<string, SeasonShare> {
  const entries = new Map(library.map((entry) => [entry.showId, entry]));
  const logsByShow = new Map<number, EpisodeLog[]>();
  for (const log of logs) {
    const list = logsByShow.get(log.showId);
    if (list) list.push(log);
    else logsByShow.set(log.showId, [log]);
  }

  const sittings = bulkLogs(logs, MIN_BULK_SITTING);
  const seasons = new Map<string, SeasonShare>();
  const shareOf = (season: RecapSeason, group: RecapGroup, anime: AnimeMedia, finished: boolean) => {
    const key = recapKey(season);
    let seasonShare = seasons.get(key);
    if (!seasonShare) seasons.set(key, (seasonShare = { ...season, aired: new Map(), older: new Map() }));
    let share = seasonShare[group].get(anime.id);
    if (!share) {
      share = { anime, entry: entries.get(anime.id), logs: [], watchTimes: [], finished };
      seasonShare[group].set(anime.id, share);
    }
    return share;
  };

  for (const anime of media) {
    const own = showSeason(anime);
    const entry = entries.get(anime.id);
    const completed = entry?.status === 'completed';
    let showLogs = logsByShow.get(anime.id) ?? [];
    if (showLogs.length === 0 && completed) {
      // Marked Completed without logging an episode: the whole run, undated.
      showLogs = Array.from({ length: anime.episodes ?? 0 }, (_, i) => ({
        showId: anime.id,
        episodeNumber: i + 1,
        watchedAt: 0,
        score: null,
      }));
    }
    const finished = completed || (anime.episodes !== null && anime.episodes > 0 && showLogs.length >= anime.episodes);
    const bulk = bulkLogs(showLogs, MIN_BULK_EPISODES);
    for (const log of showLogs) {
      if (log.watchedAt <= 0) {
        const airedAt = entry?.watchedAsAired ? episodeAirTime(anime, log.episodeNumber, now) : null;
        if (airedAt !== null) shareOf(seasonOfWatch(airedAt, own), 'aired', anime, finished).logs.push(log);
        continue;
      }
      const season = seasonOfWatch(log.watchedAt, own);
      // Catching up on the season's own show is watching it; on a show from before, it's backlog.
      const isOwn = own !== null && recapKey(own) === recapKey(season);
      const aired = isOwn || (!bulk.has(log) && airedDuring(anime, season));
      const share = shareOf(season, aired ? 'aired' : 'older', anime, finished);
      share.logs.push(log);
      if (!bulk.has(log) && !sittings.has(log)) share.watchTimes.push(log.watchedAt);
    }
  }
  return seasons;
}

export interface RecapShow {
  anime: AnimeMedia;
  episodes: number;
  minutes: number;
  finished: boolean;
  /** The show's own score when set, else the average of this season's episode scores. */
  score: number | null;
  /** This season's scored episodes, in episode order. */
  scored: { episode: number; score: number }[];
}

export interface RecapType {
  title: string;
  /** The numbers that earned it. */
  reason: string;
}

export interface Recap extends RecapSeason {
  group: RecapGroup;
  episodes: number;
  minutes: number;
  finished: number;
  averageScore: number | null;
  /** Everything watched, most episodes first. */
  shows: RecapShow[];
  /** Scored shows, best first. */
  ranking: RecapShow[];
  bestEpisode: { show: RecapShow; episode: number; score: number; perfectCount: number } | null;
  /** Your score minus AniList's, out of 10. */
  likedMore: { show: RecapShow; difference: number } | null;
  likedLess: { show: RecapShow; difference: number } | null;
  climbed: { show: RecapShow; change: number } | null;
  slipped: { show: RecapShow; change: number } | null;
  /** Share of the episodes watched, 0-1; one show counts toward each of its genres. */
  genres: { name: string; share: number }[];
  /** Episodes per week of the season; empty when nothing carries a real date. */
  weeks: number[];
  busiestDay: { date: Date; episodes: number } | null;
  /** Episodes with no watch date, placed by when they aired. */
  estimated: number;
  type: RecapType | null;
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** One group's half of a season; null when it holds no shows. */
export function buildRecap(share: SeasonShare, group: RecapGroup, now = new Date()): Recap | null {
  const shows: RecapShow[] = [];
  const watchTimes: number[] = [];
  let estimated = 0;

  for (const { anime, entry, logs, watchTimes: times, finished } of share[group].values()) {
    const episodes = logs.length;
    const scored = logs
      .flatMap((l) => (l.score === null ? [] : [{ episode: l.episodeNumber, score: l.score }]))
      .sort((a, b) => a.episode - b.episode);
    shows.push({
      anime,
      episodes,
      minutes: episodes * (anime.duration || DEFAULT_EPISODE_MINUTES),
      finished,
      score: entry?.showScore ?? (scored.length > 0 ? mean(scored.map((s) => s.score)) : null),
      scored,
    });

    estimated += logs.filter((l) => l.watchedAt <= 0).length;
    watchTimes.push(...times);
  }
  if (shows.length === 0) return null;
  shows.sort((a, b) => b.episodes - a.episodes || a.anime.id - b.anime.id);

  const episodes = shows.reduce((sum, s) => sum + s.episodes, 0);
  const allScores = shows.flatMap((s) => s.scored.map((e) => e.score));
  const ranking = rank(shows);
  const { weeks, busiestDay } = rhythm(share, watchTimes, now);

  const recap = {
    year: share.year,
    season: share.season,
    group,
    episodes,
    minutes: shows.reduce((sum, s) => sum + s.minutes, 0),
    finished: shows.filter((s) => s.finished).length,
    averageScore: allScores.length > 0 ? mean(allScores) : ranking.length > 0 ? mean(ranking.map((s) => s.score!)) : null,
    shows,
    ranking,
    bestEpisode: findBestEpisode(shows),
    ...hotTakes(ranking),
    ...trends(shows),
    genres: genreShares(shows, episodes),
    weeks,
    busiestDay,
    estimated,
  };
  return { ...recap, type: watcherType(recap, allScores.length) };
}

function rank(shows: RecapShow[]): RecapShow[] {
  const scored = shows.filter((s) => s.score !== null);
  // A finished film is one episode and still a full opinion.
  const proven = scored.filter((s) => s.finished || s.episodes >= MIN_EPISODES_TO_RANK);
  return (proven.length > 0 ? proven : scored).sort(
    (a, b) => b.score! - a.score! || b.scored.length - a.scored.length || b.episodes - a.episodes,
  );
}

/** The top score; among equals, the one that stood furthest above its own show. */
function findBestEpisode(shows: RecapShow[]): Recap['bestEpisode'] {
  let best: { show: RecapShow; episode: number; score: number; lift: number } | null = null;
  let perfectCount = 0;
  for (const show of shows) {
    if (show.scored.length === 0) continue;
    const average = mean(show.scored.map((s) => s.score));
    for (const { episode, score } of show.scored) {
      if (score === 10) perfectCount++;
      const lift = score - average;
      if (!best || score > best.score || (score === best.score && lift > best.lift)) best = { show, episode, score, lift };
    }
  }
  return best && { show: best.show, episode: best.episode, score: best.score, perfectCount };
}

function hotTakes(ranking: RecapShow[]): Pick<Recap, 'likedMore' | 'likedLess'> {
  const takes = ranking
    .flatMap((show) =>
      show.anime.averageScore ? [{ show, difference: show.score! - show.anime.averageScore / 10 }] : [],
    )
    .sort((a, b) => b.difference - a.difference);
  const most = takes.at(0);
  const least = takes.at(-1);
  return {
    likedMore: most && most.difference >= HOT_TAKE_POINTS ? most : null,
    likedLess: least && least.difference <= -HOT_TAKE_POINTS ? least : null,
  };
}

/** The second half of a run against the first, so one odd episode isn't a trend. */
function trends(shows: RecapShow[]): Pick<Recap, 'climbed' | 'slipped'> {
  const changes = shows
    .filter((s) => s.scored.length >= MIN_SCORES_FOR_TREND)
    .map((show) => {
      const scores = show.scored.map((s) => s.score);
      const half = Math.floor(scores.length / 2);
      return { show, change: mean(scores.slice(-half)) - mean(scores.slice(0, half)) };
    })
    .sort((a, b) => b.change - a.change);
  const up = changes.at(0);
  const down = changes.at(-1);
  return {
    climbed: up && up.change >= TREND_POINTS ? up : null,
    slipped: down && down.change <= -TREND_POINTS ? down : null,
  };
}

function genreShares(shows: RecapShow[], episodes: number): Recap['genres'] {
  if (episodes === 0) return [];
  const counts = new Map<string, number>();
  for (const show of shows) {
    for (const genre of show.anime.genres) counts.set(genre, (counts.get(genre) ?? 0) + show.episodes);
  }
  return [...counts]
    .filter(([, count]) => count > 0)
    .map(([name, count]) => ({ name, share: count / episodes }))
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
}

/** Calendar day number, free of the hour a DST change adds or drops. */
const dayNumber = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS;

function rhythm({ year, season }: RecapSeason, times: number[], now: Date): Pick<Recap, 'weeks' | 'busiestDay'> {
  if (times.length === 0) return { weeks: [], busiestDay: null };
  const startMonth = SEASON_SLUGS.indexOf(season) * 3;
  const first = dayNumber(new Date(year, startMonth, 1));
  const last = Math.max(first, Math.min(dayNumber(new Date(year, startMonth + 3, 0)), dayNumber(now)));
  const weeks = new Array<number>(Math.floor((last - first) / 7) + 1).fill(0);
  const days = new Map<number, { date: Date; episodes: number }>();
  for (const time of times) {
    const date = new Date(time);
    const day = dayNumber(date);
    // Grace-period watches land in the season's first or last week.
    weeks[Math.min(weeks.length - 1, Math.max(0, Math.floor((day - first) / 7)))]++;
    const seen = days.get(day);
    if (seen) seen.episodes++;
    else days.set(day, { date, episodes: 1 });
  }
  const busiestDay = [...days.values()].reduce((a, b) => (b.episodes > a.episodes ? b : a));
  return { weeks, busiestDay: busiestDay.episodes > 1 ? busiestDay : null };
}

/** First match wins, rarest first. Every type states the numbers behind it. */
function watcherType(recap: Omit<Recap, 'type'>, scoredCount: number): RecapType | null {
  const { episodes, shows, finished, averageScore, busiestDay, genres, weeks } = recap;
  if (episodes < MIN_EPISODES_FOR_TYPE) return null;
  if (busiestDay && busiestDay.episodes >= 8) {
    return { title: 'The Binger', reason: `${busiestDay.episodes} episodes in a single day` };
  }
  if (averageScore !== null && scoredCount >= 10) {
    if (averageScore <= 6.5) return { title: 'The Tough Critic', reason: `A ${averageScore.toFixed(1)} average. Nothing gets off easy` };
    if (averageScore >= 9) return { title: 'The Big Heart', reason: `A ${averageScore.toFixed(1)} average. You know what you love` };
  }
  if (finished >= 3 && finished / shows.length >= 0.7) {
    return { title: 'The Finisher', reason: `${finished} of ${shows.length} shows watched to the end` };
  }
  if (shows.length >= 6 && genres.length >= 10) {
    return { title: 'The Explorer', reason: `${shows.length} shows across ${genres.length} genres` };
  }
  const activeWeeks = weeks.filter((n) => n > 0).length;
  if (weeks.length >= 4 && activeWeeks / weeks.length >= 0.75) {
    return { title: 'The Regular', reason: `Watched something in ${activeWeeks} of ${weeks.length} weeks` };
  }
  if (shows.length <= 3) {
    return { title: 'The Loyalist', reason: `${episodes} episodes, ${shows.length === 1 ? 'one show' : `just ${shows.length} shows`}` };
  }
  return genres.length > 0
    ? { title: `The ${genres[0].name} Fan`, reason: `${Math.round(genres[0].share * 100)}% of your episodes` }
    : null;
}
