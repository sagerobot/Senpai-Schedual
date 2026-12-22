import { expect, it } from 'vitest';
import type { EpisodeLog } from '../types';
import { clearImportDates } from './importDates';

const T = new Date(2026, 6, 7, 11, 27).getTime();
const record = (...logs: [showId: number, episode: number, watchedAt: number, score?: number][]) =>
  Object.fromEntries(
    logs.map(([showId, episodeNumber, watchedAt, score = null]): [string, EpisodeLog] => [
      `${showId}:${episodeNumber}`,
      { showId, episodeNumber, watchedAt, score },
    ]),
  );

it('undates an import, even across a tick, and leaves ratings from the same day', () => {
  expect(clearImportDates(record([1, 1, T], [1, 2, T], [2, 1, T + 1], [3, 1, T + 4000, 9]))).toEqual(
    record([1, 1, 0], [1, 2, 0], [2, 1, 0], [3, 1, T + 4000, 9]),
  );
});

it('keeps "watched up to here", which is one show in one instant', () => {
  const logs = record([1, 1, T], [1, 2, T], [1, 3, T + 1], [2, 1, T + 3000]);
  expect(clearImportDates(logs)).toBe(logs);
});
