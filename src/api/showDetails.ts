import { z } from 'zod';
import { postEnvelope } from './aiEnvelope';

/**
 * Pure fetchers for what the detail modal adds to a show's AniList record.
 * Each is its own query (`useShowDetailsQuery`), so a slow or dead service
 * only ever holds up its own part of the window.
 */

export interface KitsuDetails {
  averageRating: string | null;
  synopsis: string | null;
}

const KitsuResponseSchema = z.object({
  data: z.array(
    z.object({
      attributes: z.object({
        averageRating: z.string().nullish(),
        synopsis: z.string().nullish(),
      }),
    }),
  ),
});

/** Kitsu's best title match, or `null` when it has none. Throws when Kitsu can't answer. */
export async function fetchKitsuDetails(title: string): Promise<KitsuDetails | null> {
  const url = `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(title)}&page[limit]=1&fields[anime]=averageRating,synopsis`;
  // An unreachable host can hold a connection for 20s+.
  const res = await fetch(url, { signal: AbortSignal.timeout(4_000) });
  if (!res.ok) throw new Error(`Kitsu responded ${res.status}`);
  const match = KitsuResponseSchema.parse(await res.json()).data[0]?.attributes;
  if (match === undefined) return null;
  return { averageRating: match.averageRating || null, synopsis: match.synopsis || null };
}

const SummaryPayloadSchema = z.object({ summary: z.string().min(1) });

/**
 * The AI summary, or `null` when the server has none to give right now. The
 * server looks the synopsis up itself; what it writes is shared with every visitor.
 */
export async function fetchAiSummary(showId: number): Promise<string | null> {
  const result = await postEnvelope('/api/generate-summary', { showId }, SummaryPayloadSchema);
  return result.kind === 'ok' ? result.data.summary : null;
}
