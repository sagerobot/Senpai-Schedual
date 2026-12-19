import type { SeriesGraph } from '../series/labeling';

/**
 * Display-layer continuous episode numbering.
 *
 * AniList starts every new season entry at Episode 1, while Crunchyroll and
 * other platforms often continue counting from prior seasons (e.g. Black
 * Clover Season 2 airs as 171, 172, ... instead of 1, 2, ...).
 *
 * Offsets are strictly a read-time display transform: internal storage keys
 * (`logs`, `dropSkips`), `vibes.get`, airing/behind/premiere/finale math,
 * `logEpisodesThrough`, and `?ep=` permalinks always keep AniList's 1-based
 * season-local episode index.
 *
 * Verified AniList media IDs -> offset added to season-local episode numbers.
 */
export const DEFAULT_EPISODE_OFFSETS: Readonly<Record<number, number>> = {
  // Black Clover Season 2 (starts at 171)
  195604: 170,
  // JUJUTSU KAISEN S2, S3 Part 1, S3 Part 2 (starts at 25, 48, 60)
  145064: 24,
  172463: 47,
  209895: 59,
  // My Hero Academia S2–Final Season (starts at 14, 39, 64, 89, 114, 139, 160)
  21856: 13,
  100166: 38,
  104276: 63,
  117193: 88,
  139630: 113,
  163139: 138,
  182896: 159,
  // The Apothecary Diaries S2, S3, S3 Cour 2 (starts at 25, 49, 61)
  176301: 24,
  195516: 48,
  200927: 60,
  // Solo Leveling Season 2 (starts at 13)
  176496: 12,
  // Frieren: Beyond Journey's End S2, S3 (starts at 29, 39)
  182255: 28,
  209939: 38,
  // Re:ZERO S2, S2 Part 2, S3, S4, S5 (starts at 26, 39, 51, 67, 86)
  108632: 25,
  119661: 38,
  163134: 50,
  189046: 66,
  219904: 85,
  // Attack on Titan S2, S3, S3 Part 2, Final, Final Part 2 (starts at 26, 38, 50, 60, 76)
  20958: 25,
  99147: 37,
  104578: 49,
  110277: 59,
  131681: 75,
  // Shangri-La Frontier S2, S3 (starts at 26, 51)
  176508: 25,
  189323: 50,
  // SPY x FAMILY Cour 2, S2, S3, S4 (starts at 13, 26, 38, 51)
  142838: 12,
  158927: 25,
  177937: 37,
  219714: 50,
};

/**
 * Resolve the display offset for a show. An explicit user override (including
 * `0` to reset a default-shifted show back to Episode 1) always wins.
 */
export function resolveEpisodeOffset(
  showId: number,
  userOffsets?: Readonly<Record<number, number>>,
): number {
  const override = userOffsets?.[showId];
  if (override !== undefined && Number.isFinite(override)) {
    return Math.max(0, Math.floor(override));
  }
  return DEFAULT_EPISODE_OFFSETS[showId] ?? 0;
}

/** Shift a 1-based season-local episode number for display. */
export function displayEpisode(seasonEpisode: number, offset: number): number {
  return seasonEpisode + offset;
}

/**
 * Sum the episode counts of all main-line (non-attachment) entries preceding
 * `showId` in a franchise graph, or `null` when unavailable or incomplete.
 */
export function priorSeasonEpisodeCount(
  graph: SeriesGraph | null | undefined,
  showId: number,
): number | null {
  if (!graph) return null;
  const idx = graph.entries.findIndex((e) => e.id === showId);
  if (idx <= 0 || graph.entries[idx].isAttachment) return null;

  const prior = graph.entries.slice(0, idx).filter((e) => !e.isAttachment);
  if (prior.length === 0) return null;

  let total = 0;
  for (const entry of prior) {
    if (entry.episodes == null || entry.episodes <= 0) return null;
    total += entry.episodes;
  }
  return total;
}

export function formatEpisodeStart(offset: number): string {
  return offset === 0 ? 'Starts at Episode 1' : `Starts at Episode ${offset + 1}`;
}
