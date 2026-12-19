import { cn } from '../lib/utils';
import { isJustAired, isVerifiedQuiet, type VibeEntry } from '../lib/vibesFile';
import { Tooltip } from './ui/Tooltip';

/**
 * Sentiment is spelled out, never colour alone. Tokens: sent-* (docs §3).
 * Exported so other surfaces (the Run's verdict pills, aspect chips) reuse the
 * one recipe instead of growing inline copies.
 */
export const SENTIMENT = {
  positive: {
    label: 'Positive',
    flat: 'border-sent-positive/40 bg-sent-positive/10 text-sent-positive-fg',
    glass: 'border-sent-positive/40 bg-scrim/70 text-sent-positive-fg backdrop-blur-md shadow-e2',
    dot: 'bg-sent-positive',
  },
  mixed: {
    label: 'Mixed',
    flat: 'border-sent-mixed/40 bg-sent-mixed/10 text-sent-mixed-fg',
    glass: 'border-sent-mixed/40 bg-scrim/70 text-sent-mixed-fg backdrop-blur-md shadow-e2',
    dot: 'bg-sent-mixed',
  },
  negative: {
    label: 'Negative',
    flat: 'border-sent-negative/40 bg-sent-negative/10 text-sent-negative-fg',
    glass: 'border-sent-negative/40 bg-scrim/70 text-sent-negative-fg backdrop-blur-md shadow-e2',
    dot: 'bg-sent-negative',
  },
  /** Thread verified, discussion never showed up. */
  quiet: {
    label: 'Zzz',
    flat: 'border-sent-quiet/40 bg-sent-quiet/10 text-sent-quiet-fg',
    glass: 'border-sent-quiet/40 bg-scrim/70 text-sent-quiet-fg backdrop-blur-md shadow-e2',
    dot: 'bg-sent-quiet',
  },
  /** Episode under 2h old — the thread is still filling up. */
  new: {
    label: 'New',
    flat: 'border-sent-new/40 bg-sent-new/10 text-sent-new-fg',
    glass: 'border-sent-new/40 bg-scrim/70 text-sent-new-fg backdrop-blur-md shadow-e2',
    dot: 'bg-sent-new',
  },
} as const;

function compactCount(value: number): string {
  if (value < 1000) return String(value);
  const thousands = value / 1000;
  return `${thousands < 10 ? thousands.toFixed(1) : Math.round(thousands)}k`;
}

/** Enough of the summary to be worth hovering, without a paragraph in a tooltip. */
function firstSentence(summary: string): string {
  const end = summary.search(/[.!?](\s|$)/);
  return end === -1 ? summary : summary.slice(0, end + 1);
}

export interface VibeChipProps {
  /** The remembered reading; `undefined` or `not_found` renders nothing. */
  vibe: VibeEntry | undefined;
  /** The show's display title, for the chip's accessible name. */
  showTitle: string;
  onOpen: () => void;
  /** `glass` sits on top of artwork, `flat` inside a card body. */
  variant?: 'flat' | 'glass';
  className?: string;
}

const CHIP_SHAPE =
  'relative flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-micro font-semibold transition-colors ' +
  // The chip stays small so it cannot crowd the card, but the touch target
  // does not: the overlay gives it the 44px height the rest of the app's
  // controls have without taking that much room.
  "after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-['']";

/**
 * The one r/anime sentiment chip, shared by the rich Today's Drops banner and
 * the Catch-Up Queue cards (the old `EpisodeCard`, which drew its own copy
 * inline, is gone). It exists so no surface can drift from the vocabulary
 * (Positive / Mixed / Negative / Zzz / New + comment count, identical everywhere).
 *
 * Three states beyond the sentiments:
 * - `found` + just aired — the sentiment chip gains a blue "New" companion, so
 *   an early read is visibly an early read.
 * - `quiet` + just aired — blue "New" alone: the thread exists, discussion is
 *   still forming, and a grey Zzz would slander a two-hour-old episode.
 * - `quiet` past that window — grey "Zzz" with the comment count: the thread
 *   never filled up, and the count says exactly how quiet it is.
 *
 * An absent chip already says "no signal", so a missing or `not_found` entry
 * renders nothing rather than an empty state.
 */
export function VibeChip({ vibe, showTitle, onOpen, variant = 'flat', className }: VibeChipProps) {
  if (vibe === undefined || vibe.status === 'not_found') return null;

  const justAired = isJustAired(vibe);
  const newTone = SENTIMENT.new;
  const open = (e: React.MouseEvent) => {
    e.stopPropagation();
    onOpen();
  };

  if (vibe.status === 'quiet') {
    if (!justAired && !isVerifiedQuiet(vibe)) return null;
    const tone = justAired ? newTone : SENTIMENT.quiet;
    return (
      <Tooltip
        label={
          justAired
            ? 'Just released — the discussion thread is still filling up'
            : `Only ${vibe.comments} comment${vibe.comments === 1 ? '' : 's'} — not enough for a sentiment read`
        }
        className={cn('shrink-0', className)}
      >
        <button
          type="button"
          onClick={open}
          aria-label={`Episode ${vibe.episode} ${
            justAired ? 'just released, discussion forming' : `discussion is quiet, ${vibe.comments} comments`
          }. Open ${showTitle}`}
          className={cn(CHIP_SHAPE, variant === 'glass' ? tone.glass : tone.flat)}
        >
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', tone.dot)} aria-hidden="true" />
          {tone.label}
          {vibe.comments > 0 && <span className="font-medium opacity-80">· {compactCount(vibe.comments)}</span>}
        </button>
      </Tooltip>
    );
  }

  const tone = SENTIMENT[vibe.indicator];

  return (
    <span className={cn('flex shrink-0 items-center gap-1', className)}>
      {justAired && (
        <span
          className={cn(
            'flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-micro font-semibold',
            variant === 'glass' ? newTone.glass : newTone.flat,
          )}
        >
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', newTone.dot)} aria-hidden="true" />
          {newTone.label}
        </span>
      )}
      <Tooltip label={firstSentence(vibe.summary)} className="shrink-0">
        <button
          type="button"
          onClick={open}
          aria-label={`Episode ${vibe.episode} community vibe: ${tone.label}${
            vibe.comments > 0 ? `, ${vibe.comments} comments` : ''
          }${justAired ? ', just released' : ''}. Open ${showTitle}`}
          className={cn(CHIP_SHAPE, variant === 'glass' ? tone.glass : tone.flat)}
        >
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', tone.dot)} aria-hidden="true" />
          {tone.label}
          {vibe.comments > 0 && <span className="font-medium opacity-80">· {compactCount(vibe.comments)}</span>}
        </button>
      </Tooltip>
    </span>
  );
}
