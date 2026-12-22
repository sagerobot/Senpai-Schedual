import { ArrowLeft, CalendarRange, Flame, Loader2, Share2, Snowflake, Star, TrendingDown, TrendingUp, UserRound, Zap, type LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useEpisodeOffsets } from '../../hooks/useEpisodeOffset';
import { displayTitle } from '../../lib/displayTitle';
import { displayEpisode, resolveEpisodeOffset } from '../../lib/episodeNumber';
import { DUR, EASE_STANDARD } from '../../lib/motion';
import { recapKey, type Recap, type RecapGroup, type RecapSeason, type RecapShow } from '../../lib/recap';
import { cn } from '../../lib/utils';
import { daysUntilNextSeason, recapPath, seasonLabel } from '../../routes/season';
import { ShareRecapDialog } from './ShareRecapDialog';
import { formatHours } from './recapCard';

const RANKED = 5;
const GENRES = 5;

const CARD = 'rounded-card border border-edge bg-surface-1 shadow-e1';
const CARD_FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';

type SelectShow = (show: { id: number }) => void;

interface RecapViewProps {
  season: RecapSeason;
  /** Null when nothing was watched that season. */
  recap: Recap | null;
  /** Shows in each half of the season; the tabs need both. */
  counts: Record<RecapGroup, number>;
  onGroupChange: (group: RecapGroup) => void;
  /** The same half of the season right before, when it holds anything. */
  previous: Recap | null;
  /** Every season with something to recap, newest first. */
  available: RecapSeason[];
  /** Shows whose records are still loading; the totals grow as they land. */
  pendingCount: number;
  /** Some shows failed to load and are missing from the totals. */
  incomplete: boolean;
  /** The library holds episodes with no watch date, which recaps leave out. */
  hasUndated: boolean;
  isCurrent: boolean;
  onSeasonChange: (season: RecapSeason) => void;
  onAnimeSelect: SelectShow;
}

export function RecapView({
  season,
  recap,
  counts,
  onGroupChange,
  previous,
  available,
  pendingCount,
  incomplete,
  hasUndated,
  isCurrent,
  onSeasonChange,
  onAnimeSelect,
}: RecapViewProps) {
  const [sharing, setSharing] = useState(false);
  const label = seasonLabel(season);
  const key = recapKey(season);
  const daysLeft = daysUntilNextSeason();

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 sm:space-y-8">
      <div>
        <Link
          to="/watching"
          className="-ml-1 inline-flex h-11 items-center gap-2 rounded-field px-1 text-sm font-medium text-fg-muted transition-colors hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Watching
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-fg">{label} recap</h1>
            <p className="mt-1 text-fg-muted">
              {isCurrent
                ? `Your season so far, with ${daysLeft} day${daysLeft === 1 ? '' : 's'} to go`
                : 'How your season went'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {available.length > 0 && (
              <Select
                aria-label="Season"
                className="min-w-0 flex-1 sm:flex-none"
                value={key}
                onChange={(e) => {
                  const next = available.find((s) => recapKey(s) === e.target.value);
                  if (next) onSeasonChange(next);
                }}
              >
                {!available.some((s) => recapKey(s) === key) && <option value={key}>{label}</option>}
                {available.map((s) => (
                  <option key={recapKey(s)} value={recapKey(s)}>
                    {seasonLabel(s)}
                  </option>
                ))}
              </Select>
            )}
            {recap && (
              // Held back while totals are still growing: a shared picture can't be corrected.
              <Button variant="primary" onClick={() => setSharing(true)} disabled={pendingCount > 0}>
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Share
              </Button>
            )}
          </div>
        </div>
      </div>

      {recap && counts.older > 0 && (
        <div>
          {counts.aired > 0 && (
            <div role="group" aria-label="Which shows" className="flex rounded-inner border border-edge bg-surface-1 p-1 sm:inline-flex">
              {(['aired', 'older'] as const).map((group) => (
                <button
                  key={group}
                  type="button"
                  aria-pressed={recap.group === group}
                  onClick={() => onGroupChange(group)}
                  className={cn(
                    'h-11 flex-1 whitespace-nowrap rounded-field px-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4',
                    recap.group === group ? 'bg-surface-3 text-fg shadow-e1' : 'text-fg-muted hover:text-fg-secondary',
                  )}
                >
                  {group === 'aired' ? 'Aired this season' : 'Older shows'}{' '}
                  <span className="tabular-nums text-fg-muted">{counts[group]}</span>
                </button>
              ))}
            </div>
          )}
          {recap.group === 'older' && (
            <p className="mt-3 text-sm text-fg-muted">
              Shows and episodes from before {label} that you marked as watched during it.
            </p>
          )}
        </div>
      )}

      {pendingCount > 0 && recap && (
        <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Adding {pendingCount} more show{pendingCount === 1 ? '' : 's'}…
        </p>
      )}
      {incomplete && pendingCount === 0 && (
        <p role="status" className="rounded-inner border border-warning-500/40 bg-warning-500/10 px-4 py-3 text-sm text-warning-300">
          Some shows didn't load, so these totals may be low. Refresh to try again.
        </p>
      )}

      {recap ? (
        <RecapBody key={`${key}-${recap.group}`} recap={recap} previous={previous} onAnimeSelect={onAnimeSelect} />
      ) : pendingCount > 0 ? (
        <RecapSkeleton />
      ) : (
        <div className="flex flex-col items-center rounded-card border border-dashed border-edge px-6 py-24 text-center">
          <CalendarRange className="mb-4 h-10 w-10 text-fg-faint" aria-hidden="true" />
          <h2 className="text-xl font-bold text-fg">Nothing to recap for {label}</h2>
          <p className="mt-2 max-w-md text-fg-muted">
            Tap a score when you finish an episode and it shows up here.
          </p>
          <Link
            to={available.length > 0 ? recapPath(available[0]) : '/schedule'}
            className="mt-6 inline-flex h-11 items-center rounded-control bg-accent-600 px-4 text-sm font-semibold text-fg-inverse transition-colors hover:bg-accent-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {available.length > 0 ? `See ${seasonLabel(available[0])}` : 'Go to the schedule'}
          </Link>
        </div>
      )}

      {hasUndated && pendingCount === 0 && (
        <p className="text-sm text-fg-muted">
          Shows with no watch dates, like an imported list, are left out.{' '}
          <Link
            to="/library?view=watched&sort=aired"
            className="inline-flex min-h-11 items-center font-medium text-accent-300 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Choose which you watched as they aired
          </Link>
        </p>
      )}

      {sharing && recap && <ShareRecapDialog recap={recap} onClose={() => setSharing(false)} />}
    </div>
  );
}

function RecapBody({ recap, previous, onAnimeSelect }: { recap: Recap; previous: Recap | null; onAnimeSelect: SelectShow }) {
  const headline = recap.ranking[0] ?? recap.shows[0];
  return (
    <>
      <Reveal>
        <Headline
          show={headline}
          label={recap.ranking.length === 0 ? 'Your most watched' : recap.group === 'aired' ? 'Your show of the season' : 'Your favorite older show'}
          onAnimeSelect={onAnimeSelect}
        />
      </Reveal>
      <Reveal>
        <Stats recap={recap} previous={previous} />
      </Reveal>
      <Reveal>
        <Highlights recap={recap} onAnimeSelect={onAnimeSelect} />
      </Reveal>
      {recap.ranking.length > 1 && (
        <Reveal>
          <Ranking shows={recap.ranking.slice(0, RANKED)} onAnimeSelect={onAnimeSelect} />
        </Reveal>
      )}
      {(recap.weeks.length > 1 || recap.genres.length > 0) && (
        <Reveal className="grid gap-4 lg:grid-cols-2 lg:gap-6">
          {recap.weeks.length > 1 && <Weeks weeks={recap.weeks} />}
          {recap.genres.length > 0 && <Genres genres={recap.genres.slice(0, GENRES)} />}
        </Reveal>
      )}
      <Reveal>
        <Lineup shows={recap.shows} onAnimeSelect={onAnimeSelect} />
      </Reveal>
      {recap.estimated > 0 && (
        <p className="text-sm text-fg-muted">
          {recap.estimated} of these episodes {recap.estimated === 1 ? 'is' : 'are'} placed by air date, from shows
          you watched as they aired.
        </p>
      )}
    </>
  );
}

function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: DUR.slow, ease: EASE_STANDARD }}
    >
      {children}
    </motion.div>
  );
}

function Headline({ show, label, onAnimeSelect }: { show: RecapShow; label: string; onAnimeSelect: SelectShow }) {
  const { anime } = show;
  const cover = anime.coverImage.extraLarge ?? anime.coverImage.large;
  return (
    <button
      type="button"
      onClick={() => onAnimeSelect(anime)}
      className={cn('group relative block w-full overflow-hidden rounded-card bg-scrim text-left shadow-e3', CARD_FOCUS)}
    >
      <img
        src={anime.bannerImage ?? cover}
        alt=""
        className="absolute inset-0 h-full w-full object-cover opacity-60 transition-opacity group-hover:opacity-70"
      />
      <span className="absolute inset-0 bg-gradient-to-t from-scrim via-scrim/70 to-scrim/20 sm:bg-gradient-to-r" aria-hidden="true" />
      <span className="relative flex items-end gap-4 p-5 pt-24 sm:gap-8 sm:p-8">
        <img src={cover} alt="" className="aspect-[2/3] w-28 shrink-0 rounded-inner object-cover shadow-e3 sm:w-44" />
        <span className="min-w-0 pb-1 text-fg-inverse">
          <span className="block text-sm font-semibold">{label}</span>
          <span className="mt-1 block font-display text-2xl font-bold leading-tight sm:text-4xl">{displayTitle(anime)}</span>
          <span className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {show.score !== null && (
              <span className="inline-flex items-center gap-1.5 text-lg font-bold tabular-nums">
                <Star className="h-5 w-5 fill-current" aria-hidden="true" />
                {show.score.toFixed(1)}
              </span>
            )}
            <span>
              {show.episodes} episode{show.episodes === 1 ? '' : 's'}
              {show.finished && ', finished'}
            </span>
          </span>
        </span>
      </span>
    </button>
  );
}

function Stats({ recap, previous }: { recap: Recap; previous: Recap | null }) {
  const change = previous ? recap.episodes - previous.episodes : 0;
  const stats = [
    {
      label: recap.episodes === 1 ? 'episode' : 'episodes',
      value: recap.episodes.toLocaleString(),
      detail: previous && change !== 0 ? `${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than ${seasonLabel(previous)}` : null,
    },
    {
      label: 'hours watched',
      value: formatHours(recap.minutes),
      detail: recap.minutes >= 24 * 60 ? `${(recap.minutes / (24 * 60)).toFixed(1)} days, nonstop` : null,
    },
    {
      label: recap.shows.length === 1 ? 'show' : 'shows',
      value: String(recap.shows.length),
      detail: recap.finished > 0 ? `${recap.finished} finished` : null,
    },
    {
      label: 'average score',
      value: recap.averageScore === null ? '–' : recap.averageScore.toFixed(1),
      detail: recap.averageScore === null ? 'No scores yet' : null,
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {stats.map(({ label, value, detail }) => (
        <div key={label} className={cn(CARD, 'flex flex-col p-4 sm:p-5')}>
          <dt className="order-2 text-sm text-fg-secondary">{label}</dt>
          <dd className="order-1 font-display text-4xl font-bold tabular-nums text-fg">{value}</dd>
          {detail && <dd className="order-3 mt-1 text-sm text-fg-muted">{detail}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Highlights({ recap, onAnimeSelect }: { recap: Recap; onAnimeSelect: SelectShow }) {
  const offsets = useEpisodeOffsets();
  const { type, bestEpisode, likedMore, likedLess, climbed, slipped, busiestDay } = recap;
  const againstAniList = (show: RecapShow) =>
    `You ${show.score!.toFixed(1)}, AniList ${(show.anime.averageScore! / 10).toFixed(1)}`;

  const cards: { icon: LucideIcon; label: string; title: string; detail: string; show?: RecapShow }[] = [];
  if (type) cards.push({ icon: UserRound, label: 'Your type', title: type.title, detail: type.reason });
  if (bestEpisode) {
    const { show, episode, score, perfectCount } = bestEpisode;
    cards.push({
      icon: Zap,
      label: 'Best episode',
      title: displayTitle(show.anime),
      detail: `Episode ${displayEpisode(episode, resolveEpisodeOffset(show.anime.id, offsets))}, ${score}/10${perfectCount > 1 ? `. One of your ${perfectCount} perfect 10s` : ''}`,
      show,
    });
  }
  if (likedMore) {
    cards.push({ icon: Flame, label: 'You liked it more than most', title: displayTitle(likedMore.show.anime), detail: againstAniList(likedMore.show), show: likedMore.show });
  }
  if (likedLess) {
    cards.push({ icon: Snowflake, label: "You weren't sold", title: displayTitle(likedLess.show.anime), detail: againstAniList(likedLess.show), show: likedLess.show });
  }
  if (climbed) {
    cards.push({ icon: TrendingUp, label: 'Got better and better', title: displayTitle(climbed.show.anime), detail: `Up ${climbed.change.toFixed(1)} points in the second half`, show: climbed.show });
  }
  if (slipped) {
    cards.push({ icon: TrendingDown, label: 'Lost its way', title: displayTitle(slipped.show.anime), detail: `Down ${Math.abs(slipped.change).toFixed(1)} points in the second half`, show: slipped.show });
  }
  if (busiestDay) {
    cards.push({
      icon: CalendarRange,
      label: 'Biggest day',
      title: busiestDay.date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }),
      detail: `${busiestDay.episodes} episodes`,
    });
  }
  if (cards.length === 0) return null;

  return (
    <section aria-label="Highlights" className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
      {cards.map(({ icon: Icon, label, title, detail, show }) => {
        const body = (
          <>
            {show ? (
              <img src={show.anime.coverImage.large} alt="" loading="lazy" className="aspect-[2/3] w-16 shrink-0 rounded-field object-cover" />
            ) : (
              <span className="flex w-16 shrink-0 items-center justify-center self-stretch rounded-field bg-accent-600/15 text-accent-400">
                <Icon className="h-7 w-7" aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-label font-semibold text-accent-300">
                {show && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                {label}
              </span>
              <span className="mt-1 line-clamp-2 font-display text-lg font-bold leading-snug text-fg">{title}</span>
              <span className="mt-1 block text-sm text-fg-muted">{detail}</span>
            </span>
          </>
        );
        const layout = cn(CARD, 'flex min-h-32 items-center gap-4 p-4 text-left');
        return show ? (
          <button key={label} type="button" onClick={() => onAnimeSelect(show.anime)} className={cn(layout, 'transition-colors hover:border-edge-strong', CARD_FOCUS)}>
            {body}
          </button>
        ) : (
          <div key={label} className={layout}>
            {body}
          </div>
        );
      })}
    </section>
  );
}

function Ranking({ shows, onAnimeSelect }: { shows: RecapShow[]; onAnimeSelect: SelectShow }) {
  return (
    <section aria-labelledby="recap-ranking">
      <h2 id="recap-ranking" className="mb-3 text-2xl font-bold text-fg">Your top {shows.length}</h2>
      <ol className={cn(CARD, 'divide-y divide-edge overflow-hidden')}>
        {shows.map((show, i) => (
          <li key={show.anime.id}>
            <button
              type="button"
              onClick={() => onAnimeSelect(show.anime)}
              className={cn('flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-surface-2 sm:gap-5 sm:px-5', CARD_FOCUS)}
            >
              <span className="w-5 shrink-0 text-center font-display text-xl font-bold tabular-nums text-fg-muted">{i + 1}</span>
              <img src={show.anime.coverImage.large} alt="" loading="lazy" className="aspect-[2/3] w-11 shrink-0 rounded-field object-cover" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-semibold text-fg">{displayTitle(show.anime)}</span>
                <span className="mt-0.5 block text-sm text-fg-muted">
                  {show.episodes} episode{show.episodes === 1 ? '' : 's'}
                </span>
              </span>
              {show.scored.length > 1 && <ScoreBars scored={show.scored} />}
              <span className="w-12 shrink-0 text-right font-display text-2xl font-bold tabular-nums text-fg">{show.score!.toFixed(1)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The shape of a run at a glance; the average beside it carries the number. */
function ScoreBars({ scored }: { scored: RecapShow['scored'] }) {
  return (
    <span className="hidden h-10 w-44 shrink-0 items-end gap-0.5 md:flex" aria-hidden="true">
      {scored.slice(-24).map(({ episode, score }) => (
        <span key={episode} className="max-w-3 flex-1 rounded-t-sm bg-accent-500" style={{ height: `${score * 10}%` }} />
      ))}
    </span>
  );
}

function Weeks({ weeks }: { weeks: number[] }) {
  const max = Math.max(...weeks);
  return (
    <section aria-labelledby="recap-weeks" className={cn(CARD, 'flex flex-col p-5')}>
      <h2 id="recap-weeks" className="text-xl font-bold text-fg">Week by week</h2>
      <p className="mt-1 text-sm text-fg-muted">Episodes watched each week of the season</p>
      <ol className="mt-5 flex min-h-40 flex-1 items-stretch gap-1 sm:gap-1.5">
        {weeks.map((count, i) => (
          <li key={i} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="sr-only">
              Week {i + 1}: {count} episode{count === 1 ? '' : 's'}
            </span>
            <span className="text-caption tabular-nums text-fg-secondary" aria-hidden="true">{count || ''}</span>
            <span className="flex w-full flex-1 items-end" aria-hidden="true">
              <span
                className={cn('w-full rounded-t-xs', count > 0 ? 'bg-accent-500' : 'bg-surface-3')}
                style={{ height: count > 0 ? `${(count / max) * 100}%` : '3px' }}
              />
            </span>
            <span className="text-caption tabular-nums text-fg-muted" aria-hidden="true">{i + 1}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Genres({ genres }: { genres: Recap['genres'] }) {
  return (
    <section aria-labelledby="recap-genres" className={cn(CARD, 'p-5')}>
      <h2 id="recap-genres" className="text-xl font-bold text-fg">What you watched</h2>
      <p className="mt-1 text-sm text-fg-muted">Share of your episodes. Most shows have several genres.</p>
      <ul className="mt-5 space-y-3">
        {genres.map(({ name, share }) => (
          <li key={name}>
            <span className="flex justify-between text-sm">
              <span className="font-medium text-fg-secondary">{name}</span>
              <span className="tabular-nums text-fg-muted">{Math.round(share * 100)}%</span>
            </span>
            <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
              <span className="block h-full rounded-full bg-accent-500" style={{ width: `${share * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Lineup({ shows, onAnimeSelect }: { shows: RecapShow[]; onAnimeSelect: SelectShow }) {
  return (
    <section aria-labelledby="recap-lineup">
      <h2 id="recap-lineup" className="mb-3 text-2xl font-bold text-fg">Everything you watched</h2>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(130px,1fr))] sm:gap-4">
        {shows.map(({ anime, episodes, finished }) => (
          <li key={anime.id}>
            <button type="button" onClick={() => onAnimeSelect(anime)} className={cn('group block w-full rounded-inner text-left', CARD_FOCUS)}>
              <img
                src={anime.coverImage.large}
                alt=""
                loading="lazy"
                className="aspect-[2/3] w-full rounded-inner border border-edge object-cover transition-colors group-hover:border-accent-500"
              />
              <span className="mt-2 line-clamp-2 text-label font-medium text-fg-secondary">{displayTitle(anime)}</span>
              <span className="mt-0.5 block text-caption text-fg-muted">{finished ? 'Finished' : `${episodes} ep${episodes === 1 ? '' : 's'}`}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecapSkeleton() {
  return (
    <div role="status" className="space-y-6 sm:space-y-8">
      <span className="sr-only">Loading your recap…</span>
      <Skeleton className="h-72 rounded-card sm:h-80" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-card" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-card" />
    </div>
  );
}
