import type { SeriesGraph } from '../series/labeling';
import type { AnimeMedia, LibraryEntry } from '../types';
import { latestAiredEpisode } from './aired';
import { displayTitle } from './displayTitle';
import { OWNING_STATUSES } from './dropAudience';
import { STREAMING_SITES } from './watchLinks';

/**
 * The pure half of the season picker: when a show starts, which day it goes
 * under, how big its card is, and what a returning fan still has to watch.
 * Clock in, data out.
 */

const DAY_MS = 24 * 3600 * 1000;

/** `at` is ms, local time. `day` is a date without a time; `month` a month without a day. */
export type Premiere =
  | { kind: 'time'; at: number }
  | { kind: 'day'; at: number }
  | { kind: 'month'; at: number }
  | { kind: 'none' };

export function premiereOf(anime: AnimeMedia): Premiere {
  const next = anime.nextAiringEpisode;
  if (next?.episode === 1) return { kind: 'time', at: next.airingAt * 1000 };
  const { year, month, day } = anime.startDate ?? {};
  if (!year || !month) return { kind: 'none' };
  return day
    ? { kind: 'day', at: new Date(year, month - 1, day).getTime() }
    : { kind: 'month', at: new Date(year, month - 1, 1).getTime() };
}

/** Episode 1 is out. An announced day that has passed is not proof; an episode is. */
export function hasStarted(anime: AnimeMedia, now: number): boolean {
  if (anime.nextAiringEpisode) return latestAiredEpisode(anime, Math.floor(now / 1000)) !== null;
  return anime.status === 'RELEASING' || anime.status === 'FINISHED';
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-US', options);
  return (at: number) => f.format(at);
};
const monthDay = format({ month: 'short', day: 'numeric' });
const weekdayDay = format({ weekday: 'short', month: 'short', day: 'numeric' });
const month = format({ month: 'long' });
const clock = format({ hour: 'numeric', minute: '2-digit' });

/** "Wed, Jan 13, 5:30 AM"; `short` drops the weekday and the time for a small card. */
export function premiereText(anime: AnimeMedia, now: number, short = false): string {
  const premiere = premiereOf(anime);
  if (premiere.kind === 'none') return hasStarted(anime, now) ? 'Already started' : 'No date yet';
  if (premiere.kind === 'month') return month(premiere.at);
  if (hasStarted(anime, now)) return `Started ${monthDay(premiere.at)}`;
  if (short) return monthDay(premiere.at);
  return premiere.kind === 'time' ? `${weekdayDay(premiere.at)}, ${clock(premiere.at)}` : weekdayDay(premiere.at);
}

/** What a card says under a date heading, where the day is already known. */
export function premiereClock(anime: AnimeMedia): string {
  const premiere = premiereOf(anime);
  return premiere.kind === 'time' ? clock(premiere.at) : 'Time not set';
}

// ---- What is on the page ---------------------------------------------------

/** Films, specials and extras premiere in cinemas or as bonuses; they are no weekly pick. */
const ONE_OFF_FORMATS = new Set(['MOVIE', 'SPECIAL', 'OVA', 'MUSIC']);
export const isOneOff = (anime: AnimeMedia) => ONE_OFF_FORMATS.has(anime.format ?? '');

/** Services built around mature anime. */
const MATURE_SITES = ['OceanVeil', 'FAKKU', 'Coolmic'];
export function matureSite(anime: AnimeMedia): string | null {
  const sites = (anime.externalLinks ?? []).map((l) => l.site.toLowerCase());
  if (sites.some((site) => STREAMING_SITES.some((s) => site.includes(s.toLowerCase())))) return null;
  return MATURE_SITES.find((m) => sites.some((site) => site.includes(m.toLowerCase()))) ?? null;
}

const SITE_NAMES: Record<string, string> = { 'Disney Plus': 'Disney+', 'Amazon Prime Video': 'Prime Video' };
export const siteLabel = (site: string) => SITE_NAMES[site] ?? site;

/** The known services carrying a show, in the app's order of preference. */
export function servicesOf(anime: AnimeMedia): string[] {
  const links = anime.externalLinks ?? [];
  return STREAMING_SITES.filter((site) => links.some((l) => l.site.toLowerCase().includes(site.toLowerCase())));
}

/** "Crunchyroll", "OceanVeil (mature)", or that nobody has announced it. */
export function serviceText(anime: AnimeMedia): string {
  const mature = matureSite(anime);
  if (mature) return `${mature} (mature)`;
  const [first] = servicesOf(anime);
  return first ? siteLabel(first) : 'No service yet';
}

/** The first sentence, whole: a card has room for one. */
export function firstSentence(summary: string): string {
  // A full stop only ends a sentence before a new one starts, so "Dr. Stone" and "No. 5" stay whole.
  const match = /^.{40,}?[.!?…]["”’)]?(?=\s+["“‘(]?[A-Z0-9])/s.exec(summary.trim());
  return match ? match[0] : summary.trim();
}

// ---- Day by day -------------------------------------------------------------

export interface PremiereGroup {
  key: string;
  /** Local midnight for a single day; null for a group that spans several. */
  date: number | null;
  label: string;
  /** The jump strip's two lines. */
  short: [string, string];
  /** In the order given: most awaited first. */
  shows: AnimeMedia[];
}

/** Days listed one by one from the season's first; whatever starts after goes in one group. */
const DAILY_DAYS = 21;

const dayName = format({ weekday: 'long', month: 'long', day: 'numeric' });
const weekday = format({ weekday: 'short' });
const shortMonth = format({ month: 'short' });

export function groupPremieres(shows: readonly AnimeMedia[], start: Date): PremiereGroup[] {
  const from = start.getTime();
  const until = new Date(start.getFullYear(), start.getMonth(), start.getDate() + DAILY_DAYS).getTime();
  const early: AnimeMedia[] = [];
  const later: AnimeMedia[] = [];
  const undated: AnimeMedia[] = [];
  const oneOffs: AnimeMedia[] = [];
  const days = new Map<number, AnimeMedia[]>();

  for (const anime of shows) {
    const premiere = premiereOf(anime);
    if (isOneOff(anime)) oneOffs.push(anime);
    else if (premiere.kind === 'none') undated.push(anime);
    else if (premiere.at < from) early.push(anime);
    // A month without a day says "sometime this month", never the 1st.
    else if (premiere.kind === 'month' || premiere.at >= until) later.push(anime);
    else {
      const day = new Date(premiere.at).setHours(0, 0, 0, 0);
      days.set(day, [...(days.get(day) ?? []), anime]);
    }
  }

  const groups: PremiereGroup[] = [
    { key: 'early', date: null, label: `Before ${month(from)}`, short: ['Before', shortMonth(from)], shows: early },
    ...[...days].sort(([a], [b]) => a - b).map(
      ([date, list]): PremiereGroup => ({
        key: String(new Date(date).getMonth() + 1) + '-' + new Date(date).getDate(),
        date,
        label: dayName(date),
        short: [weekday(date), String(new Date(date).getDate())],
        shows: list,
      }),
    ),
    { key: 'later', date: null, label: 'Later this season', short: ['After', monthDay(until - 1)], shows: later },
    { key: 'undated', date: null, label: 'No date yet', short: ['No date', 'TBA'], shows: undated },
    { key: 'films', date: null, label: 'Films and specials', short: ['Films', 'etc.'], shows: oneOffs },
  ];
  return groups.filter((g) => g.shows.length > 0);
}

/** How many columns a wide card takes. */
export const FEATURE_SPAN = 3;

export interface DayLayout {
  features: AnimeMedia[];
  posters: AnimeMedia[];
  rows: AnimeMedia[];
}

/**
 * Three sizes, by how awaited a show is. Wide cards and posters share a grid,
 * and the split between posters and rows moves to whatever fills its last line.
 */
export function layoutDay(shows: readonly AnimeMedia[], rankOf: ReadonlyMap<number, number>, cols: number): DayLayout {
  const rank = (a: AnimeMedia) => rankOf.get(a.id) ?? Infinity;
  const byRank = [...shows].sort((a, b) => rank(a) - rank(b));
  const features = byRank.filter((a) => rank(a) <= (cols < 5 ? 10 : 16));
  const rest = byRank.slice(features.length);
  const wanted = rest.filter((a) => rank(a) <= 40).length;

  let count = wanted;
  for (let distance = 0; distance <= rest.length; distance++) {
    const fit = [wanted - distance, wanted + distance].find(
      (n) => n >= 0 && n <= rest.length && (features.length * FEATURE_SPAN + n) % cols === 0,
    );
    if (fit !== undefined) {
      count = fit;
      break;
    }
  }
  return { features, posters: rest.slice(0, count), rows: rest.slice(count) };
}

// ---- Returning shows ----------------------------------------------------------

export interface Backstory {
  /** The entry this one continues. */
  title: string;
  /** Earlier episodes in all; null when that isn't known. */
  episodes: number | null;
  /** Episodes left to watch before this one. Null when the user doesn't follow the franchise. */
  left: number | null;
}

const FOLLOWING = new Set<string>(OWNING_STATUSES);

/**
 * What came before this show, and how much of it the user hasn't seen.
 *
 * Someone who is on season 3 has seen season 1, whatever the log says: only
 * what comes after the last season they touched, and the rest of that one,
 * counts as left. A dropped franchise isn't one they follow.
 */
export function backstory(
  anime: AnimeMedia,
  graph: SeriesGraph | undefined,
  library: Record<number, LibraryEntry>,
  watched: ReadonlyMap<number, number>,
): Backstory | null {
  const position = graph?.entries.findIndex((e) => e.id === anime.id) ?? -1;
  const earlier = position > 0 ? graph!.entries.slice(0, position).filter((e) => !e.isAttachment) : [];
  if (earlier.length === 0) {
    const prequel = anime.relations?.edges?.find((e) => e.relationType === 'PREQUEL' && e.node.type === 'ANIME');
    if (!prequel) return null;
    const follows = FOLLOWING.has(library[prequel.node.id]?.status ?? '');
    const done = library[prequel.node.id]?.status === 'completed';
    return { title: displayTitle({ title: { english: null, ...prequel.node.title } }), episodes: null, left: follows && done ? 0 : null };
  }

  const total = earlier.reduce((sum, e) => sum + (e.episodes ?? 0), 0);
  const seen = earlier.map((e) => {
    const status = library[e.id]?.status;
    if (status === 'dropped') return null;
    if (status === 'completed') return e.episodes ?? 0;
    const logged = Math.min(watched.get(e.id) ?? 0, e.episodes ?? Infinity);
    return logged > 0 || FOLLOWING.has(status ?? '') ? logged : null;
  });
  const last = seen.reduce<number>((found, n, i) => (n === null ? found : i), -1);
  const left =
    last === -1
      ? null
      : earlier.reduce((sum, e, i) => sum + (i < last ? 0 : Math.max(0, (e.episodes ?? 0) - (seen[i] ?? 0))), 0);
  return { title: earlier[earlier.length - 1].title, episodes: total || null, left };
}

/** "2 a day gets you there by January 13." Null when there is nothing useful to say. */
export function catchUpPace(left: number, premiere: Premiere, now: number): string | null {
  if (premiere.kind !== 'time' && premiere.kind !== 'day') return null;
  const days = Math.floor((premiere.at - now) / DAY_MS);
  if (left < 1 || days < 1) return null;
  const perDay = left / days;
  if (perDay > 6) return null;
  const by = format({ month: 'long', day: 'numeric' })(premiere.at);
  const rate =
    perDay > 1 ? `${Math.ceil(perDay)} a day` : days / left < 2 ? 'One a day' : `One every ${Math.floor(days / left)} days`;
  return `${rate} gets you there by ${by}.`;
}
