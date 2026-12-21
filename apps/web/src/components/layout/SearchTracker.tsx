import { useEffect } from 'react';
import { logEvent } from '@/lib/track';

/*
 * Every search box in the app, logged once the person stops typing (for the admin's activity log): the words,
 * the page, and which box. A search box is an input of type search, a searchbox, one inside role=search, or one
 * whose placeholder or label says it searches or filters. Passwords and other fields are never read.
 */
const SEARCHY = /tìm|tra cứu|lọc|search|filter/i;
function isSearchBox(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  if (el.type !== 'search' && el.type !== 'text') return false;
  if (el.type === 'search' || el.getAttribute('role') === 'searchbox' || el.closest('[role="search"]')) return true;
  return SEARCHY.test(`${el.placeholder} ${el.getAttribute('aria-label') ?? ''}`);
}
const boxName = (el: HTMLInputElement) => (el.getAttribute('aria-label') || el.placeholder || el.name || el.id || 'Ô tìm kiếm').trim().slice(0, 80);

export function SearchTracker() {
  useEffect(() => {
    const timers = new WeakMap<HTMLInputElement, number>();
    const last = new WeakMap<HTMLInputElement, string>();
    const send = (el: HTMLInputElement) => {
      const q = el.value.trim();
      // The admin pages are the admins' own work, not something to trace.
      if (q.length < 2 || q === last.get(el) || location.pathname.startsWith('/admin')) return;
      last.set(el, q);
      logEvent('search', { q: q.slice(0, 200), where: location.pathname.slice(0, 200), box: boxName(el) });
    };
    const onInput = (e: Event) => {
      const el = e.target;
      if (!isSearchBox(el)) return;
      window.clearTimeout(timers.get(el));
      timers.set(el, window.setTimeout(() => send(el), 1200));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && isSearchBox(e.target)) send(e.target);
    };
    document.addEventListener('input', onInput, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);
  return null;
}
