/** Season slug helpers shared by the router, the loader, and SeasonView. */

export const SEASON_SLUGS = ['winter', 'spring', 'summer', 'fall'] as const;
export type SeasonSlug = (typeof SEASON_SLUGS)[number];

/** AniList's `MediaSeason` enum values, in calendar order. */
export const SEASONS = ['WINTER', 'SPRING', 'SUMMER', 'FALL'] as const;

/** Earliest year the archive pager will accept. AniList has nothing usable before this. */
const MIN_SEASON_YEAR = 1940;

/**
 * Latest year the archive will page to. Announcements rarely reach further
 * than a year out, so anything beyond this is guaranteed-empty pages.
 */
export function maxSeasonYear(date = new Date()): number {
  return date.getFullYear() + 1;
}

export function currentSeason(date = new Date()): { year: number; season: SeasonSlug } {
  const month = date.getMonth();
  const season: SeasonSlug =
    month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'fall' : 'winter';
  return { year: date.getFullYear(), season };
}

/** The season after the given one; fall rolls into next year's winter. */
export function seasonAfter({ year, season }: { year: number; season: SeasonSlug }): {
  year: number;
  season: SeasonSlug;
} {
  const i = SEASON_SLUGS.indexOf(season);
  return i === SEASON_SLUGS.length - 1 ? { year: year + 1, season: 'winter' } : { year, season: SEASON_SLUGS[i + 1] };
}

/** The season after the current one. */
export function nextSeason(date = new Date()): { year: number; season: SeasonSlug } {
  return seasonAfter(currentSeason(date));
}

/** A season's first day, local midnight. */
export function seasonStart({ year, season }: { year: number; season: SeasonSlug }): Date {
  return new Date(year, SEASON_SLUGS.indexOf(season) * 3, 1);
}

/** Premieres keep coming for about this long; after it the picker has little left to ask. */
const PICKER_DAYS = 28;

/** Is this season one to pick shows for: still ahead, or in its first weeks? */
export function isPickingSeason(target: { year: number; season: SeasonSlug }, date = new Date()): boolean {
  const order = compareSeasons(target, currentSeason(date));
  if (order !== 0) return order > 0;
  return date.getTime() - seasonStart(target).getTime() < PICKER_DAYS * 24 * 3600 * 1000;
}

/** The season before the given one; winter rolls back into last year's fall. */
export function previousSeason({ year, season }: { year: number; season: SeasonSlug }): {
  year: number;
  season: SeasonSlug;
} {
  const i = SEASON_SLUGS.indexOf(season);
  return i === 0 ? { year: year - 1, season: 'fall' } : { year, season: SEASON_SLUGS[i - 1] };
}

/**
 * Whole days (rounded up) until the next season's first day, local time — the
 * same month-based boundary currentSeason uses, so the two never disagree.
 */
export function daysUntilNextSeason(date = new Date()): number {
  const next = nextSeason(date);
  // Calendar dates compared in UTC: a local span is an hour off across a DST change.
  const start = Date.UTC(next.year, SEASON_SLUGS.indexOf(next.season) * 3, 1);
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return (start - today) / (24 * 3600 * 1000);
}

/** Orders seasons: negative when `a` comes before `b`. */
export function compareSeasons(
  a: { year: number; season: SeasonSlug },
  b: { year: number; season: SeasonSlug },
): number {
  return a.year - b.year || SEASON_SLUGS.indexOf(a.season) - SEASON_SLUGS.indexOf(b.season);
}

/** "Fall 2026". */
export function seasonLabel({ year, season }: { year: number; season: SeasonSlug }): string {
  return `${season[0].toUpperCase()}${season.slice(1)} ${year}`;
}

export function seasonPath(year: number, season: string): string {
  return `/season/${year}/${season.toLowerCase()}`;
}

export function recapPath({ year, season }: { year: number; season: SeasonSlug }): string {
  return `/recap/${year}/${season}`;
}

export function currentSeasonPath(date = new Date()): string {
  const { year, season } = currentSeason(date);
  return seasonPath(year, season);
}

export function isSeasonSlug(value: string): value is SeasonSlug {
  return (SEASON_SLUGS as readonly string[]).includes(value);
}

/** `null` when the pair is not a season this app will render. */
export function parseSeasonParams(
  yearParam: string | undefined,
  seasonParam: string | undefined,
  date = new Date(),
): { year: number; season: SeasonSlug } | null {
  const year = Number(yearParam);
  const slug = (seasonParam ?? '').toLowerCase();
  if (!Number.isInteger(year) || year < MIN_SEASON_YEAR || year > maxSeasonYear(date)) return null;
  if (!isSeasonSlug(slug)) return null;
  return { year, season: slug };
}
