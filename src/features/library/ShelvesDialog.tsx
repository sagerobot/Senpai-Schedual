import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { DialogShell } from '../../components/ui/DialogShell';
import { Select } from '../../components/ui/Select';
import { displayTitle } from '../../lib/displayTitle';
import { LIBRARY_STATUS_LABELS, LIBRARY_STATUS_ORDER } from '../../lib/status';
import { useUserData } from '../../stores/userData';
import type { AnimeMedia, LibraryStatus } from '../../types';

export interface MisfiledShow {
  showId: number;
  /** Missing while loading, or when AniList no longer has the show. */
  anime: AnimeMedia | undefined;
  watched: number;
  /** Every episode there is has been watched. */
  finished: boolean;
}

/** Repairs what the old MAL import did: it filed every show under Planning, watched or not. */
export function ShelvesDialog({ shows, onClose }: { shows: MisfiledShow[]; onClose: (undo: (() => void) | null) => void }) {
  const [choices, setChoices] = useState<ReadonlyMap<number, LibraryStatus>>(new Map());
  const statusOf = (show: MisfiledShow) => choices.get(show.showId) ?? (show.finished ? 'completed' : 'plan_to_watch');
  // The ones that need a decision first; the rest are already set to Completed.
  const groups = [
    { title: 'You watched part of these', shows: shows.filter((s) => !s.finished) },
    { title: 'You watched every episode', shows: shows.filter((s) => s.finished) },
  ];

  const save = () => {
    const { patchEntries, setUiPrefs } = useUserData.getState();
    const moved = shows.filter((s) => statusOf(s) !== 'plan_to_watch');
    // `updatedAt` stays: a repair must not bury what was really touched last.
    const undo = patchEntries(new Map(moved.map((s) => [s.showId, { status: statusOf(s) }])));
    setUiPrefs({ malShelvesChecked: true });
    onClose(() => {
      undo();
      setUiPrefs({ malShelvesChecked: undefined });
    });
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose(null)}>
      <DialogShell maxWidth="max-w-2xl">
        <div className="border-b border-edge p-5 pr-14">
          <Dialog.Title className="text-xl font-bold text-fg">Sort your imported shows</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-fg-muted">
            An older import put these under {LIBRARY_STATUS_LABELS.plan_to_watch}, though you've watched them. Check
            where each one goes, then save.
          </Dialog.Description>
        </div>
        <div className="custom-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
          {groups.map(
            (group) =>
              group.shows.length > 0 && (
                <section key={group.title} aria-label={group.title}>
                  <h3 className="mb-2 text-base font-bold text-fg">
                    {group.title}{' '}
                    <span className="text-sm font-normal tabular-nums text-fg-muted">{group.shows.length}</span>
                  </h3>
                  <ul className="divide-y divide-edge">
                    {group.shows.map((show) => {
                      const title = show.anime ? displayTitle(show.anime) : `Show ${show.showId}`;
                      return (
                        <li key={show.showId} className="flex items-center gap-3 py-2">
                          {show.anime && (
                            <img
                              src={show.anime.coverImage.large}
                              alt=""
                              loading="lazy"
                              className="aspect-[2/3] w-9 shrink-0 rounded-xs object-cover"
                            />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 text-sm font-medium text-fg-secondary">{title}</span>
                            <span className="block text-caption tabular-nums text-fg-muted">
                              {show.watched}
                              {show.anime?.episodes ? ` of ${show.anime.episodes}` : ''} watched
                            </span>
                          </span>
                          <Select
                            aria-label={`Status for ${title}`}
                            className="shrink-0"
                            value={statusOf(show)}
                            onChange={(e) => {
                              const next = LIBRARY_STATUS_ORDER.find((s) => s === e.target.value);
                              if (next) setChoices((prev) => new Map(prev).set(show.showId, next));
                            }}
                          >
                            {LIBRARY_STATUS_ORDER.map((status) => (
                              <option key={status} value={status}>
                                {LIBRARY_STATUS_LABELS[status]}
                              </option>
                            ))}
                          </Select>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ),
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-edge p-5">
          <Button variant="ghost" onClick={() => onClose(null)}>
            Not now
          </Button>
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </div>
      </DialogShell>
    </Dialog.Root>
  );
}
