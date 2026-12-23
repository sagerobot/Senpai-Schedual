import { describe, expect, it } from 'vitest';
import type { SeriesGraph } from '../series/labeling';
import type { AnimeMedia, LibraryEntry, LibraryStatus } from '../types';
import {
  backstory,
  catchUpPace,
  FEATURE_SPAN,
  firstSentence,
  groupPremieres,
  hasStarted,
  layoutDay,
  matureSite,
  premiereText,
} from './premieres';

const NOW = new Date(2026, 11, 23, 12).getTime();
const START = new Date(2027, 0, 1);

function show(id: number, extra: Partial<AnimeMedia> = {}): AnimeMedia {
  return {
    id,
    idMal: id,
    averageScore: null,
    title: { romaji: `Show ${id}`, english: null, userPreferred: `Show ${id}` },
    bannerImage: null,
    coverImage: { large: 'https://example.test/c.jpg', color: null },
    startDate: null,
    nextAiringEpisode: null,
    status: 'NOT_YET_RELEASED',
    format: 'TV',
    episodes: 12,
    externalLinks: [],
    genres: [],
    ...extra,
  };
}

const airs = (at: Date, episode = 1): Partial<AnimeMedia> => ({
  nextAiringEpisode: { airingAt: at.getTime() / 1000, timeUntilAiring: 0, episode },
});
const announced = (year: number, month: number, day: number | null): Partial<AnimeMedia> => ({
  startDate: { year, month, day },
});

describe('premiereText', () => {
  it('says as much as is known and no more', () => {
    expect(premiereText(show(1, airs(new Date(2027, 0, 13, 5, 30))), NOW)).toBe('Wed, Jan 13, 5:30 AM');
    expect(premiereText(show(1, announced(2027, 1, 13)), NOW)).toBe('Wed, Jan 13');
    expect(premiereText(show(1, announced(2027, 1, null)), NOW)).toBe('January');
    expect(premiereText(show(1), NOW)).toBe('No date yet');
  });

  it('calls a show started only once an episode is out', () => {
    const running = show(1, { ...airs(new Date(2026, 11, 30), 2), ...announced(2026, 12, 23) });
    expect(hasStarted(running, NOW)).toBe(true);
    expect(premiereText(running, NOW)).toBe('Started Dec 23');
    // The announced day has passed and AniList still says it hasn't begun: that is a delay, not a start.
    expect(hasStarted(show(2, announced(2026, 12, 20)), NOW)).toBe(false);
    // Hours-old data still points at episode 1 after it aired.
    expect(hasStarted(show(3, airs(new Date(NOW - 3600_000))), NOW)).toBe(true);
  });
});

describe('groupPremieres', () => {
  it('puts each show under one heading, in season order', () => {
    const groups = groupPremieres(
      [
        show(1, airs(new Date(2027, 0, 9, 23, 59))),
        show(2, airs(new Date(2027, 0, 1, 0, 0))),
        show(3, airs(new Date(2026, 11, 31, 23, 59))),
        show(4, announced(2027, 1, 9)),
        show(5, announced(2027, 1, null)),
        show(6),
        show(7, airs(new Date(2027, 1, 4))),
        show(8, { ...airs(new Date(2027, 0, 9)), format: 'MOVIE' }),
      ],
      START,
    );
    expect(groups.map((g) => [g.label, g.shows.map((s) => s.id)])).toEqual([
      ['Before January', [3]],
      ['Friday, January 1', [2]],
      ['Saturday, January 9', [1, 4]],
      // A month without a day never lands on the 1st.
      ['Later this season', [5, 7]],
      ['No date yet', [6]],
      ['Films and specials', [8]],
    ]);
  });
});

describe('layoutDay', () => {
  const day = Array.from({ length: 18 }, (_, i) => show(i + 1));

  it('fills the grid it shares between wide cards and posters', () => {
    for (const cols of [3, 4, 5, 6, 7, 9]) {
      const ranks = new Map(day.map((s, i) => [s.id, i * 4 + 1]));
      const { features, posters, rows } = layoutDay(day, ranks, cols);
      expect((features.length * FEATURE_SPAN + posters.length) % cols).toBe(0);
      expect([...features, ...posters, ...rows].map((s) => s.id).sort((a, b) => a - b)).toEqual(day.map((s) => s.id));
    }
  });

  it('keeps a day nobody is waiting for small', () => {
    const quiet = day.slice(0, 2);
    const { features, posters, rows } = layoutDay(quiet, new Map([[1, 80], [2, 81]]), 6);
    expect([features.length, posters.length, rows.length]).toEqual([0, 0, 2]);
  });
});

describe('backstory', () => {
  const graph: SeriesGraph = {
    seriesId: 1,
    title: 'Show',
    entries: [
      { id: 1, episodes: 12 },
      { id: 2, episodes: 10 },
      { id: 90, episodes: 1, isAttachment: true },
      { id: 3, episodes: 12 },
      { id: 4, episodes: undefined },
    ].map((e) => ({ format: 'TV', startDate: null, seasonLabel: '', title: `Season ${e.id}`, isAttachment: false, ...e })),
  };
  const library = (entries: Record<number, LibraryStatus>): Record<number, LibraryEntry> =>
    Object.fromEntries(
      Object.entries(entries).map(([id, status]) => [
        id,
        { showId: Number(id), idMal: null, status, showScore: null, source: 'manual' as const },
      ]),
    );
  const left = (entries: Record<number, LibraryStatus>, watched: [number, number][] = []) =>
    backstory(show(4), graph, library(entries), new Map(watched))?.left;

  it('counts earlier seasons, films left out', () => {
    expect(backstory(show(4), graph, {}, new Map())).toEqual({ title: 'Season 3', episodes: 34, left: null });
    expect(backstory(show(1), graph, {}, new Map())).toBeNull();
  });

  it('works out what a fan has left', () => {
    expect(left({ 1: 'completed', 2: 'completed', 3: 'completed' })).toBe(0);
    expect(left({ 1: 'completed' })).toBe(22);
    // On season 3 means season 1 was seen, logged or not.
    expect(left({ 3: 'watching' }, [[3, 5]])).toBe(7);
    expect(left({}, [[2, 4]])).toBe(18);
  });

  it('leaves out people who only plan it or gave it up', () => {
    expect(left({ 1: 'plan_to_watch' })).toBeNull();
    expect(left({ 1: 'dropped' }, [[1, 3]])).toBeNull();
  });
});

describe('catchUpPace', () => {
  const premiere = { kind: 'time', at: new Date(2027, 0, 12, 12).getTime() } as const;

  it('gives a pace someone could keep', () => {
    expect(catchUpPace(24, premiere, NOW)).toBe('2 a day gets you there by January 12.');
    expect(catchUpPace(15, premiere, NOW)).toBe('One a day gets you there by January 12.');
    expect(catchUpPace(4, premiere, NOW)).toBe('One every 5 days gets you there by January 12.');
  });

  it('stays quiet when it cannot help', () => {
    expect(catchUpPace(300, premiere, NOW)).toBeNull();
    expect(catchUpPace(12, { kind: 'none' }, NOW)).toBeNull();
    expect(catchUpPace(3, premiere, premiere.at)).toBeNull();
  });
});

describe('firstSentence', () => {
  it('stops at the first real end of a sentence', () => {
    expect(firstSentence('A quiet girl finds a door behind the old school library. It opens at night. She goes in.')).toBe(
      'A quiet girl finds a door behind the old school library.',
    );
    expect(firstSentence('Dr. Ito runs a clinic for ghosts at the edge of town. Business is good.')).toBe(
      'Dr. Ito runs a clinic for ghosts at the edge of town.',
    );
    expect(firstSentence('Only one sentence here.')).toBe('Only one sentence here.');
  });
});

describe('matureSite', () => {
  const links = (...sites: string[]) => ({ externalLinks: sites.map((site) => ({ site, url: 'https://example.test', icon: null, color: null })) });

  it('flags a show only a mature service carries', () => {
    expect(matureSite(show(1, links('Twitter', 'OceanVeil')))).toBe('OceanVeil');
    expect(matureSite(show(1, links('OceanVeil', 'Crunchyroll')))).toBeNull();
    expect(matureSite(show(1, links('Twitter')))).toBeNull();
  });
});
