import { useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { useEpisodeLog } from '../../hooks/useEpisodeLog';
import { useLibrary } from '../../hooks/useLibrary';
import { usePageTitle } from '../../hooks/usePageTitle';
import { buildRecap, defaultRecapSeason, groupBySeason, recapKey } from '../../lib/recap';
import { useMediaByIds } from '../../queries/hooks';
import { useScheduleContext } from '../../routes/scheduleContext';
import { compareSeasons, currentSeason, parseSeasonParams, previousSeason, recapPath, seasonLabel } from '../../routes/season';
import { SHOW_PARAM, useOpenShow } from '../../routes/showParam';
import { RecapView } from './RecapView';

export function RecapRoute() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const openShow = useOpenShow();
  const { animeList } = useScheduleContext();
  const { library } = useLibrary();
  const { logs } = useEpisodeLog();

  // The route loader guarantees it parses.
  const { year, season } = parseSeasonParams(params.year, params.season) ?? defaultRecapSeason();

  // Anything the schedule holds is free. Every logged show is needed, not just
  // this season's: which season an undated episode belongs to is on its show.
  const watchedIds = useMemo(() => {
    const ids = new Set(logs.map((l) => l.showId));
    for (const entry of library) if (entry.status === 'completed') ids.add(entry.showId);
    return ids;
  }, [logs, library]);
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
  const recap = useMemo(() => (share ? buildRecap(share) : null), [share]);
  // Only the season right before: an import can put decades between two recaps.
  const earlier = seasons.get(recapKey(previousSeason({ year, season })));
  const previous = useMemo(() => (earlier ? buildRecap(earlier) : null), [earlier]);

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
      previous={previous}
      available={available}
      pendingCount={pendingCount}
      incomplete={isError}
      isCurrent={compareSeasons({ year, season }, current) === 0}
      onSeasonChange={(next) => navigate(recapPath(next))}
      onAnimeSelect={openShow}
    />
  );
}
