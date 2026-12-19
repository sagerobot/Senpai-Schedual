import { describe, expect, it } from 'vitest';
import type { SeriesGraph } from '../series/labeling';
import {
  DEFAULT_EPISODE_OFFSETS,
  displayEpisode,
  formatEpisodeStart,
  priorSeasonEpisodeCount,
  resolveEpisodeOffset,
} from './episodeNumber';

const blackCloverGraph: SeriesGraph = {
  seriesId: 97940,
  title: 'Black Clover',
  entries: [
    {
      id: 97940,
      format: 'TV',
      startDate: { year: 2017, month: 10, day: 3 },
      seasonLabel: 'Season 1',
      title: 'Black Clover',
      isAttachment: false,
      episodes: 170,
    },
    {
      id: 131680,
      format: 'MOVIE',
      startDate: { year: 2023, month: 6, day: 16 },
      seasonLabel: 'Sword of the Wizard King',
      title: 'Black Clover: Sword of the Wizard King',
      isAttachment: true,
      episodes: 1,
    },
    {
      id: 195604,
      format: 'TV',
      startDate: { year: 2026, month: 10, day: 3 },
      seasonLabel: 'Season 2',
      title: 'Black Clover Season 2',
      isAttachment: false,
    },
  ],
};

describe('episodeNumber', () => {
  it('defaults Black Clover Season 2 (195604) to offset 170', () => {
    expect(DEFAULT_EPISODE_OFFSETS[195604]).toBe(170);
    const offset = resolveEpisodeOffset(195604);
    expect(offset).toBe(170);
    expect(displayEpisode(1, offset)).toBe(171);
    expect(displayEpisode(8, offset)).toBe(178);
  });

  it('defaults unknown shows to offset 0', () => {
    expect(resolveEpisodeOffset(999999999)).toBe(0);
    expect(displayEpisode(3, 0)).toBe(3);
  });

  it('lets an explicit user override of 0 reset a default-shifted show to start at 1', () => {
    expect(resolveEpisodeOffset(195604, { 195604: 0 })).toBe(0);
  });

  it('applies custom user overrides and clamps negative or fractional values', () => {
    expect(resolveEpisodeOffset(12345, { 12345: 24 })).toBe(24);
    expect(resolveEpisodeOffset(12345, { 12345: -5 })).toBe(0);
    expect(resolveEpisodeOffset(12345, { 12345: 12.9 })).toBe(12);
    expect(resolveEpisodeOffset(195604, { 195604: 50 })).toBe(50);
  });

  it('sums prior non-attachment season episodes from a SeriesGraph', () => {
    expect(priorSeasonEpisodeCount(blackCloverGraph, 195604)).toBe(170);
  });

  it('returns null from priorSeasonEpisodeCount for Season 1, attachments, or incomplete graphs', () => {
    expect(priorSeasonEpisodeCount(null, 195604)).toBeNull();
    expect(priorSeasonEpisodeCount(undefined, 195604)).toBeNull();
    expect(priorSeasonEpisodeCount(blackCloverGraph, 97940)).toBeNull();
    expect(priorSeasonEpisodeCount(blackCloverGraph, 131680)).toBeNull();
    expect(priorSeasonEpisodeCount(blackCloverGraph, 555)).toBeNull();

    const incomplete: SeriesGraph = {
      ...blackCloverGraph,
      entries: [
        { ...blackCloverGraph.entries[0], episodes: undefined },
        blackCloverGraph.entries[2],
      ],
    };
    expect(priorSeasonEpisodeCount(incomplete, 195604)).toBeNull();

    const zeroPrior: SeriesGraph = {
      ...blackCloverGraph,
      entries: [
        { ...blackCloverGraph.entries[0], episodes: 0 },
        blackCloverGraph.entries[2],
      ],
    };
    expect(priorSeasonEpisodeCount(zeroPrior, 195604)).toBeNull();
  });

  it('formats the episode start label', () => {
    expect(formatEpisodeStart(0)).toBe('Starts at Episode 1');
    expect(formatEpisodeStart(170)).toBe('Starts at Episode 171');
  });
});
