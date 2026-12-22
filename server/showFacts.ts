/**
 * What the server itself knows about a show, read from AniList by id.
 *
 * Summaries and vibe checks are cached per show and handed to every visitor
 * (and harvested onto the `data` branch for good), so the text they are written
 * from must never be the requester's word. A client names a show; this module
 * says what that show is.
 */

const ANILIST_URL = "https://graphql.anilist.co";
export const ANILIST_TIMEOUT_MS = 15_000;

const SHOW_QUERY = `
  query($id: Int) {
    Media(id: $id, type: ANIME) {
      title { english userPreferred }
      description(asHtml: false)
    }
  }
`;

interface AniListShowResponse {
  data?: {
    Media?: {
      title: { english: string | null; userPreferred: string | null };
      description: string | null;
    } | null;
  } | null;
}

export interface ShowFacts {
  title: string;
  /** Plain text; "" when AniList has no synopsis. */
  synopsis: string;
}

export function displayTitle(title: { english: string | null; userPreferred: string | null }, id: number): string {
  return title.english || title.userPreferred || `#${id}`;
}

/** Throws when AniList cannot be reached or does not know the id. */
export async function fetchShowFacts(showId: number): Promise<ShowFacts> {
  const res = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: SHOW_QUERY, variables: { id: showId } }),
    signal: AbortSignal.timeout(ANILIST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`AniList responded ${res.status} for show ${showId}`);
  const media = ((await res.json()) as AniListShowResponse).data?.Media;
  if (!media) throw new Error(`AniList does not know show ${showId}`);
  return {
    title: displayTitle(media.title, showId).slice(0, 200),
    synopsis: (media.description ?? "").replace(/<[^>]+>/g, " ").trim().slice(0, 8000),
  };
}
