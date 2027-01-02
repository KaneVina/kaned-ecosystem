import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { K_BODY, K_LEG } from '@/components/ui/KMark';
import { noticesQuery } from './NoticeBoard';
import { urgencyOf } from './parts';

const PREFIX = /^\(\d+\+?\)\s/;

function badgeIcon(n: number) {
  const label = n > 9 ? '9+' : String(n);
  const size = label.length > 1 ? 13 : 15;
  // The badge is cut out of the tile instead of outlined in white; a white ring smears into a pale blob at 16 px.
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'>
<defs><mask id='m'><rect width='32' height='32' fill='#fff'/><circle cx='23' cy='9' r='11' fill='#000'/></mask></defs>
<rect width='32' height='32' rx='8' fill='#2448D8' mask='url(#m)'/>
<g mask='url(#m)'><g transform='translate(-2.2 2.6) scale(.5)'><path d='${K_LEG}' fill='#B4C5FF'/><path d='${K_BODY}' fill='#fff'/></g></g>
<circle cx='23' cy='9' r='9' fill='#F04438'/>
<text x='23' y='${size === 15 ? 13.4 : 12.6}' font-family='Verdana,sans-serif' font-size='${size === 15 ? 12 : 9.5}' font-weight='700' fill='#fff' text-anchor='middle'>${label}</text>
</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Unread, still-open academic notices show on the browser tab: "(2) Kaned …" in the title
 * and a red count on the icon, like mail and chat apps do.
 */
export function useTabBadge() {
  const { data } = useQuery({ ...noticesQuery, refetchOnWindowFocus: true });
  const unread = (data ?? []).filter((n) => !n.readAt && urgencyOf(n.deadline) !== 'past').length;

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const original = link?.getAttribute('href') ?? '';
    const tag = unread > 0 ? `(${unread > 99 ? '99+' : unread}) ` : '';
    const apply = () => {
      const base = document.title.replace(PREFIX, '');
      const next = tag + base;
      if (document.title !== next) document.title = next;
    };
    apply();
    if (link) link.href = unread > 0 ? badgeIcon(unread) : original;
    // Pages set their own titles later; keep the count in front of them.
    const titleEl = document.querySelector('title');
    const mo = titleEl ? new MutationObserver(apply) : null;
    if (titleEl && mo) mo.observe(titleEl, { childList: true, characterData: true, subtree: true });
    return () => {
      mo?.disconnect();
      document.title = document.title.replace(PREFIX, '');
      if (link) link.href = original;
    };
  }, [unread]);
}
