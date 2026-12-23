import { useCallback, useMemo, useState } from 'react';
import { displayTitle } from '../../lib/displayTitle';
import { backstory, firstSentence, isOneOff, matureSite, type Backstory } from '../../lib/premieres';
import { queryClient } from '../../queries/client';
import { useSeasonQuery, useSeasonSummaries } from '../../queries/hooks';
import { queryKeys } from '../../queries/keys';
import type { SeasonSlug } from '../../routes/season';
import type { SeriesGraph } from '../../series/labeling';
import { useSeriesGraphs } from '../../series/useSeriesGraphs';
import { useUserData, type SeasonChoice } from '../../stores/userData';
import type { AnimeMedia } from '../../types';

export interface PickerShow {
  anime: AnimeMedia;
  title: string;
  /** 1 = the most awaited. Null for films and specials, which aren't ranked. */
  rank: number | null;
  story: Backstory | null;
  /** One line on what it's about; null when nothing is written yet. */
  hook: string | null;
  /** The hook would give away earlier episodes the user hasn't seen. */
  spoils: boolean;
  /** Null = undecided. */
  choice: Exclude<SeasonChoice, 'none'> | null;
}

export interface Undo {
  label: string;
  run: () => void;
}

/** Stable while nothing is loaded, so the memos below it hold. */
const NO_SHOWS: AnimeMedia[] = [];
const NO_SUMMARIES: Record<string, string> = {};

/**
 * Everything the season picker shows, from one season's line-up and the user's
 * library. A pick is an ordinary library entry, so a show added anywhere else
 * in the app is already decided here.
 */
export function usePicker(year: number, season: SeasonSlug) {
  const query = useSeasonQuery(year, season);
  const summaries = useSeasonSummaries(year, season).data ?? NO_SUMMARIES;
  const library = useUserData((s) => s.library);
  const logs = useUserData((s) => s.logs);
  const skips = useUserData((s) => s.seasonSkips);
  const showMature = useUserData((s) => s.uiPrefs.matureServices ?? false);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [announcement, setAnnouncement] = useState('');

  // The schedule stands in for the current season while it loads, in another
  // order: ranks and the deck would reshuffle under the user's thumb.
  const all = query.isPlaceholderData ? NO_SHOWS : (query.data ?? NO_SHOWS);

  /**
   * Franchises worth reading: those a bundle already filled in cost nothing,
   * and a live lookup is only worth it for something the user follows.
   */
  const sequelIds = useMemo(
    () =>
      all
        .filter((a) => {
          const prequel = a.relations?.edges?.find((e) => e.relationType === 'PREQUEL' && e.node.type === 'ANIME');
          if (!prequel) return false;
          return library[prequel.node.id] !== undefined || queryClient.getQueryData(queryKeys.seriesByShow(a.id)) !== undefined;
        })
        .map((a) => a.id),
    // `summaries` arrive with the bundle that fills the graphs in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, library, summaries],
  );
  const { graphs } = useSeriesGraphs(sequelIds);

  const shows = useMemo(() => {
    const graphOf = new Map<number, SeriesGraph>();
    for (const graph of Object.values(graphs)) for (const entry of graph.entries) graphOf.set(entry.id, graph);
    const watched = new Map<number, number>();
    for (const log of Object.values(logs)) watched.set(log.showId, (watched.get(log.showId) ?? 0) + 1);

    let rank = 0;
    return all.flatMap((anime): PickerShow[] => {
      const status = library[anime.id]?.status;
      // Turning mature services off never hides a show that was already added.
      if (!showMature && status === undefined && matureSite(anime)) return [];
      const story = backstory(anime, graphOf.get(anime.id), library, watched);
      const summary = summaries[anime.id];
      return [
        {
          anime,
          title: displayTitle(anime),
          rank: isOneOff(anime) ? null : ++rank,
          story,
          hook: summary ? firstSentence(summary) : null,
          spoils: story !== null && story.left !== 0,
          choice:
            status === undefined
              ? skips[anime.id]
                ? 'skip'
                : null
              : status === 'plan_to_watch'
                ? 'plan_to_watch'
                : status === 'dropped'
                  ? 'skip'
                  : 'watching',
        },
      ];
    });
  }, [all, graphs, library, logs, showMature, skips, summaries]);

  /** Most awaited first; a returning fan starts with the shows they already follow. */
  const deck = useMemo(() => {
    const open = shows.filter((s) => s.rank !== null && s.choice === null);
    const follows = (s: PickerShow) => s.story !== null && s.story.left !== null;
    return [...open.filter(follows), ...open.filter((s) => !follows(s))];
  }, [shows]);

  const picked = useMemo(() => shows.filter((s) => s.choice === 'watching' || s.choice === 'plan_to_watch'), [shows]);

  const decide = useCallback((targets: readonly PickerShow[], choice: SeasonChoice) => {
    if (targets.length === 0) return;
    const revert = useUserData.getState().decideSeason(
      targets.map(({ anime }) => ({ showId: anime.id, idMal: anime.idMal })),
      choice,
    );
    const name = targets.length === 1 ? targets[0].title : `${targets.length} shows`;
    const verb = { watching: 'Added', plan_to_watch: 'Maybe', skip: 'Skipped', none: 'Removed' }[choice];
    const label = `${verb}: ${name}`;
    setAnnouncement(label);
    setUndo({
      label,
      run: () => {
        revert();
        setUndo(null);
        setAnnouncement(`Undone. ${name}`);
      },
    });
  }, []);

  return {
    query,
    loading: query.isPending || query.isPlaceholderData,
    shows,
    deck,
    picked,
    /** How many shows only mature services carry, shown or not. */
    matureCount: useMemo(() => all.filter((a) => matureSite(a)).length, [all]),
    showMature,
    decide,
    undo,
    announcement,
  };
}
