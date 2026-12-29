import { useEffect } from 'react';

/*
 * On phones an admin table reads as a list of cards (styles/admin-phone.css): the first column is the card's title,
 * the others are lines under it with the column's name in front. The names stand only in the table's head, so they are
 * copied onto the cells here, once for every table, and again whenever rows change.
 */
export const PHONE = '(max-width: 760px)';

type Part = 'check' | 'menu' | 'mark' | 'main' | 'meta' | 'full';

const put = (el: HTMLElement, key: string, value: string | null) => {
  if (value === null) {
    if (key in el.dataset) delete el.dataset[key];
  } else if (el.dataset[key] !== value) el.dataset[key] = value;
};

export function labelTable(table: HTMLTableElement) {
  const heads = [...(table.tHead?.rows[0]?.cells ?? [])].map((th) => ({ text: (th.textContent ?? '').trim(), check: th.classList.contains('w-check'), menu: th.classList.contains('w-menu') || th.getAttribute('aria-label') === 'Thao tác' }));
  const main = heads.findIndex((h) => h.text && !h.check && !h.menu);
  for (const body of table.tBodies)
    for (const row of body.rows)
      [...row.cells].forEach((cell, i) => {
        const h = heads[i];
        const part: Part = !h || cell.colSpan > 1 ? 'full' : h.check ? 'check' : h.menu ? 'menu' : i === main ? 'main' : h.text ? 'meta' : 'mark';
        put(cell, 'cell', part);
        if (part !== 'meta') return;
        const text = (cell.textContent ?? '').trim();
        put(cell, 'th', h!.text);
        // A dash says nothing on a card; a cell of two lines or a coloured label says what it is by itself.
        put(cell, 'empty', (text === '' || text === '—') && !cell.querySelector('a, button, input, img, svg, .skel') ? '' : null);
        put(cell, 'wide', cell.querySelector('.cell, .cell-title, .cell-sub, ul, p') ? '' : null);
      });
  // The lines under a title start where its text starts, past the picture in front of it.
  const lead = table.querySelector<HTMLElement>('td[data-cell="main"] > .cell > :first-child:not(:last-child)');
  const inset = lead?.offsetWidth ? `${Math.round(lead.offsetWidth) + 12}px` : '0px';
  if (table.style.getPropertyValue('--in') !== inset) table.style.setProperty('--in', inset);
}

/** Tabs that do not fit are a strip to swipe: the open one is brought into sight, also on arriving by a link to it. */
function showOpenTab(strip: HTMLElement) {
  const tabs = [...strip.querySelectorAll<HTMLElement>('[role="tab"]')];
  const at = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
  if (at < 0 || strip.dataset.at === String(at)) return;
  strip.dataset.at = String(at);
  const tab = tabs[at]!;
  strip.scrollLeft = tab.offsetLeft - strip.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
}

export function usePhoneTables() {
  useEffect(() => {
    const phone = window.matchMedia(PHONE);
    const all = () => {
      document.querySelectorAll<HTMLTableElement>('table.adm-table').forEach(labelTable);
      document.querySelectorAll<HTMLElement>('.adm-tabs').forEach(showOpenTab);
    };
    const seen = new MutationObserver(all);
    const sync = () => {
      seen.disconnect();
      if (!phone.matches) return;
      all();
      // The side panels are drawn at the end of the body, outside the admin's own element.
      seen.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-selected'] });
    };
    sync();
    phone.addEventListener('change', sync);
    return () => {
      seen.disconnect();
      phone.removeEventListener('change', sync);
    };
  }, []);
}
