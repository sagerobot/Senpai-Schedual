import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';
import { toast } from 'sonner';
import { DEFAULT_EPISODE_OFFSETS } from '../lib/episodeNumber';
import { clearImportDates } from '../lib/importDates';
import type { PageTipId } from '../lib/onboarding';
import type { CustomTheme, ThemeName } from '../lib/theme';
import { DropSkip, EpisodeLog, LibraryEntry, LibraryStatus } from '../types';
import { removeKey, writeJSON, WriteResult } from './storage';
import { runMigrations, USER_DATA_KEY } from './migrations';

/**
 * The single zustand store for all user data, persisted under
 * `senpai.userdata.v3`. Legacy per-feature localStorage keys are migrated in
 * by runMigrations() (see ./migrations.ts) before the store is created.
 *
 * Components consume it through the unchanged facade hooks (useLibrary,
 * useEpisodeLog, useSimulcastOffsets) and series/overrides.
 */

export { USER_DATA_KEY };

export interface SeriesOverrides {
  merges: Record<number, number>; // showId -> targetSeriesId
  splits: number[]; // showIds that should be standalone
}

/**
 * A watch source the user added themselves — a media server, a regional
 * service, anything we don't list. Lives only in this browser; the app ships
 * no presets. `{title}` in the template is replaced with the show's title at
 * read time (src/queries/offsets.ts).
 */
export interface CustomWatchSource {
  name: string;
  urlTemplate: string;
}

export interface UiPrefs {
  includeMovies: boolean;
  selectedSources: string[];
  /**
   * Schedule's Mine / Everything segment. Absent = Everything, so the tab
   * opens as a season browser; the first flip to Mine persists forever.
   * "Mine" is watching + stacking — both are shows the user has claimed.
   */
  mineOnly?: boolean;
  /** First-run hero on the schedule, closed by hand. Absent = never dismissed. */
  welcomeDismissed?: boolean;
  /**
   * Set on any exit from the onboarding flow (finish, skip, close). Stops it
   * auto-opening again, and arms the one-time page tips — a user who never saw
   * onboarding never sees tips either. Absent = never onboarded.
   */
  onboarded?: boolean;
  /** Page tips dismissed with "Got it". Absent = none seen. */
  seenTips?: PageTipId[];
  /** The shows an old MAL import misfiled under Planning have been gone through. */
  malShelvesChecked?: boolean;
  /** Services built around mature anime show on the season picker. Absent = hidden. */
  matureServices?: boolean;
  /** Absent = the user never added one. */
  customSource?: CustomWatchSource;
  /** Absent = Midnight. Stamped pre-paint by index.html, kept by lib/theme.ts. */
  theme?: ThemeName;
  /** Only meaningful while theme === 'custom'; kept across theme moves. */
  customTheme?: CustomTheme;
}

/** The season picker's answers. `none` takes a show back to undecided. */
export type SeasonChoice = 'watching' | 'plan_to_watch' | 'skip' | 'none';

/** Everything removeFromLibrary takes away, so Undo can put it back. */
export interface Snapshot {
  entry: LibraryEntry;
  logs: EpisodeLog[];
}

export const logKey = (showId: number, episodeNumber: number) => `${showId}:${episodeNumber}`;

export interface UserDataState {
  library: Record<number, LibraryEntry>;
  logs: Record<string, EpisodeLog>; // keyed logKey(showId, episodeNumber)
  offsets: Record<number, number>;
  /** Per-show display-layer episode numbering overrides (showId -> offset). */
  episodeOffsets: Record<number, number>;
  overrides: SeriesOverrides;
  uiPrefs: UiPrefs;
  /**
   * "Skip this week" on Today's Drops, keyed by showId. Persisted — unlike the
   * deck's session-scoped "Not tonight" — because the skipped drop card would
   * otherwise sit pinned on the schedule until next week's episode airs.
   * Entries go inert on their own (logging the episode or a newer airing
   * supersedes them), so nothing prunes them. Deliberately excluded from the
   * Settings backup: week-scoped ephemera, same scope rule as offsets and
   * overrides.
   */
  dropSkips: Record<number, DropSkip>;
  /**
   * "Skip" on the season picker: showId -> when (ms). The deck doesn't offer
   * the show again, and a skipped new season never becomes a guest premiere.
   * Out of the Settings backup for the same reason as dropSkips.
   */
  seasonSkips: Record<number, number>;

  upsertEntry: (showId: number, update: Partial<LibraryEntry>) => void;
  setStatus: (showId: number, status: LibraryStatus) => void;
  setShowScore: (showId: number, score: number | null) => void;
  addToLibrary: (showId: number, status?: LibraryStatus) => void;
  removeFromLibrary: (showId: number) => Snapshot | null;
  restoreSnapshot: (snapshot: Snapshot) => void;
  logEpisode: (showId: number, episodeNumber: number, score?: number | null) => void;
  unlogEpisode: (showId: number, episodeNumber: number) => void;
  logEpisodesThrough: (showId: number, n: number) => void;
  /** Writes logs exactly as given, replacing what is there. Imports use mergeImport. */
  setLogsBulk: (logs: EpisodeLog[]) => void;
  /** Folds an import into what is here and returns its undo. */
  mergeImport: (entries: LibraryEntry[], logs: EpisodeLog[]) => () => void;
  /** Changes many library entries in one write and returns its undo. */
  patchEntries: (patches: ReadonlyMap<number, Partial<LibraryEntry>>) => () => void;
  setOffset: (showId: number, offsetMinutes?: number) => void;
  setEpisodeOffset: (showId: number, offset?: number) => void;
  skipDrop: (showId: number, episodeNumber: number) => void;
  unskipDrop: (showId: number) => void;
  /** Settle shows on the season picker in one write; returns its undo. */
  decideSeason: (picks: ReadonlyArray<{ showId: number; idMal: number | null }>, choice: SeasonChoice) => () => void;
  setOverrides: (overrides: SeriesOverrides) => void;
  splitShow: (showId: number) => void;
  mergeShow: (showId: number, targetSeriesId: number) => void;
  setUiPrefs: (partial: Partial<UiPrefs>) => void;
  clearAll: () => void;
}

type PersistedUserData = Pick<
  UserDataState,
  'library' | 'logs' | 'offsets' | 'episodeOffsets' | 'overrides' | 'uiPrefs' | 'dropSkips' | 'seasonSkips'
>;

const emptyData = (): PersistedUserData => ({
  library: {},
  logs: {},
  offsets: {},
  episodeOffsets: {},
  overrides: { merges: {}, splits: [] },
  uiPrefs: { includeMovies: false, selectedSources: [] },
  dropSkips: {},
  seasonSkips: {},
});

/**
 * Import merge rule, one record: the more recently touched side wins, a tie
 * keeps what is already here, and a score is never lost to a side without one.
 */
function mergeEntry(existing: LibraryEntry, incoming: LibraryEntry): LibraryEntry {
  const incomingWins = (incoming.updatedAt ?? 0) > (existing.updatedAt ?? 0);
  const [winner, loser] = incomingWins ? [incoming, existing] : [existing, incoming];
  return {
    ...loser,
    ...winner,
    idMal: winner.idMal ?? loser.idMal,
    showScore: winner.showScore ?? loser.showScore,
  };
}

function mergeLog(existing: EpisodeLog, incoming: EpisodeLog): EpisodeLog {
  const [winner, loser] = incoming.watchedAt > existing.watchedAt ? [incoming, existing] : [existing, incoming];
  return { ...winner, score: winner.score ?? loser.score };
}

/** Put back every record that is still the one the import wrote; later edits stay. */
function revertRecords<T>(current: Record<string, T>, before: Record<string, T>, written: Map<string, T>): Record<string, T> {
  const next = { ...current };
  for (const [key, value] of written) {
    if (next[key] !== value) continue;
    if (before[key] === undefined) delete next[key];
    else next[key] = before[key];
  }
  return next;
}

/** One toast per failure streak; re-arms after the next successful write. */
let failureToastShown = false;
function reportWrite(result: WriteResult): void {
  if (result.ok) {
    failureToastShown = false;
    return;
  }
  if (failureToastShown) return;
  failureToastShown = true;
  toast.error(
    result.reason === 'quota'
      ? 'Storage full — change not saved. Export your data from Data & Settings.'
      : 'This browser is blocking site storage, so changes will be lost when you close the tab.',
  );
}

const guardedStorage: StateStorage = {
  getItem: (name) => {
    let raw: string | null;
    try {
      raw = localStorage.getItem(name);
    } catch (err) {
      console.warn(`[userData] Failed to read "${name}"; starting empty.`, err);
      return null;
    }
    if (raw === null) return null;
    try {
      JSON.parse(raw); // pre-validate so persist's own parse can never throw
    } catch (err) {
      console.warn(`[userData] Corrupt persisted state at "${name}"; starting empty.`, err);
      return null;
    }
    return raw;
  },
  // createJSONStorage hands us the already-serialized state; re-parse so the
  // write routes through writeJSON's quota policy without double-encoding.
  setItem: (name, value) => {
    reportWrite(writeJSON(name, JSON.parse(value)));
  },
  removeItem: (name) => removeKey(name),
};

runMigrations();

export const useUserData = create<UserDataState>()(
  persist(
    (set, get) => ({
      ...emptyData(),

      upsertEntry: (showId, update) => {
        const { library } = get();
        const existing = library[showId];
        const entry: LibraryEntry = existing
          ? { ...existing, ...update, showId, updatedAt: Date.now() }
          : {
              showId,
              idMal: update.idMal ?? null,
              status: update.status ?? 'watching',
              showScore: update.showScore ?? null,
              source: update.source ?? 'manual',
              updatedAt: Date.now(),
            };
        set({ library: { ...library, [showId]: entry } });
      },

      setStatus: (showId, status) => {
        get().upsertEntry(showId, { status });
      },

      setShowScore: (showId, score) => {
        get().upsertEntry(showId, { showScore: score });
      },

      addToLibrary: (showId, status = 'watching') => {
        get().upsertEntry(showId, { status });
      },

      removeFromLibrary: (showId) => {
        const { library, logs } = get();
        const entry = library[showId];
        if (entry === undefined) return null;

        const removedLogs: EpisodeLog[] = [];
        const nextLogs: Record<string, EpisodeLog> = {};
        for (const [key, log] of Object.entries(logs)) {
          if (log.showId === showId) {
            removedLogs.push(log);
          } else {
            nextLogs[key] = log;
          }
        }
        const nextLibrary = { ...library };
        delete nextLibrary[showId];
        set({ library: nextLibrary, logs: nextLogs });
        return { entry, logs: removedLogs };
      },

      restoreSnapshot: (snapshot) => {
        const { library, logs } = get();
        const nextLogs = { ...logs };
        for (const log of snapshot.logs) {
          nextLogs[logKey(log.showId, log.episodeNumber)] = log;
        }
        set({
          library: { ...library, [snapshot.entry.showId]: snapshot.entry },
          logs: nextLogs,
        });
      },

      logEpisode: (showId, episodeNumber, score = null) => {
        set({
          logs: {
            ...get().logs,
            [logKey(showId, episodeNumber)]: { showId, episodeNumber, watchedAt: Date.now(), score },
          },
        });
      },

      unlogEpisode: (showId, episodeNumber) => {
        const nextLogs = { ...get().logs };
        delete nextLogs[logKey(showId, episodeNumber)];
        set({ logs: nextLogs });
      },

      logEpisodesThrough: (showId, n) => {
        const nextLogs = { ...get().logs };
        for (let episodeNumber = 1; episodeNumber <= n; episodeNumber++) {
          const key = logKey(showId, episodeNumber);
          if (nextLogs[key] === undefined) {
            nextLogs[key] = { showId, episodeNumber, watchedAt: Date.now(), score: null };
          }
        }
        set({ logs: nextLogs });
      },

      setLogsBulk: (logs) => {
        // Upsert by key so re-imports repair existing rows instead of skipping them.
        const nextLogs = { ...get().logs };
        for (const log of logs) {
          nextLogs[logKey(log.showId, log.episodeNumber)] = log;
        }
        set({ logs: nextLogs });
      },

      mergeImport: (entries, incomingLogs) => {
        const before = get();
        // An old backup may still hold import-day stamps, which would win as "newer".
        const logs = Object.values(
          clearImportDates(Object.fromEntries(incomingLogs.map((log) => [logKey(log.showId, log.episodeNumber), log]))),
        );
        const library: Record<string, LibraryEntry> = { ...before.library };
        const writtenEntries = new Map<string, LibraryEntry>();
        for (const entry of entries) {
          const key = String(entry.showId);
          const merged = library[key] ? mergeEntry(library[key], entry) : entry;
          library[key] = merged;
          writtenEntries.set(key, merged);
        }
        const nextLogs = { ...before.logs };
        const writtenLogs = new Map<string, EpisodeLog>();
        for (const log of logs) {
          const key = logKey(log.showId, log.episodeNumber);
          const merged = nextLogs[key] ? mergeLog(nextLogs[key], log) : log;
          nextLogs[key] = merged;
          writtenLogs.set(key, merged);
        }
        set({ library, logs: nextLogs });
        return () =>
          set((s) => ({
            library: revertRecords(s.library, before.library, writtenEntries),
            logs: revertRecords(s.logs, before.logs, writtenLogs),
          }));
      },

      patchEntries: (patches) => {
        const before = get().library;
        const library = { ...before };
        const written = new Map<string, LibraryEntry>();
        for (const [showId, patch] of patches) {
          if (!before[showId]) continue;
          library[showId] = { ...before[showId], ...patch };
          written.set(String(showId), library[showId]);
        }
        set({ library });
        return () => set((s) => ({ library: revertRecords(s.library, before, written) }));
      },

      setOffset: (showId, offsetMinutes) => {
        const nextOffsets = { ...get().offsets };
        if (offsetMinutes === undefined || offsetMinutes === 0 || Number.isNaN(offsetMinutes)) {
          delete nextOffsets[showId];
        } else {
          nextOffsets[showId] = offsetMinutes;
        }
        // The read-time transform (src/queries/offsets.ts) subscribes to this
        // slice, so a change repaints countdowns without a refetch.
        set({ offsets: nextOffsets });
      },

      setEpisodeOffset: (showId, offset) => {
        const next = { ...get().episodeOffsets };
        const defaultOffset = DEFAULT_EPISODE_OFFSETS[showId] ?? 0;
        if (offset === undefined || Number.isNaN(offset)) {
          delete next[showId];
        } else {
          const normalized = Math.max(0, Math.floor(offset));
          if (normalized === defaultOffset) {
            delete next[showId];
          } else {
            next[showId] = normalized;
          }
        }
        set({ episodeOffsets: next });
      },

      skipDrop: (showId, episodeNumber) => {
        set({
          dropSkips: {
            ...get().dropSkips,
            [showId]: { episode: episodeNumber, skippedAt: Date.now() },
          },
        });
      },

      unskipDrop: (showId) => {
        const nextSkips = { ...get().dropSkips };
        delete nextSkips[showId];
        set({ dropSkips: nextSkips });
      },

      decideSeason: (picks, choice) => {
        const before = get();
        const library = { ...before.library };
        const seasonSkips = { ...before.seasonSkips };
        const now = Date.now();
        for (const { showId, idMal } of picks) {
          if (choice === 'skip') seasonSkips[showId] = now;
          else delete seasonSkips[showId];
          if (choice === 'skip' || choice === 'none') {
            delete library[showId];
          } else {
            library[showId] = {
              ...(library[showId] ?? { showId, idMal, showScore: null, source: 'manual' as const }),
              status: choice,
              updatedAt: now,
            };
          }
        }
        // Watched episodes stay when a show leaves the list here: they are history, not a pick.
        set({ library, seasonSkips });
        return () =>
          set((s) => {
            const restored = { library: { ...s.library }, seasonSkips: { ...s.seasonSkips } };
            for (const { showId } of picks) {
              if (before.library[showId]) restored.library[showId] = before.library[showId];
              else delete restored.library[showId];
              if (before.seasonSkips[showId]) restored.seasonSkips[showId] = before.seasonSkips[showId];
              else delete restored.seasonSkips[showId];
            }
            return restored;
          });
      },

      setOverrides: (overrides) => {
        set({ overrides });
      },

      splitShow: (showId) => {
        const { overrides } = get();
        if (overrides.splits.includes(showId)) return;
        set({ overrides: { ...overrides, splits: [...overrides.splits, showId] } });
      },

      mergeShow: (showId, targetSeriesId) => {
        const { overrides } = get();
        set({ overrides: { ...overrides, merges: { ...overrides.merges, [showId]: targetSeriesId } } });
      },

      setUiPrefs: (partial) => {
        set({ uiPrefs: { ...get().uiPrefs, ...partial } });
      },

      clearAll: () => {
        set(emptyData());
        useUserData.persist.clearStorage();
      },
    }),
    {
      name: USER_DATA_KEY,
      version: 3,
      storage: createJSONStorage(() => guardedStorage),
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted as Partial<PersistedUserData> | undefined) };
        return { ...merged, logs: clearImportDates(merged.logs) };
      },
      partialize: (state): PersistedUserData => ({
        library: state.library,
        logs: state.logs,
        offsets: state.offsets,
        episodeOffsets: state.episodeOffsets,
        overrides: state.overrides,
        uiPrefs: state.uiPrefs,
        dropSkips: state.dropSkips,
        seasonSkips: state.seasonSkips,
      }),
    },
  ),
);

/**
 * Every write persists the whole blob, so a second tab still holding the old
 * state would erase this tab's changes with its next one. `storage` fires only
 * in the tabs that did not write, and re-reading does not write back.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== USER_DATA_KEY) return;
    if (event.newValue === null) useUserData.setState(emptyData());
    else void useUserData.persist.rehydrate();
  });
}

// Components expect arrays; memoize per record identity so selector results
// are referentially stable between renders.
const libraryArrayCache = new WeakMap<Record<number, LibraryEntry>, LibraryEntry[]>();
export function selectLibraryArray(state: Pick<UserDataState, 'library'>): LibraryEntry[] {
  let arr = libraryArrayCache.get(state.library);
  if (arr === undefined) {
    arr = Object.values(state.library);
    libraryArrayCache.set(state.library, arr);
  }
  return arr;
}

const logsArrayCache = new WeakMap<Record<string, EpisodeLog>, EpisodeLog[]>();
export function selectLogsArray(state: Pick<UserDataState, 'logs'>): EpisodeLog[] {
  let arr = logsArrayCache.get(state.logs);
  if (arr === undefined) {
    arr = Object.values(state.logs);
    logsArrayCache.set(state.logs, arr);
  }
  return arr;
}
