import { useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { Target } from './formats';
import { ACTION_ICON, HUE } from './look';
import { at, INNER, markPath, middleOf, OUTER, SIZE, slicePath } from './ringShape';
import './convert.css';

export type RingMood = 'ready' | 'busy' | 'done';

/**
 * The format ring: one slice for each thing the files can become, and in the middle the next thing to do. The slices
 * are a radio group (arrow keys go round); the middle is one button, whatever it says.
 */
export function Ring({ targets, picked, pointed, onPick, onPoint, mood = 'ready', progress = 0, label, children, className, still }: { targets: Target[]; picked: string | null; pointed?: string | null; onPick?: (t: Target) => void; onPoint?: (t: Target | null) => void; mood?: RingMood; progress?: number; label: string; children?: ReactNode; className?: string; still?: boolean }) {
  const id = useId();
  const box = useRef<SVGSVGElement>(null);
  const n = targets.length;
  const tight = n > 7;
  const go = (i: number) => {
    const t = targets[(i + n) % n]!;
    onPick?.(t);
    box.current?.querySelectorAll<SVGGElement>('[role=radio]')[(i + n) % n]?.focus();
  };
  const active = targets.findIndex((t) => t.id === picked);
  const LAP = 2 * Math.PI * (INNER - 7);
  return (
    <div className={cn('cvr', `is-${mood}`, n === 1 && 'is-one', className)}>
      <svg ref={box} viewBox={`0 0 ${SIZE} ${SIZE}`} role={onPick ? 'radiogroup' : undefined} aria-label={label} aria-hidden={onPick ? undefined : true}>
        <circle className="cvr-base" cx={SIZE / 2} cy={SIZE / 2} r={OUTER + 7} />
        {/* A new set of slices fans out again. */}
        <g key={targets.map((t) => t.id).join()} className={cn('cvr-fan', still && 'is-still')}>
          {targets.map((t, i) => {
            const mid = middleOf(i, n);
            // Long names at the two sides move in a little, off the coloured mark.
            const [x, y] = at((INNER + OUTER) / 2 + (n > 5 ? 6 : 0) - (t.label.length > 7 && !ACTION_ICON[t.id] ? 13 * Math.abs(Math.sin(mid)) : 0), mid);
            const [dx, dy] = [Math.sin(mid), -Math.cos(mid)];
            const Icon = ACTION_ICON[t.id];
            const on = t.id === picked;
            return (
              <g
                key={t.id}
                className={cn('cvr-s', on && 'is-on', pointed === t.id && 'is-over')}
                style={{ '--i': i, '--dx': dx.toFixed(3), '--dy': dy.toFixed(3), '--hue': HUE[t.id] ?? 'var(--brand)' } as CSSProperties}
                role={onPick ? 'radio' : undefined}
                aria-checked={onPick ? on : undefined}
                aria-label={onPick ? `${t.label}${t.sub ? `, ${t.sub}` : ''}. ${t.hint}` : undefined}
                tabIndex={onPick ? (on || (active < 0 && !i) ? 0 : -1) : undefined}
                onClick={() => onPick?.(t)}
                onPointerEnter={(e) => e.pointerType !== 'touch' && onPoint?.(t)}
                onPointerLeave={() => onPoint?.(null)}
                onFocus={() => onPoint?.(t)}
                onBlur={() => onPoint?.(null)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go(i + 1);
                  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go(i - 1);
                  else if (e.key === ' ' || e.key === 'Enter') onPick?.(t);
                  else return;
                  e.preventDefault();
                }}
              >
                <path className="cvr-shape" d={slicePath(i, n)} fillRule="evenodd" />
                {!Icon && n > 1 && <path className="cvr-mark" d={markPath(i, n)} />}
                <g className="cvr-text" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
                  {Icon && <Icon x={-10} y={t.sub || tight ? -27 : -23} width={20} height={20} strokeWidth={1.9} />}
                  <text className={cn('cvr-name', (tight || t.label.length > 8) && 'is-small')} y={Icon ? 12 : t.sub ? -1 : 6}>
                    {t.label}
                  </text>
                  {t.sub && (
                    <text className="cvr-sub" y={Icon ? 27 : 15}>
                      {t.sub}
                    </text>
                  )}
                </g>
              </g>
            );
          })}
        </g>
        <g className="cvr-lap" aria-hidden>
          <circle className="cvr-lap-bg" cx={SIZE / 2} cy={SIZE / 2} r={INNER - 7} />
          <circle className="cvr-lap-on" cx={SIZE / 2} cy={SIZE / 2} r={INNER - 7} strokeDasharray={LAP} strokeDashoffset={LAP * (1 - Math.min(1, Math.max(0, progress)))} transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`} id={`${id}lap`} />
        </g>
      </svg>
      <div className="cvr-mid">{children}</div>
    </div>
  );
}
