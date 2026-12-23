import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { usePageTitle } from '../../hooks/usePageTitle';
import { currentSeason, isPickingSeason, parseSeasonParams, seasonLabel } from '../../routes/season';
import { SHOW_PARAM, useOpenShow } from '../../routes/showParam';
import { SeasonPicker } from './SeasonPicker';
import { SeasonView } from './SeasonView';

/**
 * A season with premieres still coming opens on the picker; every other season,
 * and `?view=grid`, on the plain grid. Renders immediately: each view owns its
 * own season query, so neither waits on the shell.
 */
export function SeasonRoute() {
  const openShow = useOpenShow();
  const params = useParams();
  const [searchParams] = useSearchParams();
  // The route loader guarantees the season parses.
  const target = useMemo(() => parseSeasonParams(params.year, params.season) ?? currentSeason(), [params.year, params.season]);
  usePageTitle(searchParams.has(SHOW_PARAM) ? null : `${seasonLabel(target)} anime`);

  if (isPickingSeason(target) && searchParams.get('view') !== 'grid') {
    // Keyed: another season is another deck, with its own undo.
    return <SeasonPicker key={`${target.year}-${target.season}`} {...target} onOpenShow={openShow} />;
  }
  return <SeasonView onAnimeSelect={openShow} />;
}
