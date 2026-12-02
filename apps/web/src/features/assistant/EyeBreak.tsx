import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AlarmClock, Eye, RotateCcw, X, Zap } from 'lucide-react';
import { cn } from '@/lib/cn';
import { KaiBot } from './KaiBot';
import { forks, jag, reducedMotion, rnd, strike, type Pt } from './bolt';
import { http } from '@/lib/api';
import { EYE_MAX, EYE_MIN, EYE_PRESETS, SNOOZE_MIN, clock, eyeStore, limitMs } from './eyeBreak';

const useEye = () => useSyncExternalStore(eyeStore.subscribe, eyeStore.get);
const REST_S = 20;

/* ─────────────── the countdown on the ring behind Kai ─────────────── */

/** Shown only while the ring behind Kai lights up (hover, focus, a zap). */
export function EyeRing() {
  const { cfg, focusMs } = useEye();
  if (!cfg.on) return null;
  const total = limitMs(cfg);
  const left = Math.max(0, total - focusMs);
  const frac = left / total;
  // Same circle as the dashed ring behind Kai, so the ring itself fills in as the clock.
  const R = 32;
  const C = 2 * Math.PI * R;
  const soon = left <= 60_000;
  return (
    <>
      <svg className={cn('kai-eye-ring', soon && 'is-soon')} viewBox="0 0 66 66" aria-hidden style={{ '--c': C, '--off': C * (1 - frac) } as CSSProperties}>
        <defs>
          <linearGradient id="kai-eye-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7FE3FF" />
            <stop offset="1" stopColor="#2F6BFF" />
          </linearGradient>
        </defs>
        <circle className="kai-eye-arc" cx="33" cy="33" r={R} strokeDasharray={C} transform="rotate(-90 33 33)" />
      </svg>
      <span className={cn('kai-eye-bubble', soon && 'is-soon')} aria-hidden>
        {soon ? (
          <b>Sắp tới giờ nghỉ mắt rồi, chuẩn bị nhé!</b>
        ) : (
          <>
            <b>Còn {Math.ceil(left / 60_000)} phút nữa là nghỉ mắt</b>
            <small>{focusMs < 60_000 ? 'Bạn vừa bắt đầu phiên học mới.' : `Bạn đã học liên tục ${Math.floor(focusMs / 60_000)} phút.`}</small>
          </>
        )}
      </span>
    </>
  );
}

/* ─────────────── settings, inside Kai's panel ─────────────── */

export function EyeSheet({ onClose, onPreview }: { onClose: () => void; onPreview: () => void }) {
  const { cfg, focusMs } = useEye();
  const [custom, setCustom] = useState(String(cfg.minutes));
  useEffect(() => setCustom(String(cfg.minutes)), [cfg.minutes]);
  const left = Math.max(0, limitMs(cfg) - focusMs);
  const commit = () => {
    const n = Number(custom);
    if (Number.isFinite(n) && n > 0) eyeStore.setCfg({ minutes: n });
    else setCustom(String(cfg.minutes));
  };
  return (
    <div className="kai-sheet" role="dialog" aria-label="Nhắc nghỉ mắt">
      <div className="kai-sheet-card">
        <header>
          <span className="kai-sheet-ic is-eye"><Eye className="ic" /></span>
          <div><b>Nhắc nghỉ mắt</b><small>Nhắc nghỉ mắt sau một khoảng thời gian học liên tục</small></div>
          <button type="button" className="kai-hb" onClick={onClose} aria-label="Đóng"><X className="ic ic-sm" /></button>
        </header>

        <label className="eye-switch">
          <span><b>Bật nhắc nghỉ</b><small>Rời Kaned từ 5 phút trở lên, bộ đếm sẽ chạy lại.</small></span>
          <input type="checkbox" role="switch" checked={cfg.on} onChange={(e) => eyeStore.setCfg({ on: e.target.checked })} />
          <i aria-hidden />
        </label>

        <div className={cn('eye-set', !cfg.on && 'is-off')}>
          <b className="eye-set-label">Nhắc sau mỗi</b>
          <div className="eye-chips" role="radiogroup" aria-label="Thời gian nhắc">
            {EYE_PRESETS.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={cfg.minutes === m} className={cn('eye-chip', cfg.minutes === m && 'is-on')} disabled={!cfg.on} onClick={() => eyeStore.setCfg({ minutes: m })}>
                {m} phút
              </button>
            ))}
          </div>
          <label className="eye-custom">
            Hoặc tự đặt
            <input type="number" inputMode="numeric" min={EYE_MIN} max={EYE_MAX} value={custom} disabled={!cfg.on} onChange={(e) => setCustom(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
            phút
          </label>
        </div>

        {cfg.on && (
          <p className="eye-status">
            <AlarmClock className="ic ic-xs" />
            <span>Đã học liên tục <b>{Math.floor(focusMs / 60_000)} phút</b>, nhắc sau <b>{clock(left)}</b></span>
          </p>
        )}

        <div className="kai-sheet-btns">
          <button type="button" className="btn btn-secondary" onClick={() => eyeStore.rested()} disabled={!cfg.on}><RotateCcw className="ic ic-sm" />Đếm lại</button>
          <button type="button" className="btn btn-secondary" onClick={onPreview}><Zap className="ic ic-sm" />Xem thử</button>
          <button type="button" className="btn btn-primary" onClick={onClose}>Xong</button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────── the reminder: Kai throws lightning across the screen ─────────────── */

type Phase = 'ask' | 'rest' | 'done';

export function EyeStorm({ onZap }: { onZap?: () => void }) {
  const { due, cfg } = useEye();
  if (!due) return null;
  return createPortal(<Storm minutes={cfg.minutes} onZap={onZap} />, document.body);
}

function Storm({ minutes, onZap }: { minutes: number; onZap?: () => void }) {
  const [phase, setPhase] = useState<Phase>('ask');
  const [left, setLeft] = useState(REST_S);
  const [leaving, setLeaving] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const g = useRef<SVGGElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const alive = useRef(true);
  const phaseRef = useRef<Phase>('ask');
  phaseRef.current = phase;

  /** One bolt from a to b, with a flash of the whole screen. */
  const bolt = useCallback((a: Pt, b: Pt, power = 1) => {
    if (!g.current || !alive.current) return;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const mid: Pt[] = [0.22, 0.45, 0.7].map((t) => [a[0] + dx * t + rnd(-1, 1) * 60 * power, a[1] + dy * t + rnd(-1, 1) * 60 * power]);
    const main = jag([a, ...mid, b], 0.2, 4);
    void strike(g.current, main, {
      run: 620 + 160 * power,
      branches: forks(main, Math.round(2 + power * 2), 90 + 70 * power),
      widths: { glow: 9 * power, core: 2.6 * power, hot: 1.1 * power },
      filter: 'url(#eye-blur)',
    });
    flash.current?.animate(
      [{ opacity: 0 }, { opacity: 0.55 * power, offset: 0.08 }, { opacity: 0.1, offset: 0.2 }, { opacity: 0.35 * power, offset: 0.3 }, { opacity: 0 }],
      { duration: 700, easing: 'ease-out' },
    );
  }, []);

  // The barrage on arrival, then a distant strike now and then while asking.
  useEffect(() => {
    alive.current = true;
    const s = svg.current;
    const W = window.innerWidth;
    const H = window.innerHeight;
    s?.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const timers: number[] = [];
    const later = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms));
    if (!reducedMotion()) {
      const l = document.querySelector('.kai-launcher')?.getBoundingClientRect();
      const kai: Pt = l && l.width ? [l.left + l.width / 2, l.top + l.height * 0.3] : [W - 50, H - 70];
      const targets: Pt[] = [
        [W * rnd(0.05, 0.2), H * rnd(0.05, 0.25)],
        [W * rnd(0.4, 0.6), -10],
        [-10, H * rnd(0.4, 0.7)],
        [W * rnd(0.75, 0.95), H * rnd(0.02, 0.15)],
        [W * rnd(0.2, 0.4), H + 10],
      ];
      onZap?.();
      targets.forEach((t, i) => later(120 + i * 210, () => bolt(kai, t, 1.15)));
      later(1250, () => bolt([W * rnd(0.15, 0.45), -10], [W * rnd(0.3, 0.6), H * 0.95], 1.3));
      later(1450, () => bolt([W * rnd(0.55, 0.9), -10], [W * rnd(0.5, 0.8), H * 0.9], 1.1));
      later(1700, () => card.current?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 360 }));
      const ambient = () => {
        later(rnd(3800, 6500), () => {
          if (!alive.current) return;
          if (phaseRef.current !== 'ask') return ambient();
          const x = Math.random() < 0.5 ? rnd(0.02, 0.22) : rnd(0.78, 0.98);
          bolt([W * x, -10], [W * (x + rnd(-0.1, 0.1)), H * rnd(0.45, 0.8)], 0.6);
          ambient();
        });
      };
      ambient();
    }
    later(400, () => primary.current?.focus({ preventScroll: true }));
    return () => {
      alive.current = false;
      timers.forEach(clearTimeout);
    };
  }, [bolt, onZap]);

  // The 20-second rest.
  useEffect(() => {
    if (phase !== 'rest') return;
    const t0 = Date.now();
    const id = window.setInterval(() => {
      const s = REST_S - Math.floor((Date.now() - t0) / 1000);
      setLeft(Math.max(0, s));
      if (s <= 0) {
        clearInterval(id);
        setPhase('done');
      }
    }, 250);
    return () => clearInterval(id);
  }, [phase]);

  const leave = (then: () => void) => {
    setLeaving(true);
    setTimeout(then, 320);
  };
  const snooze = () => {
    logEye('snoozed');
    leave(() => eyeStore.snooze());
  };
  const finish = () => {
    logEye('rested');
    leave(() => eyeStore.rested());
  };
  useEffect(() => logEye('shown'), []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (phase === 'done' ? finish() : snooze());
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const R = 54;
  const C = 2 * Math.PI * R;

  return (
    <div className={cn('eye-storm', leaving && 'is-leaving', `is-${phase}`)}>
      <div className="eye-veil" />
      <svg ref={svg} className="eye-bolts" aria-hidden preserveAspectRatio="none">
        <defs>
          <filter id="eye-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>
        <g ref={g} />
      </svg>
      <div ref={flash} className="eye-flash" aria-hidden />

      <div ref={card} className="eye-card" role="alertdialog" aria-modal="true" aria-labelledby="eye-title" aria-describedby="eye-desc">
        {phase === 'ask' && (
          <>
            <div className="eye-bot">
              <span className="eye-bot-ring" aria-hidden><i /><i /></span>
              <KaiBot mood="wave" size={92} zap />
            </div>
            <p className="eye-kicker"><Eye className="ic ic-xs" />Đã học liên tục {minutes} phút</p>
            <h2 id="eye-title">Cho mắt nghỉ một chút nhé!</h2>
            <p id="eye-desc" className="eye-lead">Thần Sấm đã thấy sự nỗ lực của bạn! Nhưng đừng mải mê mà quên cho đôi mắt nghỉ ngơi vài giây nhé.</p>
            <ul className="eye-rule" aria-label="Quy tắc 20-20-20">
              <li><b>{minutes}′</b><span>học liên tục thì nghỉ một lần</span></li>
              <li><b>20</b><span>giây nhìn ra xa</span></li>
              <li><b>6 m</b><span>khoảng cách nên nhìn tới</span></li>
            </ul>
            <div className="eye-btns">
              <button ref={primary} type="button" className="btn btn-primary eye-go" onClick={() => setPhase('rest')}>Nghỉ 20 giây ngay</button>
              <button type="button" className="btn btn-secondary" onClick={snooze}>Nhắc lại sau {SNOOZE_MIN} phút</button>
            </div>
          </>
        )}
        {phase === 'rest' && (
          <div className="eye-rest">
            <div className="eye-count">
              <svg viewBox="0 0 120 120" aria-hidden>
                <circle className="eye-count-track" cx="60" cy="60" r={R} />
                <circle className="eye-count-arc" cx="60" cy="60" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - left / REST_S)} transform="rotate(-90 60 60)" />
              </svg>
              <b aria-live="polite">{left}</b>
              <small>giây</small>
            </div>
            <h2 id="eye-title">Nhìn ra xa, thả lỏng mắt</h2>
            <p id="eye-desc" className="eye-lead">Nhìn một điểm cách khoảng 6 mét, chớp mắt chậm và hít thở theo vòng sáng.</p>
            <span className="eye-breath" aria-hidden />
            <button type="button" className="eye-skip" onClick={finish}>Bỏ qua</button>
          </div>
        )}
        {phase === 'done' && (
          <div className="eye-rest">
            <div className="eye-bot">
              <span className="eye-bot-ring" aria-hidden><i /><i /></span>
              <KaiBot mood="happy" size={92} zap />
            </div>
            <h2 id="eye-title">Mắt đã được thư giãn!</h2>
            <p id="eye-desc" className="eye-lead">Kai sẽ nhắc bạn lần nữa sau {minutes} phút học. Học tiếp thôi!</p>
            <div className="eye-btns">
              <button ref={(b) => b?.focus({ preventScroll: true })} type="button" className="btn btn-primary eye-go" onClick={finish}>Học tiếp</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Tells the server about a reminder so admins can see it; a failed send is dropped. */
let lastEye = '';
function logEye(kind: 'shown' | 'rested' | 'snoozed') {
  const key = `${kind}:${Math.floor(Date.now() / 3000)}`;
  if (key === lastEye) return;
  lastEye = key;
  void http.post('/activity/eye', { kind }).catch(() => undefined);
}
