import { Check, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import {
  groupPremieres,
  layoutDay,
  matureSite,
  premiereClock,
  premiereText,
  serviceText,
  servicesOf,
  siteLabel,
  type PremiereGroup,
} from '../../lib/premieres';
import { cn } from '../../lib/utils';
import { STREAMING_SITES } from '../../lib/watchLinks';
import type { PickerShow } from './usePicker';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface CardProps {
  show: PickerShow;
  /** Date or time, whichever the heading above doesn't say. */
  when: string;
  onToggle: () => void;
  onOpen: () => void;
}

/** What the plus says next to a show: nothing yet, added, or a maybe. */
function AddButton({ show, onToggle, wide, className }: { show: PickerShow; onToggle: () => void; wide?: boolean; className?: string }) {
  const added = show.choice === 'watching' || show.choice === 'plan_to_watch';
  const label = show.choice === 'plan_to_watch' ? 'Maybe' : added ? 'Added' : 'Add';
  return (
    <button
      type="button"
      aria-pressed={added}
      aria-label={`${label}: ${show.title}`}
      onClick={onToggle}
      className={cn(
        'flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        added ? 'bg-accent-600 text-fg-inverse hover:bg-accent-700' : 'bg-surface-3 text-fg hover:bg-edge-strong',
        (wide || show.choice === 'plan_to_watch') && 'px-4',
        className,
      )}
    >
      {added ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-5 w-5" aria-hidden="true" />}
      {(wide || show.choice === 'plan_to_watch') && label}
    </button>
  );
}

const OPEN = 'text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Continues something, or starts fresh; and for a fan, where they stand. */
function storyNote({ story }: PickerShow): string {
  if (!story) return 'New';
  if (story.left === 0) return 'Returning, you’re caught up';
  return story.left ? `Returning, ${plural(story.left, 'episode')} left` : 'Returning';
}

function FeatureCard({ show, when, onToggle, onOpen }: CardProps) {
  const genres = show.anime.genres.slice(0, 3).join(', ');
  const line = show.spoils ? `Continues ${show.story?.title}. ${genres}` : (show.hook ?? genres);
  return (
    <article className="relative col-span-3 overflow-hidden rounded-card border border-edge bg-surface-1">
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          OPEN,
          'group grid h-full w-full grid-cols-[112px_minmax(0,1fr)] rounded-card focus-visible:ring-inset @min-[560px]/pick:grid-cols-[160px_minmax(0,1fr)]',
        )}
      >
        <span className="relative min-h-52 @min-[560px]/pick:min-h-60">
          <img
            src={show.anime.coverImage.extraLarge || show.anime.coverImage.large}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        </span>
        <span className="block p-4 pb-[72px]">
          <span className="block text-label font-semibold text-warning-400">{when}</span>
          <span className="mt-0.5 block font-display text-lg font-bold leading-tight tracking-tight text-fg [overflow-wrap:anywhere] group-hover:underline group-hover:underline-offset-4">
            {show.title}
          </span>
          <span className="mt-2 line-clamp-3 text-sm leading-snug text-fg-secondary">{line}</span>
          <span className="mt-2 block text-label text-fg-muted">
            {serviceText(show.anime)} · {storyNote(show)}
          </span>
        </span>
      </button>
      <AddButton
        show={show}
        onToggle={onToggle}
        wide
        className="absolute bottom-3.5 left-32 @min-[560px]/pick:left-44"
      />
    </article>
  );
}

function PosterCard({ show, when, onToggle, onOpen }: CardProps) {
  return (
    <article className="relative min-w-0">
      <button type="button" onClick={onOpen} className={cn(OPEN, 'group block w-full rounded-inner')}>
        <img
          src={show.anime.coverImage.extraLarge || show.anime.coverImage.large}
          alt=""
          loading="lazy"
          className="aspect-[2/3] w-full rounded-inner bg-surface-2 object-cover"
        />
        <span className="mt-2 block text-label font-semibold text-warning-400">{when}</span>
        <span className="line-clamp-3 text-label font-semibold leading-snug text-fg [overflow-wrap:anywhere] group-hover:underline group-hover:underline-offset-4 @min-[560px]/pick:text-sm">
          {show.title}
        </span>
      </button>
      <AddButton show={show} onToggle={onToggle} className="absolute right-1.5 top-1.5 shadow-e2" />
    </article>
  );
}

function RowCard({ show, when, onToggle, onOpen }: CardProps) {
  return (
    <article className="grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <button type="button" onClick={onOpen} className={cn(OPEN, 'group flex min-w-0 items-center gap-3 rounded-field')}>
        <img
          src={show.anime.coverImage.large}
          alt=""
          loading="lazy"
          className="h-[54px] w-[38px] shrink-0 rounded-xs bg-surface-2 object-cover"
        />
        <span className="min-w-0">
          <span className="line-clamp-2 text-sm font-semibold leading-snug text-fg group-hover:underline group-hover:underline-offset-4">
            {show.title}
          </span>
          <span className="block truncate text-label text-fg-muted">
            <span className="font-semibold text-warning-400">{when}</span>
            {(servicesOf(show.anime).length > 0 || matureSite(show.anime)) && ` · ${serviceText(show.anime)}`}
          </span>
        </span>
      </button>
      <AddButton show={show} onToggle={onToggle} className={show.choice ? undefined : 'bg-transparent'} />
    </article>
  );
}

/** Columns that fit: three posters on a phone, more as the room grows. */
const columnsFor = (width: number) => (width < 560 ? 3 : Math.max(4, Math.floor((width - 116) / 150)));

const chip =
  'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const jumpId = (key: string) => `day-${key}`;

/** Every premiere under its day. A bigger card means more people are waiting for it. */
export function PremiereDays({
  shows,
  start,
  now,
  onToggle,
  onOpen,
}: {
  shows: PickerShow[];
  start: Date;
  now: number;
  onToggle: (show: PickerShow) => void;
  onOpen: (show: PickerShow) => void;
}) {
  const [params, setParams] = useSearchParams();
  const kind = params.get('kind');
  const site = params.get('site');
  const setFilter = (values: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(values)) value ? next.set(key, value) : next.delete(key);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  const byId = useMemo(() => new Map(shows.map((s) => [s.anime.id, s])), [shows]);
  const rankOf = useMemo(() => new Map(shows.flatMap((s) => (s.rank === null ? [] : [[s.anime.id, s.rank]]))), [shows]);
  const returning = shows.filter((s) => s.story).length;
  const sites = useMemo(
    () =>
      STREAMING_SITES.map((name) => ({ name, count: shows.filter((s) => servicesOf(s.anime).includes(name)).length }))
        .filter((s) => s.count > 0)
        .sort((a, b) => b.count - a.count),
    [shows],
  );
  const groups = useMemo(
    () =>
      groupPremieres(
        shows
          .filter((s) => (!site || servicesOf(s.anime).includes(site)) && (!kind || (kind === 'returning') === (s.story !== null)))
          .map((s) => s.anime),
        start,
      ),
    [shows, site, kind, start],
  );

  const root = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(3);
  useEffect(() => {
    if (!root.current) return;
    const ro = new ResizeObserver(([entry]) => setCols(columnsFor(entry.contentRect.width)));
    ro.observe(root.current);
    return () => ro.disconnect();
  }, []);

  // Light up the day being read, and keep it in view in the strip.
  const nav = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const keys = groups.map((g) => g.key).join();
  useEffect(() => {
    const spy = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setCurrent((e.target as HTMLElement).dataset.day ?? null)),
      { rootMargin: '-190px 0px -60% 0px' },
    );
    root.current?.querySelectorAll('[data-day]').forEach((el) => spy.observe(el));
    return () => spy.disconnect();
  }, [keys, cols]);
  useEffect(() => {
    const strip = nav.current;
    const active = strip?.querySelector<HTMLElement>('[aria-current]');
    if (strip && active) strip.scrollTo({ left: active.offsetLeft - strip.clientWidth / 2 + active.offsetWidth / 2 });
  }, [current]);

  const filterChip = (label: string, count: number, pressed: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(chip, pressed ? 'border-fg bg-fg text-surface-0' : 'border-edge-strong text-fg-secondary hover:bg-surface-2 hover:text-fg')}
    >
      {label} <span className={cn('font-normal tabular-nums', !pressed && 'text-fg-muted')}>{count}</span>
    </button>
  );

  return (
    <div ref={root}>
      <div
        role="group"
        aria-label="Filter the premieres"
        className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-8 md:px-8 lg:-mx-12 lg:px-12"
      >
        {filterChip('New stories', shows.length - returning, kind === 'new', () => setFilter({ kind: kind === 'new' ? null : 'new' }))}
        {filterChip('Returning', returning, kind === 'returning', () =>
          setFilter({ kind: kind === 'returning' ? null : 'returning' }),
        )}
        <span aria-hidden="true" className="mx-1 my-2 w-px shrink-0 bg-edge-strong" />
        {sites.map(({ name, count }) =>
          filterChip(siteLabel(name), count, site === name, () => setFilter({ site: site === name ? null : name })),
        )}
      </div>

      {groups.length === 0 ? (
        <div className="py-12">
          <p className="text-fg-secondary">No show matches both filters.</p>
          <Button className="mt-3" onClick={() => setFilter({ kind: null, site: null })}>
            Clear filters
          </Button>
        </div>
      ) : (
        <nav
          ref={nav}
          aria-label="Jump to a date"
          className="scrollbar-hide sticky top-[77px] z-20 -mx-4 mt-2 flex gap-1.5 overflow-x-auto bg-surface-0 px-4 py-2.5 md:top-0 md:-mx-8 md:px-8 lg:-mx-12 lg:px-12"
        >
          {groups.map((group) => (
            <button
              key={group.key}
              type="button"
              aria-label={`${group.label}, ${plural(group.shows.length, 'show')}`}
              aria-current={current === group.key ? 'true' : undefined}
              onClick={() => document.getElementById(jumpId(group.key))?.scrollIntoView()}
              className={cn(
                'min-w-[58px] shrink-0 rounded-inner border px-2 py-1.5 text-center leading-tight transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                current === group.key
                  ? 'border-fg bg-fg text-surface-0'
                  : 'border-edge-strong bg-surface-1 text-fg-secondary hover:bg-surface-3',
              )}
            >
              <span className="block whitespace-nowrap text-xs">{group.short[0]}</span>
              <span
                className={cn(
                  'block whitespace-nowrap font-display font-bold',
                  group.date === null ? 'text-sm leading-6' : 'text-xl leading-6',
                  current !== group.key && 'text-fg',
                )}
              >
                {group.short[1]}
              </span>
              <span className="block whitespace-nowrap text-xs tabular-nums short:hidden">{plural(group.shows.length, 'show')}</span>
            </button>
          ))}
        </nav>
      )}

      {groups.map((group) => (
        <DaySection key={group.key} group={group} cols={cols} rankOf={rankOf} now={now} byId={byId} onToggle={onToggle} onOpen={onOpen} />
      ))}
    </div>
  );
}

function DaySection({
  group,
  cols,
  rankOf,
  now,
  byId,
  onToggle,
  onOpen,
}: {
  group: PremiereGroup;
  cols: number;
  rankOf: ReadonlyMap<number, number>;
  now: number;
  byId: ReadonlyMap<number, PickerShow>;
  onToggle: (show: PickerShow) => void;
  onOpen: (show: PickerShow) => void;
}) {
  const { features, posters, rows } = useMemo(() => layoutDay(group.shows, rankOf, cols), [group.shows, rankOf, cols]);
  const day = group.date === null ? null : new Date(group.date);

  const card = (Card: (props: CardProps) => React.ReactNode) => (anime: PickerShow['anime']) => {
    const show = byId.get(anime.id);
    if (!show) return null;
    const when = day ? premiereClock(anime) : premiereText(anime, now, true);
    return <Card key={anime.id} show={show} when={when} onToggle={() => onToggle(show)} onOpen={() => onOpen(show)} />;
  };

  return (
    <section
      id={jumpId(group.key)}
      data-day={group.key}
      aria-label={group.label}
      className="scroll-mt-[176px] border-t border-edge py-6 first-of-type:border-t-0 md:scroll-mt-[100px] @min-[560px]/pick:grid @min-[560px]/pick:grid-cols-[104px_minmax(0,1fr)] @min-[560px]/pick:gap-x-3"
    >
      <header className="mb-4 flex items-baseline gap-3 @min-[560px]/pick:sticky @min-[560px]/pick:top-[108px] @min-[560px]/pick:block @min-[560px]/pick:self-start">
        {day ? (
          <h3 className="font-display font-bold tracking-tight text-fg">
            <span className="text-xl @min-[560px]/pick:hidden">{group.label}</span>
            <span className="hidden @min-[560px]/pick:block">
              <span className="block font-sans text-sm font-semibold tracking-normal text-fg-secondary">
                {day.toLocaleDateString('en-US', { weekday: 'long' })}
              </span>
              <span className="block text-6xl leading-none tracking-tighter">{day.getDate()}</span>
              <span className="mt-1 block font-sans text-sm font-normal tracking-normal text-fg-muted">
                {day.toLocaleDateString('en-US', { month: 'long' })}
              </span>
            </span>
          </h3>
        ) : (
          <h3 className="font-display text-xl font-bold leading-tight tracking-tight text-fg">{group.label}</h3>
        )}
        <p className="text-sm text-fg-muted @min-[560px]/pick:mt-1">{plural(group.shows.length, 'show')}</p>
      </header>
      <div className="grid gap-5">
        {features.length + posters.length > 0 && (
          <div
            className="grid grid-flow-dense gap-x-2.5 gap-y-5 @min-[560px]/pick:gap-x-4"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {features.map(card(FeatureCard))}
            {posters.map(card(PosterCard))}
          </div>
        )}
        {rows.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-x-6 gap-y-1">{rows.map(card(RowCard))}</div>
        )}
      </div>
    </section>
  );
}
