import { Star } from 'lucide-react';
import { displayTitle } from '../../lib/displayTitle';
import type { AnimeMedia } from '../../types';

export interface WatchedShow {
  anime: AnimeMedia;
  episodes: number;
  score: number | null;
  /** Newest log or library change, for sorting. */
  updatedAt: number;
}

/** Every show with a watched episode, dated or not, one poster each. */
export function WatchedList({ shows, onSelect }: { shows: WatchedShow[]; onSelect: (id: number) => void }) {
  return (
    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(130px,1fr))] sm:gap-4">
      {shows.map(({ anime, episodes, score }) => (
        <li key={anime.id}>
          <button
            type="button"
            onClick={() => onSelect(anime.id)}
            className="group block w-full rounded-inner text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img
              src={anime.coverImage.large}
              alt=""
              loading="lazy"
              className="aspect-[2/3] w-full rounded-inner border border-edge object-cover transition-colors group-hover:border-accent-500"
            />
            <span className="mt-2 line-clamp-2 text-label font-medium text-fg-secondary">{displayTitle(anime)}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption tabular-nums text-fg-muted">
              <span>
                {episodes}
                {anime.episodes ? ` of ${anime.episodes}` : ''} ep{(anime.episodes ?? episodes) === 1 ? '' : 's'}
              </span>
              {score !== null && (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span className="sr-only">Your score </span>
                  {Number.isInteger(score) ? score : score.toFixed(1)}
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
