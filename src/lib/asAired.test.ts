import { describe, expect, it } from 'vitest';
import type { AnimeMedia, EpisodeLog, LibraryEntry, LibraryStatus } from '../types';
import { episodeAirTime, likelyAsAired, undatedShows } from './asAired';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();
const NOW = day(2026, 12, 22);

const show = (over: Partial<AnimeMedia> = {}) =>
  ({
    id: 1,
    season: 'SPRING',
    seasonYear: 2020,
    startDate: { year: 2020, month: 4, day: 3 },
    endDate: { year: 2020, month: 6, day: 19 },
    episodes: 12,
    nextAiringEpisode: null,
    ...over,
  }) as unknown as AnimeMedia;

const log = (showId: number, episodeNumber: number, watchedAt: number): EpisodeLog => ({ showId, episodeNumber, watchedAt, score: null });

describe('episodeAirTime', () => {
  it('spreads a finished run from first to last episode', () => {
    expect(episodeAirTime(show(), 1, NOW)).toBe(day(2020, 4, 3));
    expect(episodeAirTime(show(), 12, NOW)).toBe(day(2020, 6, 19));
  });

  it('puts a whole-season drop on its one day', () => {
    expect(episodeAirTime(show({ endDate: { year: 2020, month: 4, day: 3 } }), 9, NOW)).toBe(day(2020, 4, 3));
  });

  it('falls back to the season, and never lands in the future', () => {
    expect(episodeAirTime(show({ startDate: null, endDate: null }), 1, NOW)).toBe(day(2020, 4, 1));
    expect(episodeAirTime(show({ startDate: { year: 2026, month: 12, day: 15 }, endDate: null }), 9, NOW)).toBe(NOW);
    expect(episodeAirTime(show({ startDate: null, season: null, seasonYear: null }), 1, NOW)).toBeNull();
  });
});

it('finds shows with undated episodes, or completed with none logged', () => {
  const entry = (showId: number, status: LibraryStatus) => ({ showId, status }) as LibraryEntry;
  const library = [entry(1, 'watching'), entry(2, 'completed'), entry(3, 'watching'), entry(4, 'completed'), entry(5, 'plan_to_watch')];
  const logs = [log(1, 1, 0), log(1, 2, NOW), log(3, 1, NOW), log(4, 1, NOW)];
  expect(undatedShows(library, logs).map((e) => e.showId)).toEqual([1, 2]);
});

describe('likelyAsAired', () => {
  it('goes by the MAL dates when there are any', () => {
    expect(likelyAsAired(show(), [], { start: day(2020, 4, 5), finish: day(2020, 6, 20) }, NOW)).toBe(true);
    expect(likelyAsAired(show(), [], { start: day(2020, 4, 5), finish: day(2023, 1, 2) }, NOW)).toBe(false);
    expect(likelyAsAired(show(), [], { start: null, finish: day(2020, 6, 25) }, NOW)).toBe(true);
    expect(likelyAsAired(show(), [], undefined, NOW)).toBe(false);
  });

  it('takes an episode logged as it came out as a sign', () => {
    expect(likelyAsAired(show(), [log(1, 1, 0), log(1, 12, day(2020, 6, 21))], undefined, NOW)).toBe(true);
    expect(likelyAsAired(show(), [log(1, 1, 0), log(1, 12, day(2024, 6, 21))], undefined, NOW)).toBe(false);
  });
});
