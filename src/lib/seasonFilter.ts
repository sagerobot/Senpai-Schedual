import type { AnimeMedia } from '../types';
import { displayTitle } from './displayTitle';
import { STREAMING_SITES, hasWatchSite } from './watchLinks';

/** AniList already returns a season most popular first, so that order is the default. */
export const SEASON_SORTS = [
  { id: 'popular', label: 'Most popular' },
  { id: 'score', label: 'Highest rated' },
  { id: 'title', label: 'A-Z' },
] as const;

export type SeasonSort = (typeof SEASON_SORTS)[number]['id'];

export interface SeasonFilters {
  search: string;
  /** Empty = any. */
  genre: string;
  /** One of STREAMING_SITES; empty = any. */
  site: string;
  sort: SeasonSort;
}

export interface FacetOption {
  value: string;
  /** Shows left if this option were picked, with every other filter as it is. */
  count: number;
}

export interface SeasonResult {
  shows: AnimeMedia[];
  genres: FacetOption[];
  sites: FacetOption[];
}

/** Anything the URL holds that isn't a sort falls back to the default. */
export function parseSeasonSort(raw: string | null): SeasonSort {
  return SEASON_SORTS.find((s) => s.id === raw)?.id ?? 'popular';
}

export function filterSeason(list: AnimeMedia[], { search, genre, site, sort }: SeasonFilters): SeasonResult {
  const term = search.trim().toLowerCase();
  const matching = term
    ? list.filter((a) => [a.title.userPreferred, a.title.english].some((t) => t?.toLowerCase().includes(term)))
    : list;
  const onSite = site ? matching.filter((a) => hasWatchSite(a.externalLinks, site)) : matching;
  const inGenre = genre ? matching.filter((a) => a.genres.includes(genre)) : matching;
  const shows = genre ? onSite.filter((a) => a.genres.includes(genre)) : onSite;

  // Options come from the whole season, so a pick never makes another vanish.
  // The current pick is always offered: it may have come from another season.
  const genreNames = new Set(list.flatMap((a) => a.genres));
  if (genre) genreNames.add(genre);
  const siteNames = STREAMING_SITES.filter((s) => s === site || list.some((a) => hasWatchSite(a.externalLinks, s)));

  return {
    shows: sortSeason(shows, sort),
    genres: [...genreNames]
      .sort()
      .map((value) => ({ value, count: onSite.filter((a) => a.genres.includes(value)).length })),
    sites: siteNames.map((value) => ({
      value,
      count: inGenre.filter((a) => hasWatchSite(a.externalLinks, value)).length,
    })),
  };
}

function sortSeason(shows: AnimeMedia[], sort: SeasonSort): AnimeMedia[] {
  switch (sort) {
    case 'popular':
      return shows;
    case 'score':
      // Unrated shows go last; ties keep the popularity order.
      return [...shows].sort((a, b) => (b.averageScore ?? -1) - (a.averageScore ?? -1));
    case 'title':
      return [...shows].sort((a, b) => displayTitle(a).localeCompare(displayTitle(b)));
  }
}
