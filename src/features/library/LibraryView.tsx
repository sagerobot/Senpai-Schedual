import React, { useState, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { AnimeMedia, LibraryEntry, EpisodeLog, LibraryStatus } from '../../types';
import { useMediaByIds } from '../../queries/hooks';
import { importMalFile, MalFileError } from '../../lib/malImport';
import { displayTitle } from '../../lib/displayTitle';
import { Loader2, Upload, BookmarkIcon, AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ErrorState } from '../../components/ErrorState';
import { PageTip } from '../../components/PageTip';
import { LIBRARY_STATUS_LABELS, LIBRARY_STATUS_ORDER } from '../../lib/status';
import { useSeriesGraphs } from '../../series/useSeriesGraphs';
import { SeriesCard } from './SeriesCard';
import { SeriesGraph } from '../../series/labeling';
import { Select } from '../../components/ui/Select';
import { Button } from '../../components/ui/Button';
import { useUserData } from '../../stores/userData';
import { undatedShows, type WatchDates } from '../../lib/asAired';
import { AsAiredDialog } from './AsAiredDialog';
import { ShelvesDialog, type MisfiledShow } from './ShelvesDialog';
import { WatchedList, type WatchedShow } from './WatchedList';

interface LibraryViewProps {
  library: LibraryEntry[];
  logs: EpisodeLog[];
  animeList: AnimeMedia[];
  onAnimeSelect: (show: { id: number }) => void;
  scheduleError: string | null;
  retrySchedule: () => void;
}

type TabId = 'all' | 'watched' | LibraryStatus;

/** The open "which did you watch as they aired" picker, and the import behind it, if any. */
interface AsAiredPicker {
  dates?: ReadonlyMap<number, WatchDates>;
  onDone?: (undo: (() => void) | null) => void;
}

interface GroupedSeries {
  series: SeriesGraph;
  derivedStatus: LibraryStatus;
  entries: LibraryEntry[];
  avgScore: number | null;
  lastUpdated: number;
}

export function LibraryView({ library, logs, animeList, onAnimeSelect, scheduleError, retrySchedule }: LibraryViewProps) {
  const [sortOption, setSortOption] = useState<'my-score' | 'title' | 'recently-updated'>('recently-updated');
  // `?q=` seeds the box once so /library?q=... is linkable; typing after that is
  // local state and doesn't rewrite the URL.
  // So do `?view=watched` and, with it, `?sort=aired` for the picker.
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [activeTab, setActiveTab] = useState<TabId>(() => (searchParams.get('view') === 'watched' ? 'watched' : 'all'));
  const [asAired, setAsAired] = useState<AsAiredPicker | null>(() => (searchParams.get('sort') === 'aired' ? {} : null));
  const [sortingShelves, setSortingShelves] = useState(false);
  const malShelvesChecked = useUserData((s) => s.uiPrefs.malShelvesChecked);

  // Shared with the recommendation pipeline through the query cache, so the two
  // no longer resolve the same library independently.
  const libraryIds = useMemo(() => library.map((l) => l.showId), [library]);
  const { graphs: seriesGraphs, resolving } = useSeriesGraphs(libraryIds);

  const graphByShow = useMemo(() => {
    const map = new Map<number, SeriesGraph>();
    for (const graph of Object.values(seriesGraphs)) {
      for (const entry of graph.entries) map.set(entry.id, graph);
    }
    return map;
  }, [seriesGraphs]);

  // Import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number, total: number } | null>(null);
  const [importResult, setImportResult] = useState<{ imported: number, failed: number } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Anything the schedule already carries is free; the rest is resolved by id.
  // Ids AniList cannot resolve settle as `null` and stay settled.
  const scheduleIds = useMemo(() => new Set(animeList.map((a) => a.id)), [animeList]);
  const missingIds = useMemo(
    () => [...new Set([...library, ...logs].map((l) => l.showId))].filter((id) => !scheduleIds.has(id)),
    [library, logs, scheduleIds],
  );
  const { media: resolvedMedia, pendingCount } = useMediaByIds(missingIds);

  const allAnimeDict = useMemo(() => {
    const dict: Record<number, AnimeMedia> = {};
    animeList.forEach(a => { dict[a.id] = a; });
    resolvedMedia.forEach(a => { dict[a.id] = a; });
    return dict;
  }, [resolvedMedia, animeList]);

  const watchedShows = useMemo(() => {
    const byShow = new Map<number, { episodes: number; scoreSum: number; scored: number; last: number }>();
    for (const log of logs) {
      let sum = byShow.get(log.showId);
      if (!sum) byShow.set(log.showId, (sum = { episodes: 0, scoreSum: 0, scored: 0, last: 0 }));
      sum.episodes++;
      sum.last = Math.max(sum.last, log.watchedAt);
      if (log.score !== null) {
        sum.scoreSum += log.score;
        sum.scored++;
      }
    }
    const entries = new Map(library.map((e) => [e.showId, e]));
    const ids = new Set(byShow.keys());
    for (const entry of library) if (entry.status === 'completed') ids.add(entry.showId);
    return [...ids].flatMap((id): WatchedShow[] => {
      const anime = allAnimeDict[id];
      if (!anime) return [];
      const sum = byShow.get(id);
      const entry = entries.get(id);
      return [
        {
          anime,
          episodes: sum?.episodes ?? anime.episodes ?? 0,
          score: entry?.showScore ?? (sum && sum.scored > 0 ? sum.scoreSum / sum.scored : null),
          updatedAt: Math.max(sum?.last ?? 0, entry?.updatedAt ?? 0),
        },
      ];
    });
  }, [library, logs, allAnimeDict]);

  const displayWatched = useMemo(() => {
    const term = search.toLowerCase();
    return watchedShows
      .filter((s) => displayTitle(s.anime).toLowerCase().includes(term))
      .sort((a, b) =>
        sortOption === 'my-score'
          ? (b.score ?? 0) - (a.score ?? 0)
          : sortOption === 'recently-updated'
            ? b.updatedAt - a.updatedAt
            : displayTitle(a.anime).localeCompare(displayTitle(b.anime)),
      );
  }, [watchedShows, search, sortOption]);

  const undatedCount = useMemo(() => undatedShows(library, logs).length, [library, logs]);

  const misfiled = useMemo(() => {
    if (malShelvesChecked) return [];
    const watched = new Map<number, number>();
    for (const log of logs) watched.set(log.showId, (watched.get(log.showId) ?? 0) + 1);
    return library.flatMap((entry): MisfiledShow[] => {
      const count = watched.get(entry.showId) ?? 0;
      if (count === 0 || entry.source !== 'mal_import' || entry.status !== 'plan_to_watch') return [];
      const anime = allAnimeDict[entry.showId];
      return [{ showId: entry.showId, anime, watched: count, finished: !!anime?.episodes && count >= anime.episodes }];
    });
  }, [library, logs, allAnimeDict, malShelvesChecked]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file after a failure
    if (!file) return;

    setImporting(true);
    setImportResult(null);
    setImportError(null);
    setImportProgress(null);

    try {
      const result = await importMalFile(file, (current, total) => {
        setImportProgress({ current, total });
      });

      // MyAnimeList has no Stacking shelf: a show you moved there exports as
      // "watching", and importing that must not take it off the shelf.
      const { library: current, mergeImport } = useUserData.getState();
      const entries = result.entries.map((entry) =>
        entry.status === 'watching' && current[entry.showId]?.status === 'stacking'
          ? { ...entry, status: 'stacking' as const }
          : entry,
      );
      const undo = mergeImport(entries, result.logs);
      setImportResult({ imported: result.entries.length, failed: result.failed });
      const announce = (undoPicks: (() => void) | null) =>
        toast.success(`Imported ${result.entries.length} shows from MAL`, {
          action: {
            label: 'Undo',
            onClick: () => {
              // Newest first: the import only takes back entries still as it wrote them.
              undoPicks?.();
              undo();
              setImportResult(null);
            },
          },
        });
      // The dialog blocks the toaster, so the Undo waits until it closes.
      if (undatedShows(entries, result.logs).length > 0) setAsAired({ dates: result.dates, onDone: announce });
      else announce(null);
    } catch (err) {
      console.error(err);
      setImportError(
        err instanceof MalFileError
          ? err.message
          : "Your file is fine, but AniList couldn't match it just now, so nothing was imported. It limits requests per minute; wait a minute and try again.",
      );
      toast.error('MAL import failed');
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  // Group the whole library into franchises once; tab counts and the visible
  // list both derive from this.
  const groupedSeries = useMemo(() => {
    const libraryMap = new Map(library.map(l => [l.showId, l]));
    const grouped: GroupedSeries[] = [];
    const processedIds = new Set<number>();

    library.forEach(entry => {
      if (processedIds.has(entry.showId)) return;

      let graph: SeriesGraph | null = graphByShow.get(entry.showId) ?? null;

      if (!graph) {
        // Fallback to standalone series if not yet resolved
        const anime = allAnimeDict[entry.showId];
        if (anime) {
          graph = {
            seriesId: entry.showId,
            title: displayTitle(anime),
            entries: [{
              id: entry.showId,
              title: displayTitle(anime),
              seasonLabel: 'Season 1',
              format: anime.format ?? '',
              isAttachment: false,
              startDate: anime.startDate,
              episodes: anime.episodes ?? undefined
            }]
          };
        }
      }

      if (graph) {
        graph.entries.forEach(e => processedIds.add(e.id));

        let isWatching = false;
        let isCompleted = true;
        let latestUpdated = 0;
        let derivedStatus: LibraryStatus = 'plan_to_watch';
        let scoreSum = 0;
        let scoreCount = 0;

        const seriesEntries: LibraryEntry[] = [];

        const displaySeasons = graph.entries.filter(e => !e.isAttachment || libraryMap.has(e.id));
        displaySeasons.forEach(season => {
          const l = libraryMap.get(season.id);
          if (l) {
            seriesEntries.push(l);
            if (l.showScore) {
              scoreSum += l.showScore;
              scoreCount++;
            }
            if (l.status === 'watching') isWatching = true;
            if (l.status !== 'completed') isCompleted = false;
            if (l.updatedAt && l.updatedAt > latestUpdated) {
              latestUpdated = l.updatedAt;
              if (!isWatching) derivedStatus = l.status;
            }
          } else {
            isCompleted = false;
          }
        });

        if (isWatching) derivedStatus = 'watching';
        else if (isCompleted && displaySeasons.length > 0) derivedStatus = 'completed';

        grouped.push({
          series: graph,
          derivedStatus,
          entries: seriesEntries,
          avgScore: scoreCount > 0 ? scoreSum / scoreCount : null,
          lastUpdated: latestUpdated
        });
      }
    });

    return grouped;
  }, [library, graphByShow, allAnimeDict]);

  const tabCounts = useMemo(() => {
    const counts: Record<TabId, number> = {
      all: groupedSeries.length,
      watched: watchedShows.length,
      watching: 0,
      plan_to_watch: 0,
      stacking: 0,
      completed: 0,
      on_hold: 0,
      dropped: 0,
    };
    groupedSeries.forEach(g => { counts[g.derivedStatus]++; });
    return counts;
  }, [groupedSeries, watchedShows]);

  const displaySeries = useMemo(() => {
    let result = groupedSeries;
    if (activeTab !== 'all') result = result.filter(g => g.derivedStatus === activeTab);
    if (search) result = result.filter(g => g.series.title.toLowerCase().includes(search.toLowerCase()));

    return [...result].sort((a, b) => {
      if (sortOption === 'my-score') {
        return (b.avgScore || 0) - (a.avgScore || 0);
      } else if (sortOption === 'recently-updated') {
        return b.lastUpdated - a.lastUpdated;
      } else {
        return a.series.title.localeCompare(b.series.title);
      }
    });
  }, [groupedSeries, activeTab, sortOption, search]);

  const tabs: { id: TabId; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'watched', label: 'Everything watched' },
    ...LIBRARY_STATUS_ORDER.map((id) => ({ id, label: LIBRARY_STATUS_LABELS[id] })),
  ];

  // The modal host resolves `?show=<id>` itself, so opening a row never needs
  // the record in hand first.
  const handleAnimeSelect = (id: number) => onAnimeSelect({ id });

  const hasSearchMiss = displaySeries.length === 0 && search !== '' &&
    groupedSeries.some(g => activeTab === 'all' || g.derivedStatus === activeTab);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-fg">Library</h1>
          <p className="text-fg-muted">Everything you've watched, planned, and shelved — grouped by series</p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xml,.gz"
            className="hidden"
            onChange={handleFileUpload}
            disabled={importing}
          />
          <Button
            variant="secondary"
            size="lg"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
          >
            {importing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
            Import MAL (XML)
          </Button>
        </div>
      </div>

      <PageTip id="library" />

      {importResult && (
        <div className="rounded-field bg-success-500/10 border border-success-500/30 p-4 text-success-300">
          <p className="font-medium text-sm">Import completed: {importResult.imported} shows imported successfully.</p>
          {importResult.failed > 0 && <p className="text-xs opacity-80 mt-1">{importResult.failed} shows could not be matched to AniList.</p>}
        </div>
      )}

      {importError && (
        <div className="flex items-start gap-3 rounded-field bg-danger-500/10 border border-danger-500/30 p-4 text-danger-300">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <p className="text-sm">{importError}</p>
        </div>
      )}

      {importProgress && importProgress.total > 0 && (
        <div className="rounded-field bg-surface-3 border border-edge p-4">
          <div className="flex justify-between text-xs text-fg-muted mb-2">
            <span>Matching MAL entries to AniList ({importProgress.current} / {importProgress.total})...</span>
            <span>{Math.round((importProgress.current / importProgress.total) * 100)}%</span>
          </div>
          <div className="h-1.5 w-full bg-surface-2 rounded-full overflow-hidden">
            <div
              className="h-full bg-accent-500 rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, (importProgress.current / importProgress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {misfiled.length > 0 && !importing && (
        <div className="flex flex-col gap-3 rounded-inner border border-warning-500/40 bg-warning-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-warning-300">
            {misfiled.length} {misfiled.length === 1 ? "show you've watched is" : "shows you've watched are"} filed
            under {LIBRARY_STATUS_LABELS.plan_to_watch}. An older import got that wrong.
          </p>
          <Button className="shrink-0" onClick={() => setSortingShelves(true)} disabled={pendingCount > 0}>
            Sort them out
          </Button>
        </div>
      )}

      {/* All eight tabs plus search and sort only fit one row on a wide window. */}
      <div className="flex flex-col min-[1560px]:flex-row min-[1560px]:items-center justify-between gap-2 bg-surface-1 p-2 rounded-inner border border-edge">
        <div className="flex min-w-0 space-x-1 overflow-x-auto scrollbar-hide">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap rounded-field px-3.5 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                activeTab === t.id ? "bg-surface-3 text-fg shadow-e1" : "text-fg-muted hover:text-fg-secondary hover:bg-surface-3/50"
              )}
            >
              {t.label}
              <span className={cn(
                "rounded-full px-1.5 py-0.5 text-micro font-semibold",
                activeTab === t.id ? "bg-accent-500/20 text-accent-300" : "bg-surface-0/50 text-fg-faint"
              )}>
                {tabCounts[t.id]}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {resolving && <Loader2 className="h-4 w-4 animate-spin text-fg-faint" />}
          <input
            type="text"
            placeholder="Search series..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-field border border-edge-strong bg-surface-3 px-3 py-2 text-sm text-fg placeholder-fg-faint focus:border-accent-500 focus:outline-none h-11 min-w-0 flex-1 min-[1560px]:w-48 min-[1560px]:flex-none"
          />
          <Select
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value as 'my-score' | 'title' | 'recently-updated')}
            aria-label="Sort library"
            className="shrink-0"
          >
            <option value="recently-updated">Recently Updated</option>
            <option value="title">A-Z</option>
            <option value="my-score">My Score</option>
          </Select>
        </div>
      </div>

      {pendingCount > 0 && (
        <div className="flex items-center gap-2 text-xs text-fg-faint">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Loading {pendingCount} more {pendingCount === 1 ? 'show' : 'shows'}…</span>
        </div>
      )}

      {activeTab === 'watched' && undatedCount > 0 && (
        <div className="flex flex-col gap-3 rounded-inner border border-edge bg-surface-1 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-fg-muted">
            {undatedCount} {undatedCount === 1 ? 'show has' : 'shows have'} no watch dates. Season recaps only count the
            ones you watched as they aired.
          </p>
          <Button className="shrink-0" onClick={() => setAsAired({})}>
            Choose shows
          </Button>
        </div>
      )}

      {activeTab === 'watched' && displayWatched.length > 0 ? (
        <WatchedList shows={displayWatched} onSelect={handleAnimeSelect} />
      ) : activeTab === 'watched' && watchedShows.length > 0 ? (
        <div className="flex h-40 flex-col items-center justify-center rounded-inner border border-dashed border-edge bg-surface-1">
          <p className="text-fg-muted">No shows match "{search}" here.</p>
        </div>
      ) : activeTab !== 'watched' && displaySeries.length > 0 ? (
        <div className="flex flex-col gap-3">
          {displaySeries.map(item => (
            <SeriesCard
              key={item.series.seriesId}
              series={item.series}
              media={allAnimeDict}
              libraryEntries={item.entries}
              logs={logs}
              onAnimeSelect={handleAnimeSelect}
            />
          ))}
        </div>
      ) : hasSearchMiss ? (
        <div className="flex h-40 flex-col items-center justify-center rounded-inner border border-dashed border-edge bg-surface-1">
          <p className="text-fg-muted">No series match "{search}" here.</p>
        </div>
      ) : scheduleError && library.length > 0 && groupedSeries.length === 0 ? (
        // The library has entries but none could be resolved and the schedule
        // fetch failed — never dress that failure up as an empty library.
        <ErrorState title="Failed to load your library." detail={scheduleError} onRetry={retrySchedule} />
      ) : (
        <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-edge bg-surface-1 py-24 text-center px-6">
          <BookmarkIcon className="mb-4 h-12 w-12 text-edge-strong" />
          <h3 className="text-xl font-bold text-fg">Nothing here yet</h3>
          <p className="mt-2 max-w-md text-fg-faint">
            Bookmark a show anywhere in the app and it lands in your library.
            Already tracking on MyAnimeList? Bring your whole history over.
          </p>
          <Button
            variant="primary"
            size="lg"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="mt-6"
          >
            <Upload className="h-4 w-4" />
            Import from MAL
          </Button>
        </div>
      )}

      {asAired && (
        <AsAiredDialog
          library={library}
          logs={logs}
          media={allAnimeDict}
          pendingCount={pendingCount}
          dates={asAired.dates}
          onClose={(undo) => {
            setAsAired(null);
            if (asAired.onDone) asAired.onDone(undo);
            else if (undo) toast.success('Season recaps updated', { action: { label: 'Undo', onClick: undo } });
          }}
        />
      )}
      {sortingShelves && (
        <ShelvesDialog
          shows={misfiled}
          onClose={(undo) => {
            setSortingShelves(false);
            if (undo) toast.success('Shows sorted', { action: { label: 'Undo', onClick: undo } });
          }}
        />
      )}
    </div>
  );
}
