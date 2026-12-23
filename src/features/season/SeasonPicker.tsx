import { AnimatePresence, motion } from 'motion/react';
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ErrorState, errorDetail } from '../../components/ErrorState';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { DUR } from '../../lib/motion';
import { cn } from '../../lib/utils';
import {
  currentSeason,
  compareSeasons,
  maxSeasonYear,
  previousSeason,
  seasonAfter,
  seasonLabel,
  seasonPath,
  seasonStart,
  type SeasonSlug,
} from '../../routes/season';
import { useUserData } from '../../stores/userData';
import { PickDeck } from './PickDeck';
import { PickListDialog, PickWeek, UndoButton } from './PickList';
import { PremiereDays } from './PremiereDays';
import { usePicker, type PickerShow } from './usePicker';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Loading is shaped like the page it becomes: the week on one side, a card on the other. */
function PickerSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-6 pt-4">
      <Skeleton className="h-12 w-56" />
      <Skeleton className="h-[440px] w-full max-w-[720px] rounded-card" />
      <Skeleton className="h-24 w-full max-w-md" />
    </div>
  );
}

/** The top card's poster, blurred out of recognition, over the theme's own ground. */
function Ambient({ image }: { image: string | undefined }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-surface-0">
      <AnimatePresence initial={false}>
        {image && (
          <motion.img
            key={image}
            src={image}
            alt=""
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.32 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DUR.slow }}
            className="absolute -inset-16 h-[calc(100%+8rem)] w-[calc(100%+8rem)] max-w-none object-cover blur-3xl saturate-150"
          />
        )}
      </AnimatePresence>
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-b from-transparent to-surface-0" />
    </div>
  );
}

const ICON_LINK =
  'flex h-11 w-9 items-center justify-center rounded-field text-fg-secondary transition-colors hover:bg-fg/10 hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The season's front page while there is still something to pick: one show at a
 * time on top, every premiere by day underneath. A pick is an ordinary library
 * entry, so Today's Drops, Watching and the Library know about it at once.
 */
export function SeasonPicker({
  year,
  season,
  onOpenShow,
}: {
  year: number;
  season: SeasonSlug;
  onOpenShow: (show: { id: number }) => void;
}) {
  const picker = usePicker(year, season);
  const { query, shows, deck, picked, decide, undo } = picker;
  const target = useMemo(() => ({ year, season }), [year, season]);
  const start = useMemo(() => seasonStart(target), [target]);
  const [now] = useState(() => Date.now());
  const [listOpen, setListOpen] = useState(false);

  // The dock stands in for the deck's own buttons once the deck has scrolled away.
  const stage = useRef<HTMLDivElement>(null);
  const [deckInView, setDeckInView] = useState(true);
  const ready = !picker.loading && !query.isError && shows.length > 0;
  useEffect(() => {
    if (!ready || !stage.current) return;
    const io = new IntersectionObserver(([entry]) => setDeckInView(entry.isIntersecting));
    io.observe(stage.current);
    return () => io.disconnect();
  }, [ready]);

  const open = useCallback((show: PickerShow) => onOpenShow({ id: show.anime.id }), [onOpenShow]);
  const ranked = shows.filter((s) => s.rank !== null);
  const started = compareSeasons(target, currentSeason()) === 0;
  const yours = ranked.filter((s) => s.story !== null && s.story.left !== null);
  const undecidedYours = yours.filter((s) => s.choice === null);
  const skipped = ranked.filter((s) => s.choice === 'skip');
  const older = previousSeason(target);
  const newer = seasonAfter(target);

  const lead =
    yours.length > 0
      ? `${yours.length === 1 ? 'One of your shows is' : `${yours.length} of your shows are`} back. ${ranked.length - yours.length} others start too.`
      : `${ranked.length} anime ${started ? 'are new' : 'start'} this ${season}. Which ones are yours?`;

  const heading = (
    <div className="flex min-h-11 items-center gap-1">
      <h1 className="mr-1 whitespace-nowrap font-display text-[clamp(2.25rem,6cqw,6rem)] font-bold leading-[.95] tracking-tighter text-fg">
        <span className="capitalize">{season}</span> {year}
      </h1>
      <Link to={seasonPath(older.year, older.season)} aria-label={`Back to ${seasonLabel(older)}`} className={ICON_LINK}>
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </Link>
      {newer.year <= maxSeasonYear() && (
        <Link to={seasonPath(newer.year, newer.season)} aria-label={`On to ${seasonLabel(newer)}`} className={cn(ICON_LINK, '-ml-1')}>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );

  if (!ready) {
    return (
      <div className="@container/pick pb-12">
        {heading}
        {picker.loading && !query.isError ? (
          <PickerSkeleton />
        ) : query.isError ? (
          <ErrorState
            title={`Couldn't load ${seasonLabel(target)}.`}
            detail={errorDetail(query.error, 'The request failed.')}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <div className="mt-6 flex flex-col items-center justify-center rounded-card border border-dashed border-edge bg-surface-0 px-6 py-24 text-center">
            <CalendarClock className="mb-4 h-8 w-8 text-fg-faint" aria-hidden="true" />
            <p className="text-lg text-fg-secondary">Nothing announced for {seasonLabel(target)} yet. Check back later.</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {/* As wide as the page, so nothing is cut at the text's edge; the padding puts the text back. */}
      <div className="@container/pick -mx-4 overflow-x-clip px-4 pb-20 md:-mx-8 md:px-8 lg:-mx-12 lg:px-12">
        <section
          aria-label="Pick your shows"
          className={cn(
            'relative isolate -mx-4 -mt-6 grid gap-x-7 gap-y-3 px-4 pb-4 pt-3 md:-mx-8 md:px-8 lg:-mx-12 lg:px-12',
            "[grid-template-areas:'head'_'deck'_'week'_'more'] grid-cols-[minmax(0,1fr)]",
            '@min-[700px]/pick:grid-cols-[minmax(0,1fr)_300px] @min-[700px]/pick:gap-y-6 @min-[700px]/pick:pt-8',
            "@min-[700px]/pick:[grid-template-areas:'head_week'_'deck_deck'_'more_more']",
            '@min-[940px]/pick:grid-cols-[minmax(0,1fr)_minmax(0,1.38fr)] @min-[940px]/pick:grid-rows-[1fr_auto_1fr] @min-[940px]/pick:gap-x-10',
            "@min-[940px]/pick:[grid-template-areas:'head_deck'_'week_deck'_'more_deck'] @min-[940px]/pick:min-h-[min(100svh,740px)]",
            "short:grid-cols-[minmax(0,1fr)] short:grid-rows-none short:gap-y-1 short:pt-1 short:[grid-template-areas:'head'_'deck'_'more'] short:min-h-0",
          )}
        >
          <Ambient image={deck[0]?.anime.coverImage.large} />

          <div className="[grid-area:head] @min-[700px]/pick:self-end">
            <div className="flex items-start justify-between gap-2">
              {heading}
              <UndoButton undo={undo} className="@min-[700px]/pick:hidden short:inline-flex" />
            </div>
            <p className="mt-1 max-w-[34ch] text-balance leading-snug text-fg-secondary [@media(max-height:700px)]:hidden @min-[700px]/pick:mt-3 @min-[700px]/pick:text-lg">
              {lead}
            </p>
          </div>

          <div className="[grid-area:deck] @min-[940px]/pick:self-center">
            <PickDeck
              deck={deck}
              now={now}
              stageRef={stage}
              onDecide={(show, answer) => decide([show], answer)}
              onOpen={open}
              done={
                <>
                  <h2 className="font-display text-3xl font-bold tracking-tight text-fg">That’s the whole season.</h2>
                  <p className="text-fg-secondary">{plural(picked.length, 'show')} on your list.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" onClick={() => setListOpen(true)}>
                      See my list
                    </Button>
                    {skipped.length > 0 && (
                      <Button onClick={() => decide(skipped, 'none')}>Go through the {skipped.length} you skipped</Button>
                    )}
                  </div>
                </>
              }
            />
          </div>

          <div className="max-w-[520px] [grid-area:week] @min-[700px]/pick:self-end short:hidden">
            <div className="flex min-h-9 items-center justify-between gap-3 @min-[700px]/pick:min-h-11">
              <h2 className="text-sm font-semibold text-fg">
                {picked.length > 0 ? `Your week: ${plural(picked.length, 'show')}` : 'Your week, once you pick a show'}
              </h2>
              <UndoButton undo={undo} className="hidden @min-[700px]/pick:inline-flex" />
            </div>
            <PickWeek picked={picked} onOpen={() => setListOpen(true)} />
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 [grid-area:more] @min-[940px]/pick:content-start">
            {undecidedYours.length > 1 && (
              <Button onClick={() => decide(undecidedYours, 'watching')}>
                Add all {undecidedYours.length} returning shows
              </Button>
            )}
            <a
              href="#premieres"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('premieres')?.scrollIntoView();
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-field text-sm font-semibold text-fg underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              See every premiere by day
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </a>
            <p className="text-sm text-fg-secondary">Free. No account, no trial, no limit.</p>
          </div>
        </section>

        <section id="premieres" aria-labelledby="premieres-title" className="scroll-mt-20 pt-8 md:scroll-mt-0">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
            <div>
              <h2 id="premieres-title" className="font-display text-2xl font-bold tracking-tight text-fg">
                Every premiere, day by day
              </h2>
              <p className="mt-0.5 text-sm text-fg-muted">
                Bigger cards are the most awaited. Times are in your time zone.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-5">
              {picker.matureCount > 0 && (
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-fg-secondary">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={picker.showMature}
                    onChange={(e) => useUserData.getState().setUiPrefs({ matureServices: e.target.checked })}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className="relative h-6 w-10 rounded-full border border-edge-strong bg-surface-3 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-[18px] after:w-[18px] after:rounded-full after:bg-fg-muted after:transition-transform peer-checked:border-accent-600 peer-checked:bg-accent-600 peer-checked:after:translate-x-4 peer-checked:after:bg-fg-inverse peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
                  />
                  Mature services
                </label>
              )}
              <Link
                to="?view=grid"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-fg-secondary underline-offset-4 hover:text-fg hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                Plain grid
              </Link>
            </div>
          </div>
          <PremiereDays
            shows={shows}
            start={start}
            now={now}
            onToggle={(show) => decide([show], show.choice === null || show.choice === 'skip' ? 'watching' : 'none')}
            onOpen={open}
          />
          <p className="border-t border-edge pt-4 text-sm text-fg-muted">
            Dates, posters and popularity from{' '}
            <a href="https://anilist.co" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-fg">
              AniList
            </a>
            . Dates can still move.
          </p>
        </section>
      </div>

      <p role="status" className="sr-only">
        {picker.announcement}
      </p>

      {/* Outside the container above: a container is what fixed positioning would measure from. */}
      {!deckInView && (
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 flex min-h-16 items-center gap-3 border-t border-edge bg-surface-1/95 px-4 py-2 backdrop-blur-md md:bottom-0 md:left-64 md:px-8 lg:px-12">
          {picked.length > 0 ? (
            <div aria-hidden="true" className="flex min-w-0 flex-1 gap-1 overflow-hidden">
              {picked.slice(-12).map((show) => (
                <img key={show.anime.id} src={show.anime.coverImage.large} alt="" className="h-12 w-[34px] shrink-0 rounded-xs object-cover" />
              ))}
            </div>
          ) : (
            <p className="min-w-0 flex-1 text-sm text-fg-secondary">Your list is free. No account needed.</p>
          )}
          <UndoButton undo={undo} />
          <Button
            variant="primary"
            className="shrink-0"
            onClick={() => (picked.length > 0 ? setListOpen(true) : window.scrollTo({ top: 0 }))}
          >
            {picked.length > 0 ? `Your list (${picked.length})` : 'Build my list'}
          </Button>
        </div>
      )}

      <PickListDialog
        open={listOpen}
        onOpenChange={setListOpen}
        title={`Your ${season}`}
        picked={picked}
        now={now}
        undo={undo}
        onDecide={(show, choice) => decide([show], choice)}
        onOpenShow={(show) => {
          setListOpen(false);
          open(show);
        }}
      />
    </>
  );
}
