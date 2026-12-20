import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Layers, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { Dropdown } from '@/components/ui/Dropdown';
import { cn } from '@/lib/cn';
import { DIFFICULTY_LABEL } from './Traits';
import { panelCount, toggleIn, type AdvancedFilters } from './subjectFilter';

/*
 * "Bộ lọc" beside the subjects search: how the search matches (Aa, ab),
 * difficulty and term. A popover under the button on wide screens, a bottom
 * sheet on phones (same Dropdown, restyled). Options apply as they are toggled.
 */

/** The status filter (single choice; 'all' = none) and "Có luyện đề", shown inside the panel. */
export interface StatusFilter {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ key: string; label: string; count: number }>;
  decks: { on: boolean; onChange: (on: boolean) => void; count: number };
}

export interface TermOption {
  key: number;
  label: string;
  hint?: string;
}

const DIFF_LEVELS = [1, 2, 3, 4, 5, 0];
const diffLabel = (k: number) => (k ? DIFFICULTY_LABEL[k]! : 'Chưa đánh giá');

export function SubjectFilterButton({
  value,
  onChange,
  status,
  terms,
  diffCounts,
  termCounts,
  resultCount,
}: {
  value: AdvancedFilters;
  status: StatusFilter;
  onChange: (next: AdvancedFilters) => void;
  terms: TermOption[];
  diffCounts: Map<number, number>;
  termCounts: Map<number, number>;
  resultCount: number;
}) {
  const n = panelCount(value) + (status.value !== 'all' ? 1 : 0) + (status.decks.on ? 1 : 0);
  return (
    <Dropdown
      className="sw-fpanel"
      width={360}
      trigger={(p) => (
        <button type="button" className={cn('btn btn-secondary btn-sm sw-fbtn', n > 0 && 'is-on')} {...p} aria-label={n ? `Bộ lọc, ${n} đang bật` : 'Bộ lọc'}>
          <SlidersHorizontal className="ic ic-sm" />
          <span className="sw-fbtn-l">Bộ lọc</span>
          {n > 0 && <span className="sw-fbtn-n">{n}</span>}
        </button>
      )}
    >
      <Panel value={value} onChange={onChange} status={status} terms={terms} diffCounts={diffCounts} termCounts={termCounts} resultCount={resultCount} />
    </Dropdown>
  );
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isSheet = () => window.matchMedia?.('(max-width: 560px)').matches;

function Panel({
  value,
  onChange,
  status,
  terms,
  diffCounts,
  termCounts,
  resultCount,
}: {
  value: AdvancedFilters;
  onChange: (next: AdvancedFilters) => void;
  status: StatusFilter;
  terms: TermOption[];
  diffCounts: Map<number, number>;
  termCounts: Map<number, number>;
  resultCount: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  // As a sheet on phones, focus moves in and stays in until it closes.
  useEffect(() => {
    if (!isSheet()) return;
    const back = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: reduced() });
    return () => back?.focus?.();
  }, []);
  const trap = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !isSheet()) return;
    const items = [...(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    if (!items.length) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const set = (patch: Partial<AdvancedFilters>) => onChange({ ...value, ...patch });

  return (
    <div className="sw-fp" ref={root} onKeyDown={trap} aria-label="Bộ lọc môn học" role="group">
      <div className="sw-fp-head">
        <b>Bộ lọc</b>
        <span className="sw-fp-grip" aria-hidden />
      </div>
      <div className="sw-fp-body">
        <section className="sw-fp-sec">
          <h4>Trạng thái</h4>
          <div className="sw-fp-chips" role="group" aria-label="Lọc theo trạng thái">
            {status.options.map((o) => {
              const on = status.value === o.key;
              return (
                <button key={o.key} type="button" className={cn('sw-fchip', on && 'is-on', !o.count && !on && 'is-zero')} aria-pressed={on} onClick={() => status.onChange(o.key)}>
                  <span className="sw-fchip-l">{o.label}</span>
                  <span className="sw-fchip-n">{o.count}</span>
                </button>
              );
            })}
            {status.decks.count > 0 && (
              <button type="button" className={cn('sw-fchip', status.decks.on && 'is-on')} aria-pressed={status.decks.on} onClick={() => status.decks.onChange(!status.decks.on)} title="Chỉ hiện môn có bộ luyện đề">
                <Layers className="ic ic-xs" aria-hidden />
                <span className="sw-fchip-l">Có luyện đề</span>
                <span className="sw-fchip-n">{status.decks.count}</span>
              </button>
            )}
          </div>
        </section>

        <section className="sw-fp-sec">
          <h4>Mức độ khó</h4>
          <div className="sw-fp-chips">
            {DIFF_LEVELS.map((k) => {
              const c = diffCounts.get(k) ?? 0;
              const on = value.difficulty.includes(k);
              return (
                <button key={k} type="button" className={cn('sw-fchip', on && 'is-on', !c && !on && 'is-zero')} aria-pressed={on} onClick={() => set({ difficulty: toggleIn(value.difficulty, k) })}>
                  {k > 0 ? (
                    <span className={cn('st-pips', `d${k}`)} aria-hidden>
                      {[1, 2, 3, 4, 5].map((i) => (
                        <i key={i} className={cn(i <= k && 'on')} />
                      ))}
                    </span>
                  ) : null}
                  <span className="sw-fchip-l">{diffLabel(k)}</span>
                  <span className="sw-fchip-n">{c}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="sw-fp-sec">
          <h4>Kỳ học</h4>
          <div className="sw-fp-chips">
            {terms.map((t) => {
              const c = termCounts.get(t.key) ?? 0;
              const on = value.terms.includes(t.key);
              return (
                <button key={t.key} type="button" className={cn('sw-fchip', on && 'is-on', !c && !on && 'is-zero')} aria-pressed={on} onClick={() => set({ terms: toggleIn(value.terms, t.key) })} title={t.hint ? `${t.label} - ${t.hint}` : t.label}>
                  <span className="sw-fchip-l">{t.label}</span>
                  {t.hint && <small className="sw-fchip-h">{t.hint}</small>}
                  <span className="sw-fchip-n">{c}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
      <div className="sw-fp-foot">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!panelCount(value) && status.value === 'all' && !status.decks.on}
          onClick={() => {
            onChange({ ...value, difficulty: [], terms: [] });
            status.onChange('all');
            status.decks.onChange(false);
          }}
        >
          <RotateCcw className="ic ic-xs" />
          Đặt lại bộ lọc
        </button>
        <button type="button" role="menuitem" className="btn btn-primary btn-sm">
          Xem {resultCount} môn
        </button>
      </div>
    </div>
  );
}

/** Removable chips for the advanced options that are on, under the status pills. */
export function SubjectFilterChips({ value, onChange, status, terms }: { value: AdvancedFilters; onChange: (next: AdvancedFilters) => void; status: StatusFilter; terms: TermOption[] }) {
  if (!panelCount(value) && status.value === 'all' && !status.decks.on) return null;
  const chip = (key: string, label: string, remove: () => void) => (
    <span key={key} className="chip">
      {label}
      <button type="button" onClick={remove} aria-label={`Bỏ ${label}`}>
        <X className="ic ic-xs" />
      </button>
    </span>
  );
  const termLabel = (k: number) => terms.find((t) => t.key === k)?.label ?? `Kỳ ${k}`;
  const statusLabel = status.options.find((o) => o.key === status.value)?.label;
  return (
    <div className="sw-achips" aria-label="Bộ lọc đang bật">
      {status.value !== 'all' && statusLabel && chip('st', statusLabel, () => status.onChange('all'))}
      {status.decks.on && chip('fc', 'Có luyện đề', () => status.decks.onChange(false))}
      {value.difficulty.map((k) => chip(`d${k}`, diffLabel(k), () => onChange({ ...value, difficulty: value.difficulty.filter((x) => x !== k) })))}
      {value.terms.map((k) => chip(`t${k}`, termLabel(k), () => onChange({ ...value, terms: value.terms.filter((x) => x !== k) })))}
      <button type="button" className="btn btn-ghost btn-sm sw-achips-reset" onClick={() => {
          onChange({ ...value, difficulty: [], terms: [] });
          status.onChange('all');
          status.decks.onChange(false);
        }}
      >
        Đặt lại bộ lọc
      </button>
    </div>
  );
}
