import { useSeriesGraph } from '../series/useSeriesGraphs';

/**
 * Renders a card title as franchise + season when the show turns out to be one
 * season of something larger: the name leads, the season is the small line. A
 * show with no other season keeps its plain title. While the graph resolves
 * (or if it fails) the plain title stands in, so nothing ever renders empty.
 */
export function SeriesTitle({ showId, fallbackTitle }: { showId: number; fallbackTitle: string }) {
  const { data: graph } = useSeriesGraph(showId);

  const entry = graph?.entries.find((e) => e.id === showId);
  if (!graph || !entry) return <span className="line-clamp-2">{fallbackTitle}</span>;

  const onlySeason = !entry.isAttachment && graph.entries.filter((e) => !e.isAttachment).length === 1;
  if (onlySeason || entry.seasonLabel === graph.title || entry.seasonLabel === entry.title) {
    return <span className="line-clamp-2">{entry.title}</span>;
  }

  return (
    <span className="flex flex-col">
      <span className="line-clamp-2">{graph.title}</span>
      <span className="mt-1 line-clamp-1 text-xs font-medium text-fg-inverse/80">{entry.seasonLabel}</span>
    </span>
  );
}
