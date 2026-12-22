/**
 * An upstream synopsis as plain text, line breaks kept.
 *
 * AniList, MyAnimeList and Kitsu synopses are written by their users and arrive
 * with markup in them. They are parsed into an inert document (nothing runs or
 * loads) and only the text is taken, so none of it ever reaches the page as HTML.
 */
export function synopsisText(raw: string): string {
  const doc = new DOMParser().parseFromString(raw.replace(/<br\s*\/?>[ \t]*(\r?\n)?/gi, '\n'), 'text/html');
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}
