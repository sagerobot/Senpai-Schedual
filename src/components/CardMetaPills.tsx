import { Star } from 'lucide-react';
import type { ReactNode } from 'react';

interface CardMetaPillsProps {
  /** "Season 2 • 8/12" — the left pill, which adds "watched" where it fits. */
  progress: ReactNode;
  /** The user's running average across logged episodes, or null before any. */
  userAvgScore: number | null;
}

/**
 * The header pills every hero card shares, right-aligned on their own row so
 * the title above keeps its full width and the pills land at the same spot
 * on every card in a row. A narrow card drops the word "watched", then
 * truncates the progress pill; the row never leaves the card.
 */
export function CardMetaPills({ progress, userAvgScore }: CardMetaPillsProps) {
  return (
    <div className="@container mb-1 mt-1.5 flex h-6 items-center justify-end gap-1.5">
      <span className="min-w-0 truncate rounded-full border border-hero-drops-edge bg-hero-drops-well px-2 py-0.5 text-caption text-hero-text-mid">
        {progress}
        <span className="hidden @min-[280px]:inline"> watched</span>
      </span>
      {userAvgScore !== null && (
        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-accent-500/30 bg-hero-drops-accent-well px-2 py-0.5 text-caption font-semibold text-accent-300 shadow-glow-sm">
          <Star className="h-3 w-3 fill-accent-400 text-accent-400" aria-hidden="true" />
          Your Avg {userAvgScore.toFixed(1)}
        </span>
      )}
    </div>
  );
}
