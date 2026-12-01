import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface PickOption {
  value: string;
  label: string;
  /** Shown as a small count badge at the end of the row. */
  count?: number;
  /** Starts a new group with this heading. */
  group?: string;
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
}: {
  value: string;
  options: PickOption[];
  onChange: (value: string) => void;
  label: string;
  icon?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0];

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
        className={cn('dd-btn', value !== options[0]?.value && 'is-set')}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`${label}: ${current?.label ?? ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        <span className="dd-val">{current?.label}</span>
        {current?.count !== undefined && value !== options[0]?.value && <span className="dd-n">{current.count}</span>}
        <ChevronDown className="ic ic-sm dd-chev" />
      </button>
      {open && (
        <ul ref={list} id={`${id}-list`} className="dd-list" role="listbox" aria-label={label}>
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
                <span>{o.label}</span>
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
