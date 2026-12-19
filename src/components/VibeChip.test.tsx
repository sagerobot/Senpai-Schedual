/** @vitest-environment happy-dom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeQuietEntry } from '../lib/vibesFile';
import { VibeChip } from './VibeChip';

function makeQuiet(overrides: Partial<VibeQuietEntry> = {}): VibeQuietEntry {
  return {
    showId: 195604,
    episode: 8,
    airedAt: Math.floor((Date.now() - 48 * 60 * 60 * 1000) / 1000),
    asOf: new Date().toISOString(),
    settled: true,
    status: 'quiet',
    upvotes: 3,
    comments: 2,
    url: 'https://www.reddit.com/r/anime/comments/1y1z2qw/black_clover_season_2_episode_8_discussion/',
    ...overrides,
  };
}

describe('VibeChip quiet guard', () => {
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

  async function render(vibe: VibeQuietEntry) {
    await act(async () => {
      root.render(<VibeChip vibe={vibe} showTitle="Black Clover Season 2" onOpen={vi.fn()} />);
    });
  }

  it('hides unverified quiet entries with 0 upvotes (missing metadata)', async () => {
    await render(makeQuiet({ upvotes: 0, comments: 1 }));
    expect(container.textContent).toBe('');
  });

  it('hides unverified quiet entries with more than 4 comments', async () => {
    await render(makeQuiet({ upvotes: 173, comments: 79 }));
    expect(container.textContent).toBe('');
  });

  it('still renders verified quiet entries with upvotes >= 1 and comments <= 4', async () => {
    await render(makeQuiet({ upvotes: 3, comments: 2 }));
    expect(container.textContent).toContain('Zzz');
    expect(container.textContent).toContain('2');
  });

  it('still renders the blue New badge for just-aired quiet entries', async () => {
    await render(
      makeQuiet({
        airedAt: Math.floor((Date.now() - 30 * 60 * 1000) / 1000),
        settled: false,
        upvotes: 0,
        comments: 0,
      }),
    );
    expect(container.textContent).toContain('New');
  });
});
