import { useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { useEpisodeLog } from '../../hooks/useEpisodeLog';
import { useLibrary } from '../../hooks/useLibrary';
import { usePageTitle } from '../../hooks/usePageTitle';
import { undatedShows } from '../../lib/asAired';
import { buildRecap, defaultRecapSeason, groupBySeason, recapKey, type RecapGroup } from '../../lib/recap';
import { useMediaByIds } from '../../queries/hooks';
import { useScheduleContext } from '../../routes/scheduleContext';
import { compareSeasons, currentSeason, parseSeasonParams, previousSeason, recapPath, seasonLabel } from '../../routes/season';
import { SHOW_PARAM, useOpenShow } from '../../routes/showParam';
import { RecapView } from './RecapView';

/** `?shows=older` opens the second tab; without it, the shows that aired. */
const GROUP_PARAM = 'shows';

export function RecapRoute() {
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const openShow = useOpenShow();
  const { animeList } = useScheduleContext();
  const { library } = useLibrary();
  const { logs } = useEpisodeLog();

  // The route loader guarantees it parses.
  const { year, season } = parseSeasonParams(params.year, params.season) ?? defaultRecapSeason();

  // Anything the schedule holds is free. Every show with a place in some
  // season is needed, not just this one's: the season list comes from them.
  const watchedIds = useMemo(() => {
    const ids = new Set(logs.flatMap((l) => (l.watchedAt > 0 ? [l.showId] : [])));
    for (const entry of library) if (entry.watchedAsAired) ids.add(entry.showId);
    return ids;
  }, [logs, library]);
  const hasUndated = useMemo(() => undatedShows(library, logs).length > 0, [library, logs]);
  const scheduled = useMemo(() => animeList.filter((a) => watchedIds.has(a.id)), [animeList, watchedIds]);
  const missingIds = useMemo(() => {
    const have = new Set(scheduled.map((a) => a.id));
    return [...watchedIds].filter((id) => !have.has(id));
  }, [watchedIds, scheduled]);
  const { media, pendingCount, isError } = useMediaByIds(missingIds);

  const seasons = useMemo(
    () => groupBySeason(library, logs, [...scheduled, ...media]),
    [library, logs, scheduled, media],
  );
  const current = currentSeason();
  // Newest first. A show logged ahead of its season has no recap yet.
  const available = [...seasons.values()]
    .filter((s) => compareSeasons(s, current) <= 0)
    .sort((a, b) => compareSeasons(b, a));
  const share = seasons.get(recapKey({ year, season }));
  const recaps = useMemo(
    () => ({ aired: share ? buildRecap(share, 'aired') : null, older: share ? buildRecap(share, 'older') : null }),
    [share],
  );
  // A season with only one kind of show opens on that one, whatever the URL says.
  const wanted: RecapGroup = searchParams.get(GROUP_PARAM) === 'older' ? 'older' : 'aired';
  const recap = recaps[wanted] ?? recaps.aired ?? recaps.older;
  const group = recap?.group ?? wanted;
  // Only the season right before: an import can put decades between two recaps.
  const earlier = seasons.get(recapKey(previousSeason({ year, season })));
  const previous = useMemo(() => (earlier ? buildRecap(earlier, group) : null), [earlier, group]);

  const setGroup = (next: RecapGroup) =>
    setSearchParams(
      (prev) => {
        const nextParams = new URLSearchParams(prev);
        if (next === 'older') nextParams.set(GROUP_PARAM, next);
        else nextParams.delete(GROUP_PARAM);
        return nextParams;
      },
      { replace: true, preventScrollReset: true },
    );

  // RootLayout names the tab after a show while one is open.
  usePageTitle(searchParams.has(SHOW_PARAM) ? null : `${seasonLabel({ year, season })} recap`);

  if (!recap && isError && pendingCount === 0) {
    return (
      <ErrorState
        title="Couldn't load the shows for your recap."
        detail="AniList didn't answer. Your ratings are safe on this device."
        onRetry={() => window.location.reload()}
      />
    );
  }

  return (
    <RecapView
      season={{ year, season }}
      recap={recap}
      counts={{ aired: recaps.aired?.shows.length ?? 0, older: recaps.older?.shows.length ?? 0 }}
      onGroupChange={setGroup}
      previous={previous}
      available={available}
      pendingCount={pendingCount}
      incomplete={isError}
      hasUndated={hasUndated}
      isCurrent={compareSeasons({ year, season }, current) === 0}
      onSeasonChange={(next) => navigate(recapPath(next))}
      onAnimeSelect={openShow}
    />
  );
}
