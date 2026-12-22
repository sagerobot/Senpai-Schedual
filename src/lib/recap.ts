import { SEASON_SLUGS, currentSeason, isSeasonSlug, type SeasonSlug } from '../routes/season';
import type { AnimeMedia, EpisodeLog, LibraryEntry } from '../types';

/**
 * The season recap, pure. `groupBySeason` decides which season every watched
 * episode belongs to, once; `buildRecap` turns one season's share into the page.
 */

export interface RecapSeason {
  year: number;
  season: SeasonSlug;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How far a watch may stray over a season boundary and still count for the
 * show's own season: finales run into the new season, premieres jump ahead of it.
 */
const GRACE_DAYS = 14;

/** AniList leaves the runtime of many announced and older shows blank. */
const DEFAULT_EPISODE_MINUTES = 24;

/** Nobody finishes two episodes of a show within a second: that is a "watched up to here". */
const BULK_GAP_MS = 1000;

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

function showSeason(anime: AnimeMedia): RecapSeason | null {
  const slug = anime.season?.toLowerCase();
  if (slug && isSeasonSlug(slug) && anime.seasonYear) return { year: anime.seasonYear, season: slug };
  const { year, month } = anime.startDate ?? {};
  return year && month ? currentSeason(new Date(year, month - 1, 1)) : null;
}

/** Dated watches go by the calendar; undated ones (backfills, imports) by when the show aired. */
function seasonOfWatch(watchedAt: number, own: RecapSeason | null): RecapSeason | null {
  if (watchedAt <= 0) return own;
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
  /** Marked Completed without a single episode logged: the whole run counts. */
  completedUnlogged: boolean;
  /** Every episode logged, this season or before, or marked Completed. */
  finished: boolean;
}

export interface SeasonShare extends RecapSeason {
  shows: Map<number, ShowShare>;
}

export function groupBySeason(
  library: LibraryEntry[],
  logs: EpisodeLog[],
  media: AnimeMedia[],
): Map<string, SeasonShare> {
  const entries = new Map(library.map((entry) => [entry.showId, entry]));
  const logsByShow = new Map<number, EpisodeLog[]>();
  for (const log of logs) {
    const list = logsByShow.get(log.showId);
    if (list) list.push(log);
    else logsByShow.set(log.showId, [log]);
  }

  const seasons = new Map<string, SeasonShare>();
  const shareOf = (season: RecapSeason, anime: AnimeMedia, finished: boolean) => {
    const key = recapKey(season);
    let group = seasons.get(key);
    if (!group) seasons.set(key, (group = { ...season, shows: new Map() }));
    let share = group.shows.get(anime.id);
    if (!share) {
      share = { anime, entry: entries.get(anime.id), logs: [], completedUnlogged: false, finished };
      group.shows.set(anime.id, share);
    }
    return share;
  };

  for (const anime of media) {
    const own = showSeason(anime);
    const showLogs = logsByShow.get(anime.id) ?? [];
    const completed = entries.get(anime.id)?.status === 'completed';
    const finished = completed || (anime.episodes !== null && anime.episodes > 0 && showLogs.length >= anime.episodes);
    if (showLogs.length === 0) {
      if (completed && own) shareOf(own, anime, true).completedUnlogged = true;
      continue;
    }
    for (const log of showLogs) {
      const season = seasonOfWatch(log.watchedAt, own);
      if (season) shareOf(season, anime, finished).logs.push(log);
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
  /** Episodes with no known watch date, counted by when their show aired. */
  undated: number;
  type: RecapType | null;
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

export function buildRecap(share: SeasonShare, now = new Date()): Recap {
  const shows: RecapShow[] = [];
  const watchTimes: number[] = [];
  let undated = 0;

  for (const { anime, entry, logs, completedUnlogged, finished } of share.shows.values()) {
    const episodes = completedUnlogged ? (anime.episodes ?? 0) : logs.length;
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

    if (completedUnlogged) undated += episodes;
    const dated = logs.flatMap((l) => (l.watchedAt > 0 ? [l.watchedAt] : [])).sort((a, b) => a - b);
    undated += logs.length - dated.length;
    watchTimes.push(
      ...dated.filter(
        (t, i) => t - (dated[i - 1] ?? -Infinity) >= BULK_GAP_MS && (dated[i + 1] ?? Infinity) - t >= BULK_GAP_MS,
      ),
    );
  }
  shows.sort((a, b) => b.episodes - a.episodes || a.anime.id - b.anime.id);

  const episodes = shows.reduce((sum, s) => sum + s.episodes, 0);
  const allScores = shows.flatMap((s) => s.scored.map((e) => e.score));
  const ranking = rank(shows);
  const { weeks, busiestDay } = rhythm(share, watchTimes, now);

  const recap = {
    year: share.year,
    season: share.season,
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
    undated,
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
