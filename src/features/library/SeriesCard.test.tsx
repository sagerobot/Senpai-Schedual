/** @vitest-environment happy-dom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeriesEntry } from '../../series/labeling';
import type { AnimeMedia, EpisodeLog, LibraryEntry, LibraryStatus } from '../../types';
import { SeriesCard } from './SeriesCard';

const season = (id: number, episodes?: number): SeriesEntry => ({
  id,
  title: `Show ${id}`,
  seasonLabel: `Season ${id}`,
  format: 'TV',
  isAttachment: false,
  startDate: null,
  episodes,
});

const entry = (showId: number, status: LibraryStatus): LibraryEntry => ({
  showId,
  idMal: null,
  status,
  showScore: null,
  source: 'manual',
  updatedAt: 1,
});

const logs = (showId: number, through: number): EpisodeLog[] =>
  Array.from({ length: through }, (_, i) => ({ showId, episodeNumber: i + 1, watchedAt: 0, score: null }));

/** A long-runner with no announced length; `next` is its upcoming episode. */
const longRunner = (next: number | null) =>
  ({
    id: 1,
    coverImage: { large: 'https://example.test/c.jpg' },
    status: 'RELEASING',
    episodes: null,
    nextAiringEpisode: next && { episode: next, airingAt: Date.now() / 1000 + 86_400, timeUntilAiring: 86_400 },
  }) as unknown as AnimeMedia;

describe('SeriesCard', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function render(
    entries: SeriesEntry[],
    libraryEntries: LibraryEntry[],
    watched: EpisodeLog[],
    media: Record<number, AnimeMedia> = {},
  ) {
    await act(async () => {
      root.render(
        <SeriesCard
          series={{ seriesId: 1, title: 'Show', entries }}
          libraryEntries={libraryEntries}
          logs={watched}
          media={media}
        />,
      );
    });
    return container.textContent;
  }

  it('measures a show with no announced length against the episodes that have aired', async () => {
    const text = await render([season(1)], [entry(1, 'watching')], logs(1, 5), { 1: longRunner(9) });
    expect(text).toContain('5 / 8 Eps');
  });

  it('admits an unknown total instead of reading as finished', async () => {
    const text = await render([season(1)], [entry(1, 'watching')], logs(1, 5), { 1: longRunner(null) });
    expect(text).toContain('5 / ? Eps');
  });

  it('says how much of the franchise is in the library', async () => {
    const all = [season(1, 12), season(2, 12), season(3, 12)];
    expect(await render(all, [entry(2, 'completed')], logs(2, 12))).toContain('1 of 3 Seasons');
    expect(await render(all, all.map((s) => entry(s.id, 'completed')), logs(2, 12))).toMatch(/•3 Seasons/);
  });
});
