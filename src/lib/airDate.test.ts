import { describe, expect, it } from 'vitest';
import type { AnimeMedia } from '../types';
import { airedEarlierToday, airsThisWeek, formatAirDate } from './airDate';

// Wednesday 7 January 2026, 20:00 local.
const NOW = Math.floor(new Date(2026, 0, 7, 20).getTime() / 1000);
const HOUR = 3600;
const DAY = 24 * HOUR;

const next = (until: number, episode: number) => ({ airingAt: NOW + until, timeUntilAiring: until, episode });
const show = (until: number, episode: number) =>
  ({ id: 1, nextAiringEpisode: next(until, episode) }) as unknown as AnimeMedia;

describe('airedEarlierToday', () => {
  it('reads next week, same weekday, as this week having aired', () => {
    expect(airedEarlierToday(next(7 * DAY - 2 * HOUR, 5), NOW)).toBe(true);
  });

  it('is not fooled by a premiere or a date weeks away', () => {
    expect(airedEarlierToday(next(7 * DAY - 2 * HOUR, 1), NOW)).toBe(false);
    expect(airedEarlierToday(next(21 * DAY - 2 * HOUR, 5), NOW)).toBe(false);
  });
});

describe('airsThisWeek', () => {
  it('takes the coming week and an episode that just aired', () => {
    expect(airsThisWeek(show(-HOUR, 4), NOW)).toBe(true);
    expect(airsThisWeek(show(HOUR, 1), NOW)).toBe(true);
    expect(airsThisWeek(show(6 * DAY, 1), NOW)).toBe(true);
    expect(airsThisWeek(show(7 * DAY - 2 * HOUR, 5), NOW)).toBe(true);
  });

  it('leaves out a premiere a week away and anything later', () => {
    expect(airsThisWeek(show(7 * DAY - 2 * HOUR, 1), NOW)).toBe(false);
    expect(airsThisWeek(show(9 * DAY, 5), NOW)).toBe(false);
  });
});

it('adds the date only when the weekday alone would mislead', () => {
  expect(formatAirDate(NOW + 2 * DAY, NOW)).not.toContain('Jan');
  expect(formatAirDate(NOW + 14 * DAY, NOW)).toContain('Jan 21');
});
