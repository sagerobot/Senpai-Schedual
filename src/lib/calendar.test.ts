import { describe, expect, it } from 'vitest';
import type { AnimeMedia } from '../types';
import { buildCalendar } from './calendar';

const AIRS = Date.UTC(2026, 0, 10, 15, 30) / 1000;

const show = (episode: number, episodes: number | null, title = 'Frieren') =>
  ({
    id: 42,
    title: { english: title, romaji: null, userPreferred: null },
    episodes,
    nextAiringEpisode: { airingAt: AIRS, timeUntilAiring: 0, episode },
  }) as unknown as AnimeMedia;

describe('buildCalendar', () => {
  it('writes one event per remaining episode, a week apart in UTC', () => {
    const ics = buildCalendar(show(10, 12), 0, AIRS - 60)!;
    expect(ics.match(/DTSTART:\S+/g)).toEqual([
      'DTSTART:20260110T153000Z',
      'DTSTART:20260117T153000Z',
      'DTSTART:20260124T153000Z',
    ]);
    expect(ics).toContain('SUMMARY:Frieren · Episode 12\r\n');
    expect(ics).toContain('UID:senpai-42-10@');
  });

  it('writes only the announced episode when the total is unknown', () => {
    expect(buildCalendar(show(1100, null), 0, AIRS - 60)!.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it('has nothing to write once the episode has aired', () => {
    expect(buildCalendar(show(10, 12), 0, AIRS)).toBeNull();
  });

  it('escapes punctuation and folds long lines at 75 octets', () => {
    const ics = buildCalendar(show(1, 1, `Re:Zero, ${'長い題名'.repeat(12)}`), 0, AIRS - 60)!;
    expect(ics).toContain('Re:Zero\\, ');
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, '')).toContain('長い題名'.repeat(12));
  });
});
