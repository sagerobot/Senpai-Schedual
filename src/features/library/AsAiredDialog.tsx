import * as Dialog from '@radix-ui/react-dialog';
import { Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { DialogShell } from '../../components/ui/DialogShell';
import { episodeAirTime, likelyAsAired, showSeason, undatedShows, type WatchDates } from '../../lib/asAired';
import { displayTitle } from '../../lib/displayTitle';
import { compareSeasons, seasonLabel, type SeasonSlug } from '../../routes/season';
import { useUserData } from '../../stores/userData';
import type { AnimeMedia, EpisodeLog, LibraryEntry } from '../../types';

interface Row {
  anime: AnimeMedia;
  episodes: number;
  /** Ticked unless the user says otherwise. */
  initial: boolean;
}

interface SeasonRows {
  label: string;
  season: { year: number; season: SeasonSlug };
  rows: Row[];
}

interface AsAiredDialogProps {
  library: LibraryEntry[];
  logs: EpisodeLog[];
  media: Record<number, AnimeMedia>;
  pendingCount: number;
  /** From the MAL file just imported, by show id. */
  dates?: ReadonlyMap<number, WatchDates>;
  /** `undo` is null when nothing was saved. */
  onClose: (undo: (() => void) | null) => void;
}

/** Which shows with no watch dates were followed week by week, and so belong in recaps. */
export function AsAiredDialog({ library, logs, media, pendingCount, dates, onClose }: AsAiredDialogProps) {
  const [now] = useState(() => Date.now());
  const [choices, setChoices] = useState<ReadonlyMap<number, boolean>>(new Map());

  const { seasons, unplaced } = useMemo(() => {
    const logsByShow = new Map<number, EpisodeLog[]>();
    for (const log of logs) {
      const list = logsByShow.get(log.showId);
      if (list) list.push(log);
      else logsByShow.set(log.showId, [log]);
    }
    const bySeason = new Map<string, SeasonRows>();
    let noAirDate = 0;
    for (const entry of undatedShows(library, logs)) {
      const anime = media[entry.showId];
      if (!anime) continue;
      const season = showSeason(anime);
      if (!season || episodeAirTime(anime, 1, now) === null) {
        noAirDate++;
        continue;
      }
      const showLogs = logsByShow.get(entry.showId) ?? [];
      // An unticked box is a weak "no": the dates in a file just imported beat it.
      const fileDates = dates?.get(entry.showId);
      const answer = entry.watchedAsAired === false && fileDates ? undefined : entry.watchedAsAired;
      const label = seasonLabel(season);
      let group = bySeason.get(label);
      if (!group) bySeason.set(label, (group = { label, season, rows: [] }));
      group.rows.push({
        anime,
        episodes: showLogs.length || (anime.episodes ?? 0),
        initial: answer ?? likelyAsAired(anime, showLogs, fileDates, now),
      });
    }
    return {
      seasons: [...bySeason.values()].sort((a, b) => compareSeasons(b.season, a.season)),
      unplaced: noAirDate,
    };
  }, [library, logs, media, dates, now]);

  const rows = seasons.flatMap((s) => s.rows);
  const isTicked = (row: Row) => choices.get(row.anime.id) ?? row.initial;
  const ticked = rows.filter(isTicked).length;
  const setAll = (targets: Row[], value: boolean) =>
    setChoices((prev) => new Map([...prev, ...targets.map((r): [number, boolean] => [r.anime.id, value])]));

  const save = () =>
    onClose(
      useUserData.getState().patchEntries(new Map(rows.map((r) => [r.anime.id, { watchedAsAired: isTicked(r) }]))),
    );

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose(null)}>
      <DialogShell maxWidth="max-w-2xl">
        <div className="border-b border-edge p-5 pr-14">
          <Dialog.Title className="text-xl font-bold text-fg">Which did you watch as they aired?</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-fg-muted">
            These shows have no watch dates. Tick the ones you followed week by week and they count in that season's
            recap. The rest stay in your watched list only.
          </Dialog.Description>
        </div>

        <div className="custom-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
          {pendingCount > 0 && (
            <p role="status" className="flex items-center gap-2 text-sm text-fg-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading {pendingCount} more {pendingCount === 1 ? 'show' : 'shows'}…
            </p>
          )}
          {seasons.map(({ label, rows: seasonRows }) => {
            const all = seasonRows.every(isTicked);
            return (
              <section key={label} aria-label={label}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-fg">
                    {label} <span className="text-sm font-normal tabular-nums text-fg-muted">{seasonRows.length}</span>
                  </h3>
                  <Button
                    variant="ghost"
                    aria-label={`${all ? 'Clear' : 'Select all'}, ${label}`}
                    onClick={() => setAll(seasonRows, !all)}
                  >
                    {all ? 'Clear' : 'Select all'}
                  </Button>
                </div>
                <ul className="grid gap-x-4 sm:grid-cols-2">
                  {seasonRows.map((row) => (
                    <li key={row.anime.id}>
                      <label className="flex min-h-16 cursor-pointer items-center gap-3 rounded-field px-2 py-1.5 transition-colors hover:bg-surface-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                        <input
                          type="checkbox"
                          checked={isTicked(row)}
                          onChange={(e) => setAll([row], e.target.checked)}
                          className="h-5 w-5 shrink-0 accent-accent-500 focus:outline-none"
                        />
                        <img
                          src={row.anime.coverImage.large}
                          alt=""
                          loading="lazy"
                          className="aspect-[2/3] w-9 shrink-0 rounded-xs object-cover"
                        />
                        <span className="min-w-0">
                          <span className="line-clamp-2 text-sm font-medium text-fg-secondary">{displayTitle(row.anime)}</span>
                          <span className="block text-caption text-fg-muted">
                            {row.episodes} episode{row.episodes === 1 ? '' : 's'}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {unplaced > 0 && (
            <p className="text-sm text-fg-muted">
              {unplaced} more {unplaced === 1 ? 'show has' : 'shows have'} no air date, so{' '}
              {unplaced === 1 ? 'it stays' : 'they stay'} in your watched list only.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-edge p-5">
          <span className="text-sm tabular-nums text-fg-muted" aria-live="polite">
            {ticked} of {rows.length} ticked
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setAll(rows, ticked < rows.length)} disabled={rows.length === 0}>
              {ticked < rows.length ? 'Select all' : 'Clear all'}
            </Button>
            <Button variant="primary" onClick={save} disabled={rows.length === 0}>
              Save
            </Button>
          </div>
        </div>
      </DialogShell>
    </Dialog.Root>
  );
}
