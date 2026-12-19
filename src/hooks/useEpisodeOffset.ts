import { resolveEpisodeOffset } from '../lib/episodeNumber';
import { useUserData } from '../stores/userData';

/** Reactive display-layer episode offset for one show (0 when unshifted). */
export function useEpisodeOffset(showId: number): number {
  return useUserData((s) => resolveEpisodeOffset(showId, s.episodeOffsets));
}

/** Reactive map of user episode-offset overrides (for multi-show lists). */
export function useEpisodeOffsets(): Readonly<Record<number, number>> {
  return useUserData((s) => s.episodeOffsets);
}

/** Imperative lookup for event handlers and toast copy outside render. */
export function getEpisodeOffset(showId: number): number {
  return resolveEpisodeOffset(showId, useUserData.getState().episodeOffsets);
}
