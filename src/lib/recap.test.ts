import { describe, expect, it } from 'vitest';
import type { AnimeMedia, EpisodeLog, LibraryEntry } from '../types';
import { buildRecap, defaultRecapSeason, groupBySeason } from './recap';

const at = (y: number, m: number, d: number, h = 20) => new Date(y, m - 1, d, h).getTime();
const NOW = new Date(2026, 11, 22, 12);

const show = (id: number, over: Partial<AnimeMedia> = {}) =>
  ({
    id,
    title: { english: `Show ${id}`, romaji: null, userPreferred: null },
    season: 'FALL',
    seasonYear: 2026,
    startDate: null,
    episodes: 12,
    duration: 24,
    averageScore: 75,
    genres: ['Action'],
    ...over,
  }) as unknown as AnimeMedia;

const log = (showId: number, episodeNumber: number, watchedAt: number, score: number | null = null): EpisodeLog => ({
  showId,
  episodeNumber,
  watchedAt,
  score,
});

/** One log a week from Oct 5, scored in order. */
const run = (showId: number, scores: (number | null)[]) =>
  scores.map((score, i) => log(showId, i + 1, at(2026, 10, 5 + i * 7), score));

const entry = (showId: number, over: Partial<LibraryEntry> = {}): LibraryEntry => ({
  showId,
  idMal: null,
  status: 'watching',
  showScore: null,
  source: 'manual',
  ...over,
});

const fall = (library: LibraryEntry[], logs: EpisodeLog[], media: AnimeMedia[]) =>
  buildRecap(groupBySeason(library, logs, media).get('2026-fall')!, 'aired', NOW)!;

describe('which season an episode belongs to', () => {
  const seasonsOf = (logs: EpisodeLog[], media: AnimeMedia[]) =>
    Object.fromEntries([...groupBySeason([], logs, media)].map(([k, s]) => [k, [...s.aired.values(), ...s.older.values()].flatMap((x) => x.logs).length]));

  it('goes by the watch date, and splits a long-runner between seasons', () => {
    const longRunner = show(1, { season: 'FALL', seasonYear: 1999, episodes: null });
    expect(seasonsOf([log(1, 1, at(2026, 8, 1)), log(1, 2, at(2026, 11, 1))], [longRunner])).toEqual({
      '2026-summer': 1,
      '2026-fall': 1,
    });
  });

  it("keeps a late finale and an early premiere with their show's season", () => {
    const winter = show(2, { season: 'WINTER', seasonYear: 2027 });
    expect(seasonsOf([log(1, 12, at(2027, 1, 6)), log(2, 1, at(2026, 12, 29))], [show(1), winter])).toEqual({
      '2026-fall': 1,
      '2027-winter': 1,
    });
    expect(seasonsOf([log(1, 12, at(2027, 2, 6))], [show(1)])).toEqual({ '2027-winter': 1 });
  });

  it('leaves undated episodes out unless the show was watched as it aired', () => {
    const old = show(1, { season: null, seasonYear: null, startDate: { year: 2020, month: 4, day: 3 }, episodes: 24 });
    const undated = Array.from({ length: 24 }, (_, i) => log(1, i + 1, 0));
    expect(groupBySeason([entry(1, { status: 'completed' })], undated, [old]).size).toBe(0);
    expect(groupBySeason([entry(1, { watchedAsAired: false })], undated, [old]).size).toBe(0);

    const seasons = groupBySeason([entry(1, { watchedAsAired: true })], undated, [old]);
    expect([...seasons.keys()]).toEqual(['2020-spring', '2020-summer']);
    const counts = [...seasons.values()].map((s) => buildRecap(s, 'aired', NOW)!);
    expect(counts[0].episodes + counts[1].episodes).toBe(24);
    expect(counts[0]).toMatchObject({ weeks: [], busiestDay: null, estimated: counts[0].episodes });
  });
});

describe('aired that season, or only marked as watched in it', () => {
  const groupOf = (over: Partial<AnimeMedia>) => {
    const media = show(1, { season: 'SPRING', seasonYear: 2026, status: 'FINISHED', startDate: { year: 2026, month: 4, day: 5 }, ...over });
    return groupBySeason([], [log(1, 1, at(2026, 11, 1))], [media]).get('2026-fall')!.aired.has(1) ? 'aired' : 'older';
  };

  it('splits a backlog from what was on', () => {
    expect(groupOf({ season: 'FALL' })).toBe('aired');
    expect(groupOf({ endDate: { year: 2026, month: 6, day: 28 } })).toBe('older');
    expect(groupOf({ endDate: { year: 2026, month: 11, day: 20 }, episodes: 24 })).toBe('aired');
    expect(groupOf({ status: 'RELEASING', episodes: null })).toBe('aired');
  });

  it('does not count a run whose finale only just spilled over', () => {
    expect(groupOf({ season: 'SUMMER', endDate: { year: 2026, month: 10, day: 4 } })).toBe('older');
  });

  it('estimates the end of a run when none is known', () => {
    expect(groupOf({ episodes: 12 })).toBe('older');
    expect(groupOf({ episodes: 36 })).toBe('aired');
  });

  it("splits a long-runner's weekly episodes from a backlog filled in at once", () => {
    const longRunner = show(1, { season: 'FALL', seasonYear: 1999, status: 'RELEASING', episodes: null, startDate: { year: 1999, month: 10, day: 20 } });
    const backlog = Array.from({ length: 300 }, (_, i) => log(1, i + 1, at(2026, 11, 2) + i, 9));
    const weekly = [0, 7, 14].map((d, i) => log(1, 1140 + i, at(2026, 11, 8 + d), 8));
    const share = groupBySeason([], [...backlog, ...weekly], [longRunner]).get('2026-fall')!;
    expect(buildRecap(share, 'aired', NOW)).toMatchObject({ episodes: 3, averageScore: 8 });
    expect(buildRecap(share, 'older', NOW)).toMatchObject({ episodes: 300, weeks: [] });
  });

  it('keeps the totals apart', () => {
    const old = show(2, { season: 'SPRING', seasonYear: 2013, startDate: { year: 2013, month: 4, day: 7 } });
    const share = groupBySeason([], [...run(1, [8, 8]), ...run(2, [10, 10, 10])], [show(1), old]).get('2026-fall')!;
    expect(buildRecap(share, 'aired', NOW)).toMatchObject({ episodes: 2, averageScore: 8 });
    expect(buildRecap(share, 'older', NOW)).toMatchObject({ episodes: 3, averageScore: 10 });
    expect(buildRecap(groupBySeason([], run(1, [8]), [show(1)]).get('2026-fall')!, 'older', NOW)).toBeNull();
  });
});

describe('buildRecap', () => {
  it('counts finished shows, real runtimes and unlogged completions', () => {
    const recap = fall(
      [entry(1, { status: 'completed' }), entry(2, { status: 'completed', showScore: 8, watchedAsAired: true }), entry(3)],
      [...run(1, [9, 9]), ...run(3, [null])],
      [show(1), show(2, { episodes: 10, duration: 3 }), show(3, { duration: null })],
    );
    expect(recap.episodes).toBe(13);
    expect(recap.minutes).toBe(2 * 24 + 10 * 3 + 24);
    expect(recap.finished).toBe(2);
    expect(recap.estimated).toBe(10);
  });

  it('does not crown a show on one perfect episode', () => {
    const recap = fall([], [...run(1, [10]), ...run(2, [9, 9, 9])], [show(1), show(2)]);
    expect(recap.ranking.map((s) => s.anime.id)).toEqual([2]);
    expect(fall([], run(1, [10]), [show(1)]).ranking).toHaveLength(1);
  });

  it('finds the standout episode, the hot takes and the trends', () => {
    const recap = fall(
      [],
      [...run(1, [10, 10, 10, 10]), ...run(2, [5, 5, 9, 10]), ...run(3, [7, 7, 5, 5])],
      [show(1, { averageScore: 95 }), show(2, { averageScore: 60 }), show(3, { averageScore: 80 })],
    );
    expect(recap.bestEpisode).toMatchObject({ episode: 4, score: 10, perfectCount: 5 });
    expect(recap.bestEpisode?.show.anime.id).toBe(2);
    expect(recap.likedMore?.show.anime.id).toBe(2);
    expect(recap.likedLess?.show.anime.id).toBe(3);
    expect(recap.climbed).toMatchObject({ change: 4.5 });
    expect(recap.slipped).toMatchObject({ change: -2 });
  });

  it('leaves "watched up to here" out of the rhythm', () => {
    const bulk = Array.from({ length: 12 }, (_, i) => log(1, i + 1, at(2026, 11, 1) + (i > 5 ? 1 : 0)));
    const recap = fall([], bulk, [show(1)]);
    expect(recap.episodes).toBe(12);
    expect(recap.weeks).toEqual([]);
    expect(recap.busiestDay).toBeNull();
  });

  it('tells rating a backlog one by one from an evening of watching', () => {
    const everyMinutes = (gap: number, count: number) =>
      Array.from({ length: count }, (_, i) => log(1, i + 1, at(2026, 11, 1, 14) + i * gap * 60_000, 8));
    expect(fall([], everyMinutes(0.1, 12), [show(1)])).toMatchObject({ busiestDay: null, episodes: 12 });
    expect(fall([], everyMinutes(24, 9), [show(1)]).busiestDay?.episodes).toBe(9);
    expect(fall([], everyMinutes(1, 2), [show(1)]).busiestDay?.episodes).toBe(2);
  });

  it('leaves many shows rated in one sitting out of the rhythm, but not a few', () => {
    const sitting = (count: number) => {
      const ids = Array.from({ length: count }, (_, i) => i + 1);
      return fall([], ids.map((id) => log(id, 1, at(2026, 11, 1) + id * 5000, 8)), ids.map((id) => show(id)));
    };
    expect(sitting(12)).toMatchObject({ episodes: 12, busiestDay: null, weeks: [] });
    expect(sitting(4).busiestDay?.episodes).toBe(4);
  });

  it('charts only the weeks that have happened', () => {
    const recap = fall([], run(1, [8, 8]), [show(1)]);
    expect(recap.weeks).toHaveLength(12);
    expect(recap.weeks.slice(0, 2)).toEqual([1, 1]);
  });
});

it('recaps the old season until the new one has got going', () => {
  expect(defaultRecapSeason(new Date(2027, 0, 5))).toEqual({ year: 2026, season: 'fall' });
  expect(defaultRecapSeason(new Date(2027, 0, 20))).toEqual({ year: 2027, season: 'winter' });
});
