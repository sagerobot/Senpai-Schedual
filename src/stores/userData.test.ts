import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import type { EpisodeLog, LibraryEntry } from '../types';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    success: vi.fn(),
  }),
}));

interface MemoryStorage {
  getItem: Mock<(key: string) => string | null>;
  setItem: Mock<(key: string, value: string) => void>;
  removeItem: Mock<(key: string) => void>;
  clear: () => void;
}

function createMemoryStorage(): MemoryStorage {
  const map = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => (map.has(key) ? map.get(key)! : null)),
    setItem: vi.fn((key: string, value: string) => {
      map.set(key, String(value));
    }),
    removeItem: vi.fn((key: string) => {
      map.delete(key);
    }),
    clear: () => map.clear(),
  };
}

function quotaError(): Error {
  const err = new Error('storage full');
  err.name = 'QuotaExceededError';
  return err;
}

type UserDataModule = typeof import('./userData');
type ToastMock = Mock & { error: Mock };

let storage: MemoryStorage;
let mod: UserDataModule;
let toastMock: ToastMock;

beforeEach(async () => {
  storage = createMemoryStorage();
  vi.stubGlobal('localStorage', storage);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.resetModules();
  const sonner = await import('sonner');
  toastMock = sonner.toast as unknown as ToastMock;
  toastMock.mockClear();
  toastMock.error.mockClear();
  mod = await import('./userData');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const state = () => mod.useUserData.getState();

describe('library actions', () => {
  it('round-trips remove/restore including the show logs', () => {
    state().addToLibrary(1);
    state().logEpisode(1, 1);
    state().logEpisode(1, 2, 8);
    state().logEpisode(99, 1); // unrelated show survives

    const snapshot = state().removeFromLibrary(1);

    expect(snapshot).not.toBeNull();
    expect(snapshot!.entry.showId).toBe(1);
    expect(snapshot!.entry.status).toBe('watching');
    expect(snapshot!.logs.map((l) => l.episodeNumber).sort()).toEqual([1, 2]);
    expect(state().library[1]).toBeUndefined();
    expect(Object.keys(state().logs)).toEqual(['99:1']);

    state().restoreSnapshot(snapshot!);

    expect(state().library[1]).toEqual(snapshot!.entry);
    expect(state().logs['1:2'].score).toBe(8);
    expect(state().logs['99:1']).toBeDefined();
  });

  it('removeFromLibrary returns null for an absent show and changes nothing', () => {
    state().logEpisode(5, 1);
    expect(state().removeFromLibrary(42)).toBeNull();
    expect(Object.keys(state().logs)).toEqual(['5:1']);
  });

  it('preserves a showScore of 0 through create and update paths', () => {
    state().upsertEntry(7, { showScore: 0 }); // create path
    expect(state().library[7].showScore).toBe(0);

    state().setShowScore(7, 0);
    expect(state().library[7].showScore).toBe(0);

    state().setShowScore(7, null);
    expect(state().library[7].showScore).toBeNull();
  });
});

describe('mergeImport', () => {
  const entry = (overrides: Partial<LibraryEntry>): LibraryEntry => ({
    showId: 1, idMal: null, status: 'watching', showScore: null, source: 'manual', ...overrides,
  });

  it('keeps the newer side, and fills a missing score from the older one', () => {
    state().mergeImport(
      [
        entry({ showId: 1, status: 'completed', showScore: 6, updatedAt: 200 }),
        entry({ showId: 2, status: 'watching', showScore: 8, updatedAt: 100 }),
      ],
      [{ showId: 1, episodeNumber: 1, watchedAt: 200, score: 9 }],
    );

    // An older backup for show 1, a newer MAL import (no score) for show 2.
    state().mergeImport(
      [
        entry({ showId: 1, status: 'dropped', showScore: 2, updatedAt: 100 }),
        entry({ showId: 2, status: 'completed', idMal: 5, updatedAt: 300 }),
        entry({ showId: 3, status: 'plan_to_watch' }),
      ],
      [
        { showId: 1, episodeNumber: 1, watchedAt: 0, score: null },
        { showId: 1, episodeNumber: 2, watchedAt: 0, score: null },
      ],
    );

    expect(state().library[1]).toMatchObject({ status: 'completed', showScore: 6 });
    expect(state().library[2]).toMatchObject({ status: 'completed', showScore: 8, idMal: 5 });
    expect(state().library[3].status).toBe('plan_to_watch');
    expect(state().logs['1:1']).toMatchObject({ watchedAt: 200, score: 9 });
    expect(state().logs['1:2']).toBeDefined();
  });

  it('undo restores what was there but leaves edits made since', () => {
    state().addToLibrary(1);
    const before = state().library[1];
    const undo = state().mergeImport(
      [
        entry({ showId: 1, status: 'dropped', updatedAt: Date.now() + 1000 }),
        entry({ showId: 2 }),
        entry({ showId: 3 }),
      ],
      [{ showId: 2, episodeNumber: 1, watchedAt: 5, score: null }],
    );
    expect(state().library[1].status).toBe('dropped');
    state().setShowScore(3, 7);

    undo();

    expect(state().library[1]).toEqual(before);
    expect(state().library[2]).toBeUndefined();
    expect(state().library[3].showScore).toBe(7);
    expect(state().logs).toEqual({});
  });
});

it('patchEntries undo hands the entries back to an import undo', () => {
  const entry = { showId: 1, idMal: 1, status: 'completed' as const, showScore: null, source: 'mal_import' as const, updatedAt: 1 };
  const undoImport = state().mergeImport([entry], []);
  const undoPatch = state().patchEntries(new Map([[1, { watchedAsAired: true }], [99, { watchedAsAired: true }]]));
  expect(state().library[1].watchedAsAired).toBe(true);
  expect(state().library[99]).toBeUndefined();
  undoPatch();
  undoImport();
  expect(state().library[1]).toBeUndefined();
});

describe('log actions', () => {
  it('setLogsBulk upserts by key so re-imports repair scores', () => {
    state().logEpisode(1, 1, null);
    const repaired: EpisodeLog[] = [
      { showId: 1, episodeNumber: 1, watchedAt: 123, score: 9 },
      { showId: 2, episodeNumber: 5, watchedAt: 456, score: null },
    ];

    state().setLogsBulk(repaired);

    expect(state().logs['1:1']).toEqual({ showId: 1, episodeNumber: 1, watchedAt: 123, score: 9 });
    expect(state().logs['2:5']).toEqual({ showId: 2, episodeNumber: 5, watchedAt: 456, score: null });
    expect(Object.keys(state().logs)).toHaveLength(2);
  });

  it('logEpisodesThrough bulk-logs 1..n but skips existing logs', () => {
    state().logEpisode(3, 2, 7);
    const existing = state().logs['3:2'];

    state().logEpisodesThrough(3, 4);

    expect(Object.keys(state().logs).sort()).toEqual(['3:1', '3:2', '3:3', '3:4']);
    expect(state().logs['3:2']).toBe(existing); // untouched, score kept
    expect(state().logs['3:1'].score).toBeNull();
  });

  it('unlogEpisode removes exactly one log', () => {
    state().logEpisode(4, 1);
    state().logEpisode(4, 2);
    state().unlogEpisode(4, 1);
    expect(Object.keys(state().logs)).toEqual(['4:2']);
  });
});

describe('offsets, overrides, uiPrefs', () => {
  it('setOffset stores minutes and clears on 0/undefined', () => {
    state().setOffset(11, 90);
    expect(state().offsets[11]).toBe(90);

    state().setOffset(11, 0);
    expect(state().offsets[11]).toBeUndefined();

    // The store is now the only home for offsets — the transform in
    // src/queries/offsets.ts reads this slice, so nothing mirrors to the
    // retired `senpai_simulcast_offsets` key any more.
    expect(storage.getItem('senpai_simulcast_offsets')).toBeNull();

    state().setOffset(12, 30);
    state().setOffset(12, undefined);
    expect(state().offsets[12]).toBeUndefined();
  });

  it('setEpisodeOffset stores overrides, preserves explicit 0 on defaults, and clears when matching default', () => {
    // Unknown show: default is 0, so setting 0 leaves state empty; custom stores it.
    state().setEpisodeOffset(42, 0);
    expect(state().episodeOffsets[42]).toBeUndefined();

    state().setEpisodeOffset(42, 24.9);
    expect(state().episodeOffsets[42]).toBe(24);

    state().setEpisodeOffset(42, undefined);
    expect(state().episodeOffsets[42]).toBeUndefined();

    // Black Clover S2 (195604): default is 170, so explicit 0 must persist.
    state().setEpisodeOffset(195604, 0);
    expect(state().episodeOffsets[195604]).toBe(0);

    // Resetting back to the built-in default deletes the redundant override.
    state().setEpisodeOffset(195604, 170);
    expect(state().episodeOffsets[195604]).toBeUndefined();

    state().setEpisodeOffset(195604, 100);
    expect(state().episodeOffsets[195604]).toBe(100);

    state().setEpisodeOffset(195604, -5);
    expect(state().episodeOffsets[195604]).toBe(0);

    state().clearAll();
    expect(state().episodeOffsets).toEqual({});
  });

  it('splitShow and mergeShow update overrides without duplicates', () => {
    state().splitShow(5);
    state().splitShow(5);
    state().mergeShow(6, 60);
    expect(state().overrides).toEqual({ merges: { 6: 60 }, splits: [5] });
  });

  it('setUiPrefs merges partial updates', () => {
    state().setUiPrefs({ includeMovies: true });
    state().setUiPrefs({ selectedSources: ['Netflix'] });
    expect(state().uiPrefs).toEqual({ includeMovies: true, selectedSources: ['Netflix'] });
  });

  it('skipDrop keeps one skip per show and unskipDrop clears it', () => {
    state().skipDrop(9, 5);
    expect(state().dropSkips[9].episode).toBe(5);
    expect(state().dropSkips[9].skippedAt).toBeTypeOf('number');

    state().skipDrop(9, 6); // next week's skip supersedes
    state().skipDrop(10, 3);
    expect(state().dropSkips[9].episode).toBe(6);

    state().unskipDrop(9);
    expect(state().dropSkips[9]).toBeUndefined();
    expect(state().dropSkips[10].episode).toBe(3);
  });
});

describe('decideSeason', () => {
  const pick = (showId: number) => ({ showId, idMal: showId * 10 });

  it('turns answers into library entries and skips', () => {
    state().decideSeason([pick(1)], 'watching');
    state().decideSeason([pick(2)], 'plan_to_watch');
    state().decideSeason([pick(3)], 'skip');

    expect(state().library[1]).toMatchObject({ status: 'watching', idMal: 10 });
    expect(state().library[2].status).toBe('plan_to_watch');
    expect(state().library[3]).toBeUndefined();
    expect(state().seasonSkips[3]).toBeTypeOf('number');

    // Changing your mind clears the skip.
    state().decideSeason([pick(3)], 'watching');
    expect(state().seasonSkips[3]).toBeUndefined();
  });

  it('undoes one decision and nothing that came after it', () => {
    state().upsertEntry(1, { status: 'plan_to_watch', showScore: 8 });
    const before = state().library[1];
    const undo = state().decideSeason([pick(1), pick(2)], 'watching');
    expect(state().library[1].showScore).toBe(8);
    state().decideSeason([pick(4)], 'watching');

    undo();

    expect(state().library[1]).toEqual(before);
    expect(state().library[2]).toBeUndefined();
    expect(state().library[4].status).toBe('watching');
  });

  it('keeps watched episodes when a show is taken off the list', () => {
    state().addToLibrary(1);
    state().logEpisode(1, 1, 7);
    state().decideSeason([pick(1)], 'none');
    expect(state().library[1]).toBeUndefined();
    expect(state().logs['1:1'].score).toBe(7);
  });
});

describe('persistence', () => {
  it('persists under senpai.userdata.v3 and clearAll wipes state and the key', () => {
    state().addToLibrary(1);

    const raw = storage.getItem('senpai.userdata.v3');
    expect(raw).not.toBeNull();
    const persisted = JSON.parse(raw!);
    expect(persisted.version).toBe(3);
    expect(persisted.state.library['1'].status).toBe('watching');

    state().clearAll();

    expect(state().library).toEqual({});
    expect(state().logs).toEqual({});
    expect(storage.getItem('senpai.userdata.v3')).toBeNull();
  });

  it('hydrates existing v3 state at import time', async () => {
    const entry: LibraryEntry = {
      showId: 1,
      idMal: 10,
      status: 'completed',
      showScore: 0,
      source: 'mal_import',
    };
    storage.clear();
    storage.setItem(
      'senpai.userdata.v3',
      JSON.stringify({
        state: {
          library: { '1': entry },
          logs: { '1:1': { showId: 1, episodeNumber: 1, watchedAt: 5, score: null } },
          offsets: {},
          overrides: { merges: {}, splits: [] },
          uiPrefs: { includeMovies: true, selectedSources: ['Netflix'] },
        },
        version: 3,
      }),
    );
    vi.resetModules();

    const fresh = await import('./userData');

    expect(fresh.useUserData.getState().library[1]).toEqual(entry);
    expect(fresh.useUserData.getState().logs['1:1'].watchedAt).toBe(5);
    expect(fresh.useUserData.getState().uiPrefs).toEqual({ includeMovies: true, selectedSources: ['Netflix'] });
    // A pre-dropSkips blob hydrates to the empty default, not undefined.
    expect(fresh.useUserData.getState().dropSkips).toEqual({});
    expect(fresh.useUserData.getState().seasonSkips).toEqual({});
    expect(fresh.useUserData.getState().episodeOffsets).toEqual({});
  });

  it('round-trips dropSkips through the persisted blob', async () => {
    state().skipDrop(9, 5);

    const raw = storage.getItem('senpai.userdata.v3');
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!).state.dropSkips['9'].episode).toBe(5);

    // The whole reason skips live in the store: they must outlive the session.
    vi.resetModules();
    const fresh = await import('./userData');
    expect(fresh.useUserData.getState().dropSkips[9].episode).toBe(5);
  });

  it('surfaces a quota failure via a single toast until a write succeeds again', () => {
    storage.setItem.mockImplementation(() => {
      throw quotaError();
    });

    state().addToLibrary(1);
    state().addToLibrary(2);

    expect(toastMock.error).toHaveBeenCalledTimes(1);
    expect(toastMock.error).toHaveBeenCalledWith(
      'Storage full — change not saved. Export your data from Data & Settings.',
    );
  });
});

describe('selectors', () => {
  it('selectLibraryArray and selectLogsArray are stable for unchanged records', () => {
    state().addToLibrary(1);
    state().logEpisode(1, 1);

    const libA = mod.selectLibraryArray(state());
    const libB = mod.selectLibraryArray(state());
    const logsA = mod.selectLogsArray(state());
    const logsB = mod.selectLogsArray(state());

    expect(libA).toBe(libB);
    expect(logsA).toBe(logsB);

    state().addToLibrary(2);
    expect(mod.selectLibraryArray(state())).not.toBe(libA);
    expect(mod.selectLogsArray(state())).toBe(logsA); // logs record untouched
  });
});
