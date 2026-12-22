import type { AnimeMedia } from '../types';
import { displayTitle } from './displayTitle';
import { displayEpisode } from './episodeNumber';

/**
 * "Add to calendar": the rest of a season as an .ics file.
 *
 * AniList announces only the next air time, so later episodes are that time plus
 * whole weeks. Times are written in UTC: broadcasts follow Japan, which has no
 * DST, so the calendar app shifts the local hour exactly when it should. Event
 * ids are stable per episode, so importing again moves events, never doubles them.
 */

const WEEK_SEC = 7 * 24 * 3600;
const EPISODE_SEC = 30 * 60;
/** Two cours. A long-runner's planned count is a guess, not a schedule. */
const MAX_EVENTS = 26;

/** RFC 5545 basic UTC form: 20260104T150000Z. */
function stamp(sec: number): string {
  return new Date(sec * 1000).toISOString().replace(/[-:]|\.\d{3}/g, '');
}

function escapeText(text: string): string {
  return text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
}

/** Lines are capped at 75 octets; continuations start with a space. Splits between characters, never inside one. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = '';
  let used = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (used + size > 75) {
      out += '\r\n ';
      used = 1;
    }
    out += char;
    used += size;
  }
  return out;
}

/** `null` when no future episode is announced. `epOffset` is the display numbering shift. */
export function buildCalendar(anime: AnimeMedia, epOffset: number, nowSec: number): string | null {
  const next = anime.nextAiringEpisode;
  if (!next || next.airingAt <= nowSec) return null;

  const remaining = anime.episodes === null ? 1 : anime.episodes - next.episode + 1;
  const count = Math.min(Math.max(remaining, 1), MAX_EVENTS);
  const title = displayTitle(anime);

  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Senpai Schedule//EN'];
  for (let i = 0; i < count; i++) {
    const start = next.airingAt + i * WEEK_SEC;
    lines.push(
      'BEGIN:VEVENT',
      `UID:senpai-${anime.id}-${next.episode + i}@senpai-schedule`,
      `DTSTAMP:${stamp(nowSec)}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(start + EPISODE_SEC)}`,
      `SUMMARY:${escapeText(`${title} · Episode ${displayEpisode(next.episode + i, epOffset)}`)}`,
      ...(i > 0 ? [`DESCRIPTION:${escapeText('Estimated weekly slot. Breaks and delays can move it.')}`] : []),
      `URL:https://anilist.co/anime/${anime.id}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
