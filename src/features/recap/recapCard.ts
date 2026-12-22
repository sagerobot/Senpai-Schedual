import { displayTitle } from '../../lib/displayTitle';
import type { Recap } from '../../lib/recap';
import { seasonLabel } from '../../routes/season';

/**
 * The shareable picture: one 4:5 PNG drawn in the browser, so nothing about a
 * user's history leaves the device until they send it themselves.
 *
 * It sits on the theme-invariant scrim, like any text over artwork, and takes
 * the accent and the fonts from the active theme.
 */

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 72;
const INNER = WIDTH - MARGIN * 2;
const ART_HEIGHT = 760;

/**
 * AniList's CDN allows cross-origin reads, but a copy the browser cached for a
 * plain `<img>` carries no such permission and fails here, hence the second,
 * cache-skipping try. A poster that still fails is left out, not fatal.
 */
async function loadArt(url: string): Promise<ImageBitmap | null> {
  try {
    const response = await fetch(url).catch(() => fetch(url, { cache: 'reload' }));
    return response.ok ? await createImageBitmap(await response.blob()) : null;
  } catch {
    return null;
  }
}

/** `object-fit: cover`, biased to the top, where covers keep their faces. */
function drawCover(ctx: CanvasRenderingContext2D, img: ImageBitmap, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 4, sw, sh, x, y, w, h);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) shown[maxLines - 1] += '…';
  return shown.map((l) => clip(ctx, l, maxWidth));
}

function clip(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > maxWidth) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

export async function drawRecapCard(recap: Recap): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const white = token('--color-fg-inverse');
  const accent = token('--color-accent-500');
  const display = token('--font-display');
  const sans = token('--font-sans');

  // The podium when there are scores, else whatever was watched most.
  const featured = (recap.ranking.length > 0 ? recap.ranking : recap.shows).slice(0, 5);
  const [art] = await Promise.all([
    Promise.all(featured.map(({ anime }) => loadArt(anime.coverImage.extraLarge ?? anime.coverImage.large))),
    document.fonts.load(`700 64px ${display}`),
    document.fonts.load(`600 32px ${sans}`),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw images.');

  if (art[0]) {
    drawCover(ctx, art[0], 0, 0, WIDTH, ART_HEIGHT);
    // Erase the art toward its lower edge, then lay the ground underneath it.
    const fade = ctx.createLinearGradient(0, 0, 0, ART_HEIGHT);
    fade.addColorStop(0, 'rgb(0 0 0 / 0.6)');
    fade.addColorStop(0.28, 'rgb(0 0 0 / 0.15)');
    fade.addColorStop(0.62, 'rgb(0 0 0 / 0.65)');
    fade.addColorStop(1, 'rgb(0 0 0 / 1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, WIDTH, ART_HEIGHT);
  }
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = token('--color-scrim');
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalCompositeOperation = 'source-over';

  const text = (value: string, x: number, y: number, font: string, alpha = 1, color = white) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.fillText(value, x, y);
    ctx.globalAlpha = 1;
  };

  const aired = recap.group === 'aired';
  text(aired ? `My ${seasonLabel(recap)} in anime` : `Older anime I logged in ${seasonLabel(recap)}`, MARGIN, 112, `700 48px ${display}`);

  const top = featured[0];
  if (top) {
    ctx.font = `700 68px ${display}`;
    const lines = wrap(ctx, displayTitle(top.anime), INNER, 2);
    const firstLine = 660 - (lines.length - 1) * 76;
    const label = recap.ranking.length === 0 ? 'Most watched' : aired ? 'Show of the season' : 'My favorite';
    text(label, MARGIN, firstLine - 84, `600 30px ${sans}`, 0.85);
    lines.forEach((line, i) => text(line, MARGIN, firstLine + i * 76, `700 68px ${display}`));
  }

  const stats: [string, string][] = [
    [String(recap.episodes), recap.episodes === 1 ? 'episode' : 'episodes'],
    [formatHours(recap.minutes), 'hours'],
    [String(recap.shows.length), recap.shows.length === 1 ? 'show' : 'shows'],
  ];
  if (recap.averageScore !== null) stats.push([recap.averageScore.toFixed(1), 'avg score']);
  const column = INNER / stats.length;
  stats.forEach(([value, label], i) => {
    text(value, MARGIN + i * column, 800, `700 72px ${display}`);
    text(label, MARGIN + i * column, 846, `500 28px ${sans}`, 0.7);
  });

  const gap = 20;
  const posterWidth = (INNER - gap * 4) / 5;
  const posterHeight = posterWidth * 1.42;
  featured.forEach((show, i) => {
    const x = MARGIN + i * (posterWidth + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, 904, posterWidth, posterHeight, 16);
    ctx.clip();
    const poster = art[i];
    if (poster) {
      drawCover(ctx, poster, x, 904, posterWidth, posterHeight);
    } else {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = accent;
      ctx.fillRect(x, 904, posterWidth, posterHeight);
    }
    ctx.restore();
    if (show.score !== null) {
      text(show.score.toFixed(1), x, 904 + posterHeight + 44, `700 34px ${display}`);
    }
  });

  ctx.fillStyle = accent;
  ctx.fillRect(MARGIN, 1254, 56, 6);
  if (recap.type) text(recap.type.title, MARGIN, 1304, `700 34px ${display}`);
  ctx.textAlign = 'right';
  text(window.location.host, WIDTH - MARGIN, 1304, `500 26px ${sans}`, 0.6);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be created.'))), 'image/png');
  });
}

/** Whole hours, except under ten, where the half hour is noticeable. */
export function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return hours < 10 ? String(Math.round(hours * 10) / 10) : Math.round(hours).toLocaleString();
}
