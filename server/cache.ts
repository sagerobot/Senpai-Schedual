import { LRUCache } from "lru-cache";
import type { VibeData } from "./schemas";

/**
 * In-memory LRU cache for AI output. No disk persistence — the deploy target
 * filesystem (Cloud Run) is ephemeral anyway, and the daily budgets bound the
 * worst-case rebuild cost after a restart.
 *
 * Keys are namespaced through typed helpers only, so namespaces cannot collide
 * (a client-supplied showId can no longer address another namespace: showId is
 * validated as a positive int before it ever reaches this module).
 *
 * Every value is stored with the moment it was written and whether it is a
 * negative/fallback result, because `GET /api/cache-export` hands the harvestable
 * ones to the scheduled routine that folds them into the `data` branch — see
 * `exportableEntries` below for what qualifies and why.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const TTL = {
  summary: 30 * DAY,
  vibe: 7 * DAY,
  fallback: 1 * HOUR, // negative/fallback entries — retry-able soon, never hammered
} as const;

interface Entry {
  value: string | VibeData;
  /** Epoch ms. */
  storedAt: number;
  /** A negative result or a degraded stand-in, not a real reading. */
  fallback: boolean;
}

const cache = new LRUCache<string, Entry>({ max: 5000 });

function read(key: string): string | VibeData | undefined {
  return cache.get(key)?.value;
}

function write(key: string, value: string | VibeData, ttl: number, fallback = false): void {
  cache.set(key, { value, storedAt: Date.now(), fallback }, { ttl });
}

// --- summaries -------------------------------------------------------------

export function getSummary(showId: number): string | undefined {
  return read(`summary:${showId}`) as string | undefined;
}

export function setSummary(showId: number, summary: string): void {
  write(`summary:${showId}`, summary, TTL.summary);
}

// --- community vibes -------------------------------------------------------

export function getVibe(showId: number, episodeNumber: number): VibeData | undefined {
  return read(`vibe:${showId}:${episodeNumber}`) as VibeData | undefined;
}

export function setVibe(
  showId: number,
  episodeNumber: number,
  data: VibeData,
  options?: { fallback?: boolean },
): void {
  const fallback = options?.fallback === true;
  write(`vibe:${showId}:${episodeNumber}`, data, fallback ? TTL.fallback : TTL.vibe, fallback);
}

// --- harvest ---------------------------------------------------------------

export interface ExportedEntry {
  key: string;
  value: string | VibeData;
  /** ISO 8601. */
  storedAt: string;
}

/**
 * Everything a visitor's live request paid for that is worth keeping forever.
 *
 * **Fallback entries are skipped**, which for vibes means "no discussion thread
 * found". The routine folds harvested vibes in as *settled*, and a just-aired
 * episode whose thread does not exist yet would then be frozen as permanently
 * thread-less. Not-found is only ever established by the hourly routine, which
 * knows when the episode aired.
 *
 * Nothing user-specific may enter this cache: the export is public.
 */
export function exportableEntries(): ExportedEntry[] {
  const out: ExportedEntry[] = [];
  for (const [key, entry] of cache.entries()) {
    if (entry.fallback) continue;
    out.push({ key, value: entry.value, storedAt: new Date(entry.storedAt).toISOString() });
  }
  return out;
}
