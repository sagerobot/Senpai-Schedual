import * as Dialog from '@radix-ui/react-dialog';
import { Undo2, X } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '../../components/ui/Button';
import { DialogShell } from '../../components/ui/DialogShell';
import { catchUpPace, premiereOf, premiereText } from '../../lib/premieres';
import type { SeasonChoice } from '../../stores/userData';
import { cn } from '../../lib/utils';
import type { PickerShow, Undo } from './usePicker';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The week a show will air on: only an exact time says which day, in the user's own time zone. */
function byWeekday(shows: readonly PickerShow[]): { days: PickerShow[][]; undated: PickerShow[] } {
  const days: PickerShow[][] = DAYS.map(() => []);
  const undated: PickerShow[] = [];
  for (const show of shows) {
    const next = show.anime.nextAiringEpisode;
    const premiere = premiereOf(show.anime);
    const at = next ? next.airingAt * 1000 : premiere.kind === 'day' ? premiere.at : null;
    if (at === null) undated.push(show);
    else days[(new Date(at).getDay() + 6) % 7].push(show);
  }
  const time = (s: PickerShow) => {
    const at = new Date((s.anime.nextAiringEpisode?.airingAt ?? 0) * 1000);
    return at.getHours() * 60 + at.getMinutes();
  };
  for (const day of days) day.sort((a, b) => time(a) - time(b));
  return { days, undated };
}

/** Always in the same place, never over anything: beside the week, and in the dock further down. */
export function UndoButton({ undo, className }: { undo: Undo | null; className?: string }) {
  if (!undo) return null;
  return (
    <Button
      variant="secondary"
      onClick={undo.run}
      aria-label={`Undo ${undo.label}`}
      className={cn('shrink-0 px-3.5 font-semibold', className)}
    >
      <Undo2 className="h-4 w-4" aria-hidden="true" />
      Undo
    </Button>
  );
}

/** Seven days filling up with posters as you pick. */
export function PickWeek({ picked, onOpen }: { picked: PickerShow[]; onOpen: () => void }) {
  const { days, undated } = useMemo(() => byWeekday(picked), [picked]);
  return (
    <>
      <div className="grid grid-cols-7 gap-1.5">
        {days.map((shows, i) => (
          <button
            key={DAYS[i]}
            type="button"
            onClick={onOpen}
            aria-label={`${LONG_DAYS[i]}, ${plural(shows.length, 'show')}. Open your list`}
            className="group min-w-0 rounded-field text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className={cn('mb-1.5 block text-label', shows.length > 0 ? 'font-semibold text-fg' : 'text-fg-secondary')}>
              {DAYS[i]}
            </span>
            <span className="relative block aspect-[2/3] rounded-field bg-fg/10 transition-colors group-hover:bg-fg/15">
              {shows.slice(0, 3).map((show, layer) => (
                <img
                  key={show.anime.id}
                  src={show.anime.coverImage.large}
                  alt=""
                  className={cn(
                    'absolute inset-0 h-full w-full animate-in rounded-field object-cover shadow-e1 duration-300 fade-in-0 zoom-in-150 motion-reduce:animate-none',
                    ['z-[3]', 'z-[2] -translate-y-1 translate-x-1', 'z-[1] -translate-y-2 translate-x-2'][layer],
                    show.choice === 'plan_to_watch' && 'brightness-75 grayscale-[.8]',
                  )}
                />
              ))}
              {shows.length > 1 && (
                <span className="absolute bottom-1 right-1 z-[4] min-w-5 rounded-xs bg-scrim/90 px-1 text-center text-xs font-bold leading-5 text-fg-inverse">
                  {shows.length}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
      {undated.length > 0 && (
        <p className="mt-2 text-label text-fg-secondary">{plural(undated.length, 'show')} without a date yet</p>
      )}
    </>
  );
}

function PickRow({
  show,
  now,
  onDecide,
  onOpen,
}: {
  show: PickerShow;
  now: number;
  onDecide: (choice: SeasonChoice) => void;
  onOpen: () => void;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1.5 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <button
        type="button"
        onClick={onOpen}
        className="col-span-2 flex min-h-14 min-w-0 items-center gap-3 rounded-field text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-1"
      >
        <img src={show.anime.coverImage.large} alt="" className="h-14 w-10 shrink-0 rounded-xs object-cover" />
        <span className="min-w-0">
          <span className="line-clamp-2 text-sm font-semibold leading-snug text-fg">{show.title}</span>
          <span className="block text-label text-warning-400">{premiereText(show.anime, now)}</span>
        </span>
      </button>
      <div role="group" aria-label={`Your answer for ${show.title}`} className="flex rounded-control bg-surface-3 p-0.5">
        {(['watching', 'plan_to_watch'] as const).map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={show.choice === choice}
            onClick={() => onDecide(choice)}
            className={cn(
              'min-h-11 rounded-field px-3 text-label font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              show.choice === choice ? 'bg-accent-600 text-fg-inverse' : 'text-fg-secondary hover:text-fg',
            )}
          >
            {choice === 'watching' ? 'Watching' : 'Maybe'}
          </button>
        ))}
      </div>
      <Button variant="ghost" aria-label={`Remove ${show.title}`} onClick={() => onDecide('none')} className="w-11 px-0">
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </li>
  );
}

/** Everything picked, by weekday, with what to catch up on first. */
export function PickListDialog({
  open,
  onOpenChange,
  title,
  picked,
  now,
  undo,
  onDecide,
  onOpenShow,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  picked: PickerShow[];
  now: number;
  undo: Undo | null;
  onDecide: (show: PickerShow, choice: SeasonChoice) => void;
  onOpenShow: (show: PickerShow) => void;
}) {
  const { days, undated } = useMemo(() => byWeekday(picked), [picked]);
  const watching = picked.filter((s) => s.choice === 'watching');
  const maybe = picked.length - watching.length;
  const minutes = watching.reduce((sum, s) => sum + (s.anime.duration ?? 24), 0);
  const behind = picked.filter((s) => s.story?.left);
  const groups = [...days.map((shows, i) => ({ label: LONG_DAYS[i], shows })), { label: 'No date yet', shows: undated }];

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <DialogShell
        maxWidth="max-w-xl"
        contentProps={{
          // The first control is Undo, and Enter right after opening must not take a pick back.
          onOpenAutoFocus: (e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          },
        }}
      >
        <div className="flex min-h-16 items-start justify-between gap-3 p-5 pb-3 pr-14">
          <div>
            <Dialog.Title className="font-display text-xl font-bold tracking-tight text-fg">{title}</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-fg-muted">
              {picked.length === 0
                ? 'Nothing here yet. Every show you add lands on the day it airs.'
                : [
                    watching.length > 0 &&
                      `${plural(watching.length, 'show')}, about ${minutes < 90 ? `${minutes} minutes` : `${Math.round(minutes / 6) / 10} hours`} a week`,
                    maybe > 0 && `${maybe} maybe`,
                  ]
                    .filter(Boolean)
                    .join('. ')}
            </Dialog.Description>
          </div>
          <UndoButton undo={undo} />
        </div>
        <div className="custom-scrollbar min-h-0 overflow-y-auto px-5 pb-5">
          {behind.length > 0 && (
            <section className="mb-4 rounded-inner bg-surface-2 p-4">
              <h3 className="font-semibold text-fg">Watch these first</h3>
              <ul className="mt-2 space-y-2">
                {behind.map((show) => {
                  const pace = catchUpPace(show.story!.left!, premiereOf(show.anime), now);
                  return (
                    <li key={show.anime.id} className="text-sm leading-relaxed text-fg-secondary">
                      <span className="font-medium text-fg">{show.title}</span>: {plural(show.story!.left!, 'episode')} left from
                      earlier seasons.{pace && ` ${pace}`}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {groups.map(
            ({ label, shows }) =>
              shows.length > 0 && (
                <section key={label} className="border-t border-edge py-3 first:border-t-0">
                  <h3 className="text-label font-semibold text-fg-muted">{label}</h3>
                  <ul>
                    {shows.map((show) => (
                      <PickRow
                        key={show.anime.id}
                        show={show}
                        now={now}
                        onDecide={(choice) => onDecide(show, choice)}
                        onOpen={() => onOpenShow(show)}
                      />
                    ))}
                  </ul>
                </section>
              ),
          )}
          {maybe > 0 && (
            <p className="border-t border-edge pt-4 text-label leading-relaxed text-fg-muted">
              A maybe shows up on your schedule for its first episode only. Rate that episode and you’re asked whether to keep it.
            </p>
          )}
        </div>
      </DialogShell>
    </Dialog.Root>
  );
}
