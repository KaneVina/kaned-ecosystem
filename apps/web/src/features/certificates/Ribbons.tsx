import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { RibbonDto } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { TAB_COLORS, subjectTone } from '@/components/paper/profiles';
import { cn } from '@/lib/cn';
import { useScrollLock } from '@/lib/scrollLock';
import { useRibbons } from './api';
import './ribbons.css';

/* ── One ribbon ─────────────────────────────────────────────────── */

const W = 66;
const H = 24;
const TONES = Object.values(TAB_COLORS).map((t) => t.c);

function hash(s: string) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function starPath(cx: number, cy: number, R: number) {
  const r = R * 0.42;
  return (
    Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const d = i % 2 ? r : R;
      return `${i ? 'L' : 'M'}${(cx + d * Math.cos(a)).toFixed(2)} ${(cy + d * Math.sin(a)).toFixed(2)}`;
    }).join('') + 'Z'
  );
}

/** Every subject gets its own stripe pattern; the field says the kind: ivory = completion, navy and gold = expert. */
export function Ribbon({ r, stars = false }: { r: RibbonDto; stars?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const expert = Boolean(r.expertAt);
  const h = hash(r.subjectCode);
  const a = subjectTone(r.subjectCode).c;
  let b = TONES[h % TONES.length];
  if (b === a) b = TONES[(h + 3) % TONES.length];
  const pattern = (h >>> 4) % 3;
  const field = expert ? '#18245A' : '#EFE3C2';
  const edge = expert ? '#D9B24C' : '#1E2C6E';
  const edgeLine = expert ? '#7A5B16' : '#C9A13B';
  const n = expert ? Math.max(1, Math.min(5, r.stars)) : 0;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={`sh${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={expert ? 0.22 : 0.45} />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity={expert ? 0.35 : 0.18} />
        </linearGradient>
        <pattern id={`tx${uid}`} width="1.6" height={H} patternUnits="userSpaceOnUse">
          <rect width=".55" height={H} fill="#000" opacity={expert ? 0.12 : 0.07} />
        </pattern>
      </defs>
      <rect width={W} height={H} fill={field} />
      {pattern === 0 && (
        <>
          <rect x="29" width="8" height={H} fill={a} />
          <rect x="25.6" width="1.8" height={H} fill={b} />
          <rect x="38.6" width="1.8" height={H} fill={b} />
        </>
      )}
      {pattern === 1 && (
        <>
          <rect x="22.5" width="3.5" height={H} fill={a} />
          <rect x="31.25" width="3.5" height={H} fill={b} />
          <rect x="40" width="3.5" height={H} fill={a} />
        </>
      )}
      {pattern === 2 && (
        <>
          <rect x="16" width="6" height={H} fill={a} />
          <rect x="44" width="6" height={H} fill={a} />
          <rect x="31.5" width="3" height={H} fill={b} />
        </>
      )}
      <rect width="5" height={H} fill={edge} />
      <rect x={W - 5} width="5" height={H} fill={edge} />
      <rect x="5" width="1.2" height={H} fill={edgeLine} />
      <rect x={W - 6.2} width="1.2" height={H} fill={edgeLine} />
      <rect width={W} height={H} fill={`url(#tx${uid})`} />
      <rect width={W} height={H} fill={`url(#sh${uid})`} />
      {stars &&
        Array.from({ length: n }, (_, i) => {
          const gap = n > 3 ? 9.5 : 11;
          const cx = W / 2 + (i - (n - 1) / 2) * gap;
          return <path key={i} d={starPath(cx, H / 2 + 0.4, 4.6)} fill="#F8D877" stroke="#6B4E0E" strokeWidth=".45" />;
        })}
    </svg>
  );
}

/* ── The rack ───────────────────────────────────────────────────── */

type Size = 'xs' | 'sm' | 'lg';
const COLS: Record<Size, number> = { xs: 4, sm: 5, lg: 4 };

/** Rows of a ribbon bar: full rows below, the leftover (highest ranked) row on top and centred, as on a uniform. */
function toRows<T>(items: T[], cols: number): T[][] {
  const rem = items.length % cols;
  const rows: T[][] = rem ? [items.slice(0, rem)] : [];
  for (let i = rem; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return rows;
}

const kindText = (r: RibbonDto) => (r.expertAt ? 'Chứng chỉ chuyên gia' : 'Giấy chứng nhận hoàn thành');

export function RibbonRack({
  ribbons,
  size,
  onOpen,
  active,
  onPick,
}: {
  ribbons: RibbonDto[];
  size: Size;
  onOpen?: () => void;
  active?: string | null;
  onPick?: (r: RibbonDto | null, el: HTMLElement | null) => void;
}) {
  const rows = toRows(ribbons, COLS[size]);
  const experts = ribbons.filter((r) => r.expertAt).length;
  const label = `Bảng danh vọng: ${experts} chứng chỉ chuyên gia, ${ribbons.length - experts} giấy chứng nhận`;
  let i = 0;
  const body = rows.map((row, ri) => (
    <span key={ri} className="rk-row">
      {row.map((r) => {
        const idx = i++;
        return onPick ? (
          <button
            key={r.subjectCode}
            type="button"
            className={cn('rk-cell', active === r.subjectCode && 'is-on')}
            style={{ ['--i' as string]: idx }}
            aria-label={`${r.subjectCode} – ${r.subjectName}: ${kindText(r)}`}
            onMouseEnter={(e) => onPick(r, e.currentTarget)}
            onFocus={(e) => onPick(r, e.currentTarget)}
            // A tap fires focus then click; both just select (tap the plaque to clear).
            onClick={(e) => onPick(r, e.currentTarget)}
          >
            <Ribbon r={r} stars />
          </button>
        ) : (
          <span key={r.subjectCode} className="rk-cell">
            <Ribbon r={r} />
          </span>
        );
      })}
    </span>
  ));
  if (onPick) return <div className={cn('rk', `rk-${size}`)}>{body}</div>;
  return (
    <button type="button" className={cn('rk', `rk-${size}`)} onClick={onOpen} title={`${label}. Bấm để xem`} aria-label={label}>
      {body}
    </button>
  );
}

/* ── Hall of fame ───────────────────────────────────────────────── */

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function HallOfFame({ name, avatarUrl, ribbons, onClose }: { name: string; avatarUrl: string | null; ribbons: RibbonDto[]; onClose: () => void }) {
  const [pick, setPick] = useState<{ r: RibbonDto; x: number; y: number; ax: number } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const plaque = useRef<HTMLDivElement>(null);
  useScrollLock(true);
  const close = () => {
    setLeaving(true);
    window.setTimeout(onClose, 220);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const experts = ribbons.filter((r) => r.expertAt).length;
  const onPick = (r: RibbonDto | null, el: HTMLElement | null) => {
    if (!r || !el || !plaque.current) return setPick(null);
    const p = plaque.current.getBoundingClientRect();
    const c = el.getBoundingClientRect();
    const x = c.left - p.left + c.width / 2;
    const half = (window.innerWidth < 560 ? 210 : 240) / 2 + 6;
    const tx = Math.min(Math.max(x, half), p.width - half);
    setPick({ r, x: tx, y: c.top - p.top, ax: x - tx });
  };
  const sample = useMemo(
    () => ({
      completion: { subjectCode: 'KND101', subjectName: '', completionAt: '', expertAt: null, stars: 0 } as RibbonDto,
      expert: { subjectCode: 'KND101', subjectName: '', completionAt: '', expertAt: 'x', stars: 3 } as RibbonDto,
    }),
    [],
  );

  return createPortal(
    <div className={cn('hof', leaving && 'is-leaving')} role="dialog" aria-modal="true" aria-labelledby="hof-title" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="hof-card">
        <button type="button" className="hof-x" onClick={close} aria-label="Đóng">
          <X className="ic" />
        </button>
        <header className="hof-head">
          <p className="hof-kicker">Bảng danh vọng</p>
          <div className="hof-who">
            <Avatar name={name} src={avatarUrl} size="md" />
            <h2 id="hof-title">{name}</h2>
          </div>
          <p className="hof-sum">
            <span>
              <b>{experts}</b> chứng chỉ chuyên gia
            </span>
            <span aria-hidden>·</span>
            <span>
              <b>{ribbons.length - experts}</b> giấy chứng nhận
            </span>
          </p>
        </header>

        <div className="hof-plaque" ref={plaque} onMouseLeave={() => setPick(null)} onClick={(e) => e.target === e.currentTarget && setPick(null)}>
          <RibbonRack ribbons={ribbons} size="lg" active={pick?.r.subjectCode ?? null} onPick={onPick} />
          {pick && (
            <div className="hof-tip" style={{ left: pick.x, top: pick.y, ['--ax' as string]: `${pick.ax}px` }} role="status">
              <p className="hof-tip-top">
                <b>{pick.r.subjectCode}</b>
                <span className={cn('hof-tip-kind', pick.r.expertAt && 'is-expert')}>{kindText(pick.r)}</span>
              </p>
              <p className="hof-tip-name">{pick.r.subjectName}</p>
              {pick.r.expertAt && (
                <p className="hof-tip-stars" aria-label={`${pick.r.stars} sao`}>
                  {'★'.repeat(pick.r.stars)}
                  <span>{'★'.repeat(5 - pick.r.stars)}</span>
                </p>
              )}
              <dl>
                {pick.r.completionAt && (
                  <div>
                    <dt>Hoàn thành luyện đề</dt>
                    <dd>{fmtDay(pick.r.completionAt)}</dd>
                  </div>
                )}
                {pick.r.expertAt && (
                  <div>
                    <dt>Đạt chuyên gia</dt>
                    <dd>{fmtDay(pick.r.expertAt)}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}
        </div>
        <p className="hof-hint">Rê chuột hoặc chạm vào từng ô để xem môn và chứng nhận.</p>

        <ul className="hof-legend">
          <li>
            <span className="hof-swatch">
              <Ribbon r={sample.completion} />
            </span>
            <span>
              <b>Giấy chứng nhận</b>
              <small>Hoàn thành khoá luyện đề của môn</small>
            </span>
          </li>
          <li>
            <span className="hof-swatch">
              <Ribbon r={sample.expert} stars />
            </span>
            <span>
              <b>Chứng chỉ chuyên gia</b>
              <small>Qua môn; số sao theo điểm tổng</small>
            </span>
          </li>
        </ul>
      </div>
    </div>,
    document.body,
  );
}

/* ── Placement ──────────────────────────────────────────────────── */

type Person = { id: string; name: string; avatarUrl: string | null };

/** Rack pinned to the bottom-right of an avatar (profile). */
export function RibbonPin({ user, children }: { user: Person; children: ReactNode }) {
  const { data } = useRibbons(user.id);
  const [open, setOpen] = useState(false);
  return (
    <span className="rk-pin">
      {children}
      {data && data.length > 0 && (
        <>
          <span className="rk-pin-at">
            <RibbonRack ribbons={data} size="xs" onOpen={() => setOpen(true)} />
          </span>
          {open && <HallOfFame name={user.name} avatarUrl={user.avatarUrl} ribbons={data} onClose={() => setOpen(false)} />}
        </>
      )}
    </span>
  );
}

/** Rack placed inline after a name (document page). */
export function RibbonInline({ user }: { user: Person }) {
  const { data } = useRibbons(user.id);
  const [open, setOpen] = useState(false);
  if (!data?.length) return null;
  return (
    <>
      <RibbonRack ribbons={data} size="sm" onOpen={() => setOpen(true)} />
      {open && <HallOfFame name={user.name} avatarUrl={user.avatarUrl} ribbons={data} onClose={() => setOpen(false)} />}
    </>
  );
}
