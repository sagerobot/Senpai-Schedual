import { useEffect, useState } from 'react';

/**
 * The hero-card grid. A card needs about 290px for its pills, timeline and
 * buttons, and the sidebar plus page padding take ~350px of the window, so
 * these steps sit wider than Tailwind's defaults. `TIERS` mirrors the classes:
 * change both together.
 */
export const CARD_GRID_COLUMNS =
  'grid-cols-1 min-[900px]:grid-cols-2 min-[1280px]:grid-cols-3 min-[1640px]:grid-cols-4';

const TIERS = [
  { query: '(min-width: 1640px)', cols: 4 },
  { query: '(min-width: 1280px)', cols: 3 },
  { query: '(min-width: 900px)', cols: 2 },
];

const readColumns = () => TIERS.find((t) => window.matchMedia(t.query).matches)?.cols ?? 1;

/** Live column count of a `CARD_GRID_COLUMNS` grid. */
export function useCardColumns(): number {
  const [cols, setCols] = useState(readColumns);
  useEffect(() => {
    const queries = TIERS.map((t) => window.matchMedia(t.query));
    const update = () => setCols(readColumns());
    update();
    queries.forEach((mq) => mq.addEventListener('change', update));
    return () => queries.forEach((mq) => mq.removeEventListener('change', update));
  }, []);
  return cols;
}
