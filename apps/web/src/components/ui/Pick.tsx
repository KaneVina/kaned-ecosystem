import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import './pick.css';

export interface PickOption {
  value: string;
  label: string;
  /** Shown as a small count badge at the end of the row. */
  count?: number;
  /** Starts a new group with this heading. */
  group?: string;
  /** A small leading icon on the row (and on the button while chosen). */
  icon?: ReactNode;
  /** Muted text after the label, e.g. "3 môn". */
  hint?: string;
}

/**
 * A select that always opens downward, with counts as badges and the chosen row
 * checked. Keyboard: arrows move, Enter picks, Escape closes.
 */
export function Pick({
  value,
  options,
  onChange,
  label,
  icon,
  className,
  id: buttonId,
  floating,
  fit,
}: {
  value: string;
  options: PickOption[];
  onChange: (value: string) => void;
  label: string;
  icon?: ReactNode;
  className?: string;
  /** For a <label htmlFor>. */
  id?: string;
  /** Inside a scrolling panel (a sheet): the list floats over it instead of being cut off by it. */
  floating?: boolean;
  /** The button is as wide as the longest option (no stretching), so it does not jump when the choice changes. */
  fit?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0];
  const [place, setPlace] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);
  // Floating: placed under the button in viewport coordinates, kept there while anything scrolls.
  useEffect(() => {
    if (!open || !floating) return;
    const put = () => {
      const r = root.current?.querySelector('.dd-btn')?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 16;
      const above = r.top - 16;
      // Opens downward; only when the screen has no room below does it open above, so it is never cut off.
      if (below >= 200 || below >= above) setPlace({ top: r.bottom + 6, left: r.left, width: r.width, maxHeight: Math.min(340, Math.max(120, below)) });
      else setPlace({ bottom: window.innerHeight - r.top + 6, left: r.left, width: r.width, maxHeight: Math.min(340, above) });
    };
    put();
    window.addEventListener('scroll', put, true);
    window.addEventListener('resize', put);
    return () => {
      window.removeEventListener('scroll', put, true);
      window.removeEventListener('resize', put);
    };
  }, [open, floating]);

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    const close = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return setOpen(false);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      setActive((a) => Math.min(options.length - 1, Math.max(0, a + (e.key === 'ArrowDown' ? 1 : -1))));
    }
    if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault();
      pick(options[active]!.value);
    }
  };

  return (
    <div ref={root} className={cn('dd', open && 'is-open', className)} onKeyDown={onKey}>
      <button
        type="button"
        id={buttonId}
        className={cn('dd-btn', value !== options[0]?.value && 'is-set')}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`${label}: ${current?.label ?? ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        {icon ?? (current?.icon && <span className="dd-ic" aria-hidden>{current.icon}</span>)}
        {fit ? (
          <span className="dd-val is-fit">
            <span>{current?.label}</span>
            {options.map((o) => (
              <span key={o.value} aria-hidden>
                {o.label}
              </span>
            ))}
          </span>
        ) : (
          <span className="dd-val">{current?.label}</span>
        )}
        {current?.count !== undefined && value !== options[0]?.value && <span className="dd-n">{current.count}</span>}
        <ChevronDown className="ic ic-sm dd-chev" />
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          className={cn('dd-list', floating && 'is-floating')}
          role="listbox"
          aria-label={label}
          style={
            floating && place
              ? {
                  top: place.top ?? 'auto',
                  bottom: place.bottom ?? 'auto',
                  // Phones: the list takes the screen's width; wider screens: under the button, never past the edge.
                  ...(window.innerWidth < 560 ? { left: 8, right: 8, width: 'auto', minWidth: 0 } : { left: Math.min(place.left, window.innerWidth - Math.max(place.width, 220) - 8), minWidth: place.width }),
                  maxWidth: 'calc(100vw - 16px)',
                  maxHeight: place.maxHeight,
                }
              : undefined
          }
        >
          {options.map((o, i) => (
            <li key={o.value} role="presentation">
              {o.group && <p className="dd-group">{o.group}</p>}
              <button
                type="button"
                role="option"
                data-i={i}
                aria-selected={o.value === value}
                className={cn('dd-opt', i === active && 'is-active')}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o.value)}
              >
                {o.icon && <span className="dd-ic" aria-hidden>{o.icon}</span>}
                <span>
                  {o.label}
                  {o.hint && <small className="dd-hint">{o.hint}</small>}
                </span>
                {o.count !== undefined && <span className="dd-n">{o.count}</span>}
                {o.value === value && <Check className="ic ic-sm dd-check" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
