import {
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import { Button } from '../../components/ui/Button';
import { useFitText } from '../../hooks/useFitText';
import { DUR, EASE_STANDARD, SPRING_POP } from '../../lib/motion';
import { premiereText, serviceText } from '../../lib/premieres';
import type { SeasonChoice } from '../../stores/userData';
import { cn } from '../../lib/utils';
import type { PickerShow } from './usePicker';

type Answer = Exclude<SeasonChoice, 'none'>;

/** How far a swipe has to travel to count, in px. */
const SWIPE = 90;

const TITLE_MIN_PX = 15;
const TITLE_LINE_HEIGHT = 1.12;

/** The whole name, always: it shrinks to fit the lines it has. */
function CardTitle({ title }: { title: string }) {
  const box = useRef<HTMLHeadingElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [max, setMax] = useState({ px: 24, lines: 3 });
  // The slot follows the card, which follows the page's own width, not the window's.
  useEffect(() => {
    const card = box.current?.closest('article');
    if (!card || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      const { width } = entry.contentRect;
      const short = window.matchMedia('(max-height: 480px)').matches;
      setMax(short ? { px: 18, lines: 2 } : width >= 640 ? { px: 28, lines: 4 } : width >= 480 ? { px: 24, lines: 5 } : { px: 23, lines: 2 });
    });
    ro.observe(card);
    return () => ro.disconnect();
  }, []);
  const slot = max.px * max.lines * TITLE_LINE_HEIGHT;
  const { fontSize } = useFitText(box, inner, title, TITLE_MIN_PX, max.px, slot);
  return (
    <h2
      ref={box}
      className="font-display font-bold tracking-tight text-fg"
      style={{ fontSize: `${fontSize}px`, lineHeight: TITLE_LINE_HEIGHT }}
    >
      <span ref={inner} className="block text-balance">
        {title}
      </span>
    </h2>
  );
}

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/** Why this card is worth a look: how far along you are, or how many people are waiting. */
function standing({ story, rank }: PickerShow): string {
  if (story?.left === 0) return "You're caught up on this";
  if (story?.left) return `${story.left} episode${story.left === 1 ? '' : 's'} left before this`;
  return rank === 1 ? 'The most awaited' : `${ordinal(rank ?? 0)} most awaited`;
}

const genresOf = ({ anime }: PickerShow) => anime.genres.slice(0, 3).join(', ');

function continues(show: PickerShow): string {
  const { story } = show;
  if (!story) return genresOf(show);
  return `Continues ${story.title}${story.episodes && story.left === null ? `, after ${story.episodes} episodes` : ''}. ${genresOf(show)}`;
}

function PickCard({
  ref,
  show,
  now,
  onDecide,
  onOpen,
}: {
  /** AnimatePresence takes the leaving card out of the layout through this. */
  ref?: Ref<HTMLElement>;
  show: PickerShow;
  now: number;
  onDecide: (answer: Answer) => void;
  onOpen: () => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const [revealed, setRevealed] = useState(false);
  const drag = useDragControls();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-300, 300], [-7, 7]);
  const addLabel = useTransform(x, [20, SWIPE], [0, 1]);
  const skipLabel = useTransform(x, [-SWIPE, -20], [1, 0]);
  const { anime, title } = show;
  const image = anime.coverImage.extraLarge || anime.coverImage.large;
  const hidden = show.spoils && !revealed;

  const settle = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) >= SWIPE) onDecide(info.offset.x > 0 ? 'watching' : 'skip');
  };

  return (
    <motion.article
      ref={ref}
      data-card={anime.id}
      aria-label={title}
      drag="x"
      dragListener={false}
      dragControls={drag}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.9}
      onDragEnd={settle}
      // Touch only: a mouse drag has to stay free for selecting text.
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse' && !(e.target as Element).closest('[data-answers]')) drag.start(e);
      }}
      style={{ x, rotate }}
      variants={{
        waiting: reduced ? { opacity: 0 } : { scale: 0.97, opacity: 0.4 },
        top: { scale: 1, opacity: 1, transition: reduced ? { duration: DUR.fast } : SPRING_POP },
        gone: (answer: Answer) =>
          reduced
            ? { opacity: 0, transition: { duration: DUR.fast } }
            : answer === 'skip'
              ? { x: -140, y: 60, rotate: -9, opacity: 0, transition: { duration: DUR.standard, ease: EASE_STANDARD } }
              : { x: '-40%', y: '40%', scale: 0.2, opacity: 0, transition: { duration: DUR.standard, ease: EASE_STANDARD } },
      }}
      initial="waiting"
      animate="top"
      exit="gone"
      className={cn(
        'relative z-10 flex w-full touch-pan-y flex-col overflow-hidden rounded-card border border-edge bg-surface-1 shadow-e3',
        // One fixed height for every show, so the buttons never move under a thumb.
        'h-[clamp(356px,calc(100svh-268px),600px)] [@media(min-height:481px)_and_(max-height:700px)]:h-[calc(100svh-214px)]',
        '@min-[560px]/pick:h-[500px] short:h-[clamp(206px,calc(100svh-84px),320px)]',
        '@min-[560px]/pick:grid @min-[560px]/pick:grid-cols-[45fr_55fr] @min-[560px]/pick:grid-rows-[minmax(0,1fr)_auto]',
        'short:grid short:grid-cols-[32fr_68fr] short:grid-rows-[minmax(0,1fr)_auto]',
        'max-md:short:h-[clamp(180px,calc(100svh-189px),320px)]',
      )}
    >
      <motion.span
        aria-hidden="true"
        style={{ opacity: addLabel }}
        className="absolute left-4 top-4 z-20 rounded-control bg-accent-600 px-3 py-1.5 text-sm font-bold text-fg-inverse"
      >
        I’m watching
      </motion.span>
      <motion.span
        aria-hidden="true"
        style={{ opacity: skipLabel }}
        className="absolute right-4 top-4 z-20 rounded-control bg-scrim px-3 py-1.5 text-sm font-bold text-fg-inverse"
      >
        Skip
      </motion.span>

      <button
        type="button"
        onClick={onOpen}
        aria-label={`More about ${title}`}
        className="min-h-0 w-full flex-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @min-[560px]/pick:h-full short:h-full"
      >
        <img
          src={image}
          alt={`Poster for ${title}`}
          draggable={false}
          className="h-full w-full object-cover object-[50%_18%]"
        />
      </button>

      <div className="flex min-h-0 min-w-0 flex-col gap-1.5 px-4 pb-1 pt-3 @min-[560px]/pick:gap-2 @min-[560px]/pick:p-5 @min-[560px]/pick:pb-2 short:gap-1 short:px-4 short:pb-0 short:pt-2.5">
        <p className="text-sm font-semibold text-warning-400 @min-[560px]/pick:text-base short:text-sm">
          {premiereText(anime, now)}
        </p>
        <CardTitle title={title} />
        <p
          className={cn(
            // Beside the poster there is room to spare; under it, the poster gives way, never the buttons.
            'line-clamp-3 text-sm leading-snug text-fg-secondary [@media(max-height:600px)]:line-clamp-2 [@media(min-height:760px)]:line-clamp-4',
            '@min-[560px]/pick:line-clamp-6 @min-[560px]/pick:text-base short:line-clamp-2 short:text-sm',
          )}
        >
          {hidden ? continues(show) : (show.hook ?? continues(show))}
        </p>
        <p className="text-label text-fg-muted max-md:short:hidden">
          {serviceText(anime)} · {standing(show)}
        </p>
        <p className="mt-auto flex flex-wrap gap-x-3 text-label font-semibold text-fg @min-[560px]/pick:gap-x-5 @min-[560px]/pick:text-sm">
          <button type="button" onClick={onOpen} className={LINK}>
            More about it
          </button>
          {hidden && show.hook && (
            <button type="button" onClick={() => setRevealed(true)} className={LINK}>
              Show the story
            </button>
          )}
          {anime.trailer?.site === 'youtube' && anime.trailer.id && (
            <a
              href={`https://www.youtube.com/watch?v=${anime.trailer.id}`}
              target="_blank"
              rel="noopener noreferrer"
              // On the smallest phones three links don't fit on one line.
              className={cn(LINK, hidden && show.hook && '@max-[320px]/pick:hidden')}
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Trailer
            </a>
          )}
        </p>
      </div>

      <div
        data-answers
        className="col-span-full grid shrink-0 grid-cols-[1fr_1fr_1.5fr] gap-2 border-t border-edge bg-surface-0 p-2 @min-[560px]/pick:p-3 short:p-1.5"
      >
        {ANSWERS.map(({ answer, label, key }) => (
          <Button
            key={answer}
            data-answer={answer}
            variant={answer === 'watching' ? 'primary' : 'secondary'}
            onClick={() => onDecide(answer)}
            className="h-13 whitespace-nowrap px-1 text-sm font-semibold @max-[320px]/pick:text-label @min-[560px]/pick:text-base short:h-11 short:text-sm"
          >
            {label}
            <kbd
              aria-hidden="true"
              className="hidden rounded-xs bg-fg/10 px-1.5 py-0.5 font-sans text-xs font-medium @min-[560px]/pick:[@media(hover:hover)]:inline"
            >
              {key}
            </kbd>
          </Button>
        ))}
      </div>
    </motion.article>
  );
}

const LINK =
  'inline-flex min-h-11 items-center gap-1.5 rounded-xs underline decoration-1 underline-offset-4 hover:decoration-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const ANSWERS: { answer: Answer; label: string; key: string }[] = [
  { answer: 'skip', label: 'Skip', key: '←' },
  { answer: 'plan_to_watch', label: 'Maybe', key: 'M' },
  { answer: 'watching', label: 'I’m watching', key: '→' },
];
const KEYS: Record<string, Answer> = { ArrowLeft: 'skip', m: 'plan_to_watch', M: 'plan_to_watch', ArrowRight: 'watching' };

/** The posters peeking out behind the top card, nearest first. */
const UNDER = [
  'z-[3] translate-x-2.5 rotate-[2.6deg] brightness-75 @min-[560px]/pick:translate-x-4',
  'z-[2] translate-x-[18px] rotate-[5deg] brightness-50 @min-[560px]/pick:translate-x-7',
  'z-[1] translate-x-6 rotate-[7.4deg] brightness-[.35] @min-[560px]/pick:translate-x-10',
];

/**
 * One show at a time: Skip, Maybe or I'm watching, by button, arrow key or
 * swipe. The next card is already under the last one, so a season takes as
 * long as your thumb does.
 */
export function PickDeck({
  deck,
  now,
  stageRef,
  onDecide,
  onOpen,
  done,
}: {
  deck: PickerShow[];
  now: number;
  stageRef: RefObject<HTMLDivElement | null>;
  onDecide: (show: PickerShow, answer: Answer) => void;
  onOpen: (show: PickerShow) => void;
  /** What stands in the deck's place once every show has an answer. */
  done: ReactNode;
}) {
  const top = deck[0];
  const [leaving, setLeaving] = useState<Answer>('skip');
  /** The button to hand focus to on the next card, for keyboard and screen reader users. */
  const refocus = useRef<Answer | null>(null);

  const answer = useCallback(
    (choice: Answer) => {
      if (!top) return;
      setLeaving(choice);
      if (stageRef.current?.contains(document.activeElement)) refocus.current = choice;
      onDecide(top, choice);
    },
    [top, onDecide, stageRef],
  );

  const topId = top?.anime.id;
  useEffect(() => {
    if (refocus.current === null) return;
    const target = stageRef.current?.querySelector<HTMLElement>(
      topId === undefined ? '[data-done]' : `[data-card="${topId}"] [data-answer="${refocus.current}"]`,
    );
    refocus.current = null;
    target?.focus({ preventScroll: true });
  }, [topId, stageRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const choice = KEYS[e.key];
      if (!choice || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if ((e.target as Element | null)?.closest?.('input, select, textarea, [contenteditable]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      const stage = stageRef.current?.getBoundingClientRect();
      if (!stage || stage.bottom < 120 || stage.top > window.innerHeight - 120) return;
      e.preventDefault();
      answer(choice);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answer, stageRef]);

  return (
    <div ref={stageRef} className="relative w-full max-w-[760px] pr-6 @min-[560px]/pick:pr-11">
      {deck.slice(1, 4).map((show, i) => (
        <img
          key={show.anime.id}
          src={show.anime.coverImage.extraLarge || show.anime.coverImage.large}
          alt=""
          className={cn(
            'absolute right-6 top-0 h-full w-3/5 rounded-card object-cover transition-transform duration-300 @min-[560px]/pick:right-11 @min-[560px]/pick:w-[44%]',
            'origin-[50%_120%]',
            UNDER[i],
          )}
        />
      ))}
      <AnimatePresence mode="popLayout" initial={false} custom={leaving}>
        {top && (
          <PickCard key={top.anime.id} show={top} now={now} onDecide={answer} onOpen={() => onOpen(top)} />
        )}
      </AnimatePresence>
      {!top && (
        <div
          data-done
          tabIndex={-1}
          className="flex min-h-64 flex-col items-start justify-center gap-4 rounded-card border border-edge bg-surface-1 p-8 shadow-e3 focus:outline-none"
        >
          {done}
        </div>
      )}
    </div>
  );
}
