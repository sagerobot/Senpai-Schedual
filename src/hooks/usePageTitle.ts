import { useEffect } from 'react';

const SITE = 'Senpai Schedule';
/** The static title in index.html, which is also the schedule's own. */
const HOME_TITLE = typeof document === 'undefined' ? SITE : document.title || SITE;

/**
 * Name the browser tab. `''` is the home title; `null` leaves the tab alone,
 * for a layer that knows another one is naming it.
 */
export function usePageTitle(title: string | null): void {
  useEffect(() => {
    if (title === null) return;
    document.title = title === '' ? HOME_TITLE : `${title} · ${SITE}`;
  }, [title]);
}
