import { describe, expect, it } from 'vitest';
import type { AnimeMedia } from '../types';
import { filterSeason, parseSeasonSort, type SeasonFilters } from './seasonFilter';

const show = (id: number, title: string, genres: string[], sites: string[], averageScore: number | null) =>
  ({
    id,
    title: { english: title, romaji: title, userPreferred: title },
    genres,
    averageScore,
    externalLinks: sites.map((site) => ({ site, url: 'https://example.test', icon: null, color: null })),
  }) as unknown as AnimeMedia;

/** In AniList's order: most popular first. */
const SEASON = [
  show(1, 'Mecha Night', ['Action', 'Mecha'], ['Crunchyroll'], 70),
  show(2, 'Cafe Days', ['Romance'], ['Netflix', 'Crunchyroll JP'], null),
  show(3, 'Blade', ['Action'], ['Netflix'], 85),
  show(4, 'Another Night', ['Action', 'Romance'], [], 70),
];

const run = (filters: Partial<SeasonFilters>) =>
  filterSeason(SEASON, { search: '', genre: '', site: '', sort: 'popular', ...filters });
const ids = (filters: Partial<SeasonFilters>) => run(filters).shows.map((a) => a.id);

describe('filterSeason', () => {
  it('combines search, genre and streaming site', () => {
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ genre: 'Action' })).toEqual([1, 3, 4]);
    expect(ids({ genre: 'Action', site: 'Netflix' })).toEqual([3]);
    expect(ids({ genre: 'Action', search: ' night ' })).toEqual([1, 4]);
  });

  it('counts a regional link as the service', () => {
    expect(ids({ site: 'Crunchyroll' })).toEqual([1, 2]);
  });

  it('sorts unrated shows last and keeps ties in popularity order', () => {
    expect(ids({ sort: 'score' })).toEqual([3, 1, 4, 2]);
    expect(ids({ sort: 'title' })).toEqual([4, 3, 2, 1]);
  });

  it("makes each option's count what picking it yields", () => {
    const { genres, sites } = run({ genre: 'Action', site: 'Netflix' });
    expect(genres).toEqual([
      { value: 'Action', count: 1 },
      { value: 'Mecha', count: 0 },
      { value: 'Romance', count: 1 },
    ]);
    expect(sites).toEqual([
      { value: 'Crunchyroll', count: 1 },
      { value: 'Netflix', count: 1 },
    ]);
  });

  it('still offers a pick carried over from a season that had it', () => {
    const { genres, sites } = run({ genre: 'Sports', site: 'Hulu' });
    expect(genres).toContainEqual({ value: 'Sports', count: 0 });
    expect(sites).toContainEqual({ value: 'Hulu', count: 0 });
  });
});

it('falls back to popularity for a sort the URL made up', () => {
  expect(parseSeasonSort('score')).toBe('score');
  expect(parseSeasonSort('nope')).toBe('popular');
  expect(parseSeasonSort(null)).toBe('popular');
});
