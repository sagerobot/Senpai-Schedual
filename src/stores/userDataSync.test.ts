/** @vitest-environment happy-dom */
import { expect, it } from 'vitest';
import { USER_DATA_KEY } from './migrations';
import { useUserData } from './userData';

it('takes in what another tab saved, so the next write here does not erase it', () => {
  useUserData.getState().logEpisode(1, 1);

  // Another tab logs episode 2 and saves the whole blob.
  const blob = JSON.parse(localStorage.getItem(USER_DATA_KEY)!) as {
    state: { logs: Record<string, unknown> };
  };
  blob.state.logs['1:2'] = { showId: 1, episodeNumber: 2, watchedAt: 5, score: null };
  const newValue = JSON.stringify(blob);
  localStorage.setItem(USER_DATA_KEY, newValue);
  window.dispatchEvent(new StorageEvent('storage', { key: USER_DATA_KEY, newValue }));

  useUserData.getState().logEpisode(1, 3);
  expect(Object.keys(useUserData.getState().logs).sort()).toEqual(['1:1', '1:2', '1:3']);
  expect(localStorage.getItem(USER_DATA_KEY)).toContain('"1:2"');
});
