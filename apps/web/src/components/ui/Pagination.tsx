import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { clampPage, pageRange, pageWindow } from '@kaned/shared';
import { cn } from '@/lib/cn';
import './pagination.css';
import { Picker } from '@/components/ui/Picker';

const fmt = (n: number) => n.toLocaleString('vi-VN');

/** Scroll so the top of the results is just under the sticky header. */
export function scrollToResults(target: string | HTMLElement | null | undefined) {
  const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!el) return;
  const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 64;
  const top = el.getBoundingClientRect().top + window.scrollY - navH - 12;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (top < window.scrollY) window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
}

export interface PaginationProps {
  page: number;
  total: number;
  size: number;
  /** "Mỗi trang" choices; within the list API's limit. */
  sizes: readonly number[];
  /** What the list holds: "tài liệu", "giảng viên"… */
  unit: string;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
  /** Results element (or selector) to scroll back to after a change. */
  scrollTarget?: string | HTMLElement | null;
  className?: string;
  /** Tighter look for admin tables. */
  compact?: boolean;
}

/**
 * The one pager: "Hiển thị 1–24 / 50 tài liệu", first / previous / numbers with gaps / next / last, a page-size
 * select and "Đến trang". Shows the range and the select even with a single page; renders nothing for an empty list.
 * On phones it folds to "‹ 1/3 ›".
 */
export function Pagination({ page, total, size, sizes, unit, onPage, onSize, scrollTarget, className, compact }: PaginationProps) {
  const id = useId();
  const pages = Math.max(1, Math.ceil(total / size));
  const cur = clampPage(page, pages);
  const { from, to } = pageRange(cur, size, total);
  const [jump, setJump] = useState('');
  useEffect(() => setJump(''), [cur]);
  if (total <= 0) return null;

  const go = (p: number) => {
    const n = clampPage(p, pages);
    if (n !== cur) {
      onPage(n);
      scrollToResults(scrollTarget);
    }
  };
  const onJump = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const n = Number(jump);
    if (Number.isFinite(n) && jump.trim()) go(n);
    setJump('');
  };

  return (
    <nav className={cn('pgn', compact && 'pgn-compact', className)} aria-label="Phân trang">
      <p className="pgn-range" aria-live="polite">
        Hiển thị <b>{fmt(from)}–{fmt(to)}</b> / {fmt(total)} {unit}
      </p>
      {pages > 1 && (
        <div className="pgn-btns">
          <button type="button" className="pgn-btn pgn-edge" disabled={cur <= 1} onClick={() => go(1)} aria-label="Trang đầu">
            <ChevronsLeft className="ic ic-sm" />
          </button>
          <button type="button" className="pgn-btn" disabled={cur <= 1} onClick={() => go(cur - 1)} aria-label="Trang trước">
            <ChevronLeft className="ic ic-sm" />
          </button>
          {pageWindow(cur, pages).map((p, i) =>
            p === 'gap' ? (
              <span key={`g${i}`} className="pgn-gap" aria-hidden>
                …
              </span>
            ) : (
              <button key={p} type="button" className="pgn-btn pgn-num" aria-current={p === cur ? 'page' : undefined} aria-label={`Trang ${p}`} onClick={() => go(p)}>
                {p}
              </button>
            ),
          )}
          <span className="pgn-mini" aria-hidden>
            {cur}/{pages}
          </span>
          <button type="button" className="pgn-btn" disabled={cur >= pages} onClick={() => go(cur + 1)} aria-label="Trang sau">
            <ChevronRight className="ic ic-sm" />
          </button>
          <button type="button" className="pgn-btn pgn-edge" disabled={cur >= pages} onClick={() => go(pages)} aria-label="Trang cuối">
            <ChevronsRight className="ic ic-sm" />
          </button>
        </div>
      )}
      <div className="pgn-tools">
        <label className="pgn-size" htmlFor={`${id}-size`}>
          Mỗi trang
          <Picker
            id={`${id}-size`}
            className="select"
            value={size}
            onChange={(e) => {
              onSize(Number(e.target.value));
              scrollToResults(scrollTarget);
            }}
          >
            {sizes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Picker>
        </label>
        {pages > 1 && (
          <label className="pgn-jump" htmlFor={`${id}-jump`}>
            Đến trang
            <input
              id={`${id}-jump`}
              className="input"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder={String(cur)}
              value={jump}
              onChange={(e) => setJump(e.target.value.replace(/\D/g, '').slice(0, 5))}
              onKeyDown={onJump}
              aria-describedby={`${id}-of`}
            />
            <span id={`${id}-of`} className="sr-only">
              trên {pages} trang, nhấn Enter để chuyển
            </span>
          </label>
        )}
      </div>
    </nav>
  );
}
