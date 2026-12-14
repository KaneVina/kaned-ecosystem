import { useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { pageTitle } from '@kaned/shared';

/** The entity name a detail page has loaded (document, subject, deck…), for the path it belongs to. */
let entity: { path: string; name: string } | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const snapshot = () => entity;
function setEntity(next: typeof entity) {
  entity = next;
  listeners.forEach((fn) => fn());
}

/** Detail pages: put the loaded name in the tab title. Pass nothing while loading or on an error. */
export function useEntityTitle(name: string | null | undefined) {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!name) return;
    setEntity({ path: pathname, name });
    return () => {
      if (entity?.path === pathname) setEntity(null);
    };
  }, [name, pathname]);
}

/**
 * The one place the tab title is set: "<Page> · Kaned" from the route, with the entity name on detail pages, and
 * "Kaned Ecosystem" elsewhere. The unread count prefix (useTabBadge) watches the title and stays in front.
 */
export function usePageTitle() {
  const { pathname } = useLocation();
  const current = useSyncExternalStore(subscribe, snapshot);
  useEffect(() => {
    const next = pageTitle(pathname, current?.path === pathname ? current.name : null);
    const prefix = /^\(\d+\+?\)\s/.exec(document.title)?.[0] ?? '';
    if (document.title !== prefix + next) document.title = prefix + next;
  }, [pathname, current]);
}
