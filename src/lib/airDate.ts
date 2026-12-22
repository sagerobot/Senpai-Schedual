import type { AnimeMedia } from '../types';

/**
 * Where an air time sits relative to today, for surfaces that label by weekday.
 *
 * A weekday only means something inside a week. `nextAiringEpisode` can be a
 * month out (a premiere, a holiday break), and reading its weekday alone puts a
 * January premiere under "Today". Everything here is local time; the week is an
 * exact seven days, so a DST change can't move an episode in or out of it.
 */

const DAY_SEC = 24 * 3600;
const WEEK_SEC = 7 * DAY_SEC;

type NextEpisode = NonNullable<AnimeMedia['nextAiringEpisode']>;

function sameWeekday(airingAt: number, nowSec: number): boolean {
  return new Date(airingAt * 1000).getDay() === new Date(nowSec * 1000).getDay();
}

/**
 * The schedule has already moved on to next week's episode, so the previous one
 * aired earlier today. Never true for an episode 1: nothing came before it.
 */
export function airedEarlierToday(next: NextEpisode, nowSec: number): boolean {
  const until = next.airingAt - nowSec;
  return next.episode > 1 && until > DAY_SEC && until <= WEEK_SEC && sameWeekday(next.airingAt, nowSec);
}

/** Does this show belong in the seven-day grid that starts today? */
export function airsThisWeek(anime: AnimeMedia, nowSec: number): boolean {
  const next = anime.nextAiringEpisode;
  if (!next) return false;
  const until = next.airingAt - nowSec;
  if (until <= DAY_SEC) return true;
  // This time next week lands on today's column, which is right only when it
  // stands in for an episode that aired today.
  return until <= WEEK_SEC && (!sameWeekday(next.airingAt, nowSec) || airedEarlierToday(next, nowSec));
}

/** "Sat 9:00 AM", with the date added once the weekday alone would mislead. */
export function formatAirDate(airingAt: number, nowSec: number): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    ...(airingAt - nowSec > WEEK_SEC ? ({ month: 'short', day: 'numeric' } as const) : {}),
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(airingAt * 1000));
}
