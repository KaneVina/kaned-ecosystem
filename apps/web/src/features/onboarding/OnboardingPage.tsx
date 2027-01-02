import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarDays, Check, CircleAlert, Copy, GraduationCap, Layers, Calculator, Mail, ShieldCheck, Vote, Contact, FileWarning } from 'lucide-react';
import { CONSENT_VERSION, readProgress, readToEnd, safeNextPath, type CurrentUserDto } from '@kaned/shared';
import { KMark } from '@/components/ui/KMark';
import { Wordmark } from '@/components/ui/Wordmark';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { http, setAccessToken, toApiError } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import { useAuth } from '@/providers/AuthProvider';
import { cn } from '@/lib/cn';
import { needsOnboarding, onboardingStepFor } from './guard';
import { ONBOARDING_EMAIL, STEP1, STEP2, STEP3, UI } from './copy';
import './onboarding.css';

const STEP_KEY = 'kaned.onboarding.step';
const NEXT_KEY = 'kaned.onboarding.next';
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const store = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v == null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, v);
    } catch {
      /* storage off: the step comes from the account */
    }
  },
};

/** Where the person goes once onboarding is done: the welcome form if school or major is missing, else where they were going. */
export function destinationAfter(user: CurrentUserDto, next: string | null) {
  const target = safeNextPath(next, '/app');
  if (!user.university || !user.majorId) return { to: '/welcome', state: { next: target === '/welcome' ? '/app' : target } };
  return { to: target === '/welcome' || target === '/onboarding' ? '/app' : target, state: undefined };
}

/**
 * Three steps a new account must go through, full screen, no way around: hello, the notes and privacy terms
 * (accept or decline), welcome. Reloading on step 2 comes back to step 2; accepting is never skipped.
 */
export function OnboardingPage() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const minStep = user ? onboardingStepFor(user) : 1;
  const [step, setStepRaw] = useState<1 | 2 | 3>(() => {
    // A reload comes back to the saved step, but never past step 2 without consent.
    if (minStep === 3) return 3;
    const saved = Number(store.get(STEP_KEY));
    return saved === 2 || saved === 3 ? 2 : 1;
  });
  const [dir, setDir] = useState<1 | -1>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const next = (location.state as { next?: string } | null)?.next;
    if (next) store.set(NEXT_KEY, next);
  }, [location.state]);

  const setStep = (s: 1 | 2 | 3) => {
    setDir(s > step ? 1 : -1);
    setError(null);
    setStepRaw(s);
    store.set(STEP_KEY, String(s));
  };
  // Consent accepted in another tab: move on; an account that lost consent (version bump) comes back to step 2.
  useEffect(() => {
    if (minStep === 3 && step < 3) setStepRaw(3);
    if (minStep < 3 && step === 3) setStepRaw(2);
  }, [minStep, step]);

  // Focus the heading of each step so screen readers announce it.
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const finish = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await http.post<{ user: CurrentUserDto }>('/auth/welcome-seen');
      const dest = destinationAfter(data.user, store.get(NEXT_KEY));
      store.set(STEP_KEY, null);
      store.set(NEXT_KEY, null);
      navigate(dest.to, { replace: true, state: dest.state });
      setUser(data.user);
    } catch (e) {
      setError(toApiError(e).message || UI.failed);
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await http.post<{ user: CurrentUserDto }>('/auth/consent', { version: CONSENT_VERSION });
      setUser(data.user);
      setStep(3);
    } catch (e) {
      const a = toApiError(e);
      // Fail closed: stay on step 2 with a retry.
      setError(a.code === 'CONSENT_STALE' ? UI.stale : a.status ? a.message : UI.failed);
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await http.post<{ deleted: boolean }>('/auth/consent/decline');
      store.set(STEP_KEY, null);
      store.set(NEXT_KEY, null);
      setAccessToken(null);
      queryClient.clear();
      await logout().catch(() => undefined);
      navigate('/login', { replace: true, state: data.deleted ? { notice: UI.deletedNotice } : undefined });
    } catch (e) {
      setError(toApiError(e).message || UI.failed);
      setBusy(false);
    }
  };

  // Focus stays inside the card: Tab wraps around, Escape does nothing (onboarding cannot be closed).
  const trap = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      return;
    }
    if (e.key !== 'Tab' || !card.current) return;
    const f = [...card.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0]!;
    const last = f[f.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  if (user && !needsOnboarding(user)) return <Navigate to="/app" replace />;

  return (
    <div className="ob" role="dialog" aria-modal="true" aria-labelledby="ob-h">
      <div className="ob-mesh" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <div className="ob-card" ref={card} onKeyDown={trap}>
        <header className="ob-head">
          <Wordmark />
          <ol className="ob-steps" aria-label={UI.stepOf(step)}>
            {[1, 2, 3].map((n) => (
              <li key={n} className={cn(n === step && 'is-on', n < step && 'is-done')} aria-current={n === step ? 'step' : undefined}>
                <span>{n < step ? <Check className="ic ic-xs" /> : n}</span>
              </li>
            ))}
          </ol>
          <span className="ob-step-l">{UI.stepOf(step)}</span>
        </header>
        <p className="sr-only" aria-live="polite">
          {UI.stepOf(step)}
        </p>

        <div key={step} className={cn('ob-body', dir > 0 ? 'from-right' : 'from-left')}>
          {step === 1 && <Step1 heading={heading} onNext={() => setStep(2)} />}
          {step === 2 && <Step2 heading={heading} busy={busy} error={error} onAccept={accept} onDecline={decline} />}
          {step === 3 && <Step3 heading={heading} busy={busy} error={error} onDone={finish} />}
        </div>
      </div>
    </div>
  );
}

function ErrorLine({ error, onRetry }: { error: string | null; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <p className="ob-err" role="alert">
      <CircleAlert className="ic ic-sm" />
      <span>{error}</span>
      {onRetry && (
        <button type="button" className="ob-link" onClick={onRetry}>
          {UI.retry}
        </button>
      )}
    </p>
  );
}

function Step1({ heading, onNext }: { heading: RefObject<HTMLHeadingElement>; onNext: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <div className="ob-scroll ob-s1">
        <span className="ob-badge ob-in" style={{ '--d': 0 } as CSSProperties}>
          <span className="ob-avatar" aria-hidden>
            <KMark size={26} />
          </span>
          {UI.author}
        </span>
        <h1 id="ob-h" ref={heading} tabIndex={-1} className="ob-title ob-in" style={{ '--d': 1 } as CSSProperties}>
          {STEP1.title}
        </h1>
        {STEP1.paragraphs.map((p, i) => (
          <p key={i} className="ob-p ob-in" style={{ '--d': i + 2 } as CSSProperties}>
            {p}
          </p>
        ))}
        <p className="ob-p ob-in" style={{ '--d': 5 } as CSSProperties}>
          {STEP1.emailLead}{' '}
          <span className="ob-email">
            <Mail className="ic ic-xs" />
            <a href={`mailto:${ONBOARDING_EMAIL}`}>{ONBOARDING_EMAIL}</a>
            <button
              type="button"
              className="ob-copy"
              aria-label={`${UI.copy} ${ONBOARDING_EMAIL}`}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(ONBOARDING_EMAIL);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                } catch {
                  /* clipboard blocked: the address stays selectable */
                }
              }}
            >
              {copied ? <Check className="ic ic-xs" /> : <Copy className="ic ic-xs" />}
              <span>{copied ? UI.copied : UI.copy}</span>
            </button>
          </span>
        </p>
        <p className="ob-p ob-closing ob-in" style={{ '--d': 6 } as CSSProperties}>
          {STEP1.closing}
        </p>
      </div>
      <footer className="ob-foot">
        <Button size="lg" iconEnd={<ArrowRight className="ic ic-sm" />} onClick={onNext}>
          {STEP1.button}
        </Button>
      </footer>
    </>
  );
}

function Step2({ heading, busy, error, onAccept, onDecline }: { heading: RefObject<HTMLHeadingElement>; busy: boolean; error: string | null; onAccept: () => void; onDecline: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(false);
  const [progress, setProgress] = useState(0);
  const [agree, setAgree] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const check = useCallback(() => {
    const el = box.current;
    if (!el) return;
    setProgress(readProgress(el));
    if (readToEnd(el)) setAtEnd(true);
  }, []);
  // Unlock at once if nothing scrolls; check again when the box or the fonts change size.
  useEffect(() => {
    check();
    const el = box.current;
    const ro = new ResizeObserver(check);
    if (el) {
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }
    window.addEventListener('resize', check);
    void document.fonts?.ready.then(check);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [check]);
  const icons = [FileWarning, ShieldCheck];
  return (
    <>
      <h1 id="ob-h" ref={heading} tabIndex={-1} className="ob-title ob-title-sm">
        {STEP2.title}
      </h1>
      <div className="ob-read" role="progressbar" aria-label="Đã đọc" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
        <i style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="ob-scroll ob-s2" ref={box} onScroll={check} tabIndex={0} aria-label={STEP2.title}>
        <div>
          {STEP2.sections.map((s, i) => {
            const Icon = icons[i] ?? ShieldCheck;
            return (
              <section key={s.heading} className="ob-sec">
                <h2>
                  <span className="ob-sec-ic">
                    <Icon className="ic ic-sm" />
                  </span>
                  {s.heading}
                </h2>
                {s.paragraphs.map((p, k) => (
                  <p key={k} className={cn('ob-p', p.startsWith('Lưu ý:') && 'ob-note')}>
                    {p}
                  </p>
                ))}
              </section>
            );
          })}
        </div>
      </div>
      <footer className="ob-foot ob-foot-2">
        <label className={cn('ob-check', !atEnd && 'is-locked')}>
          <input type="checkbox" checked={agree} disabled={!atEnd} onChange={(e) => setAgree(e.target.checked)} />
          <span>{STEP2.checkbox}</span>
        </label>
        {!atEnd && (
          <p className="ob-hint" aria-live="polite">
            {STEP2.lockedHint}
          </p>
        )}
        <ErrorLine error={error} onRetry={agree ? onAccept : undefined} />
        <div className="ob-foot-acts">
          {atEnd && (
            <button type="button" className="ob-link ob-decline" onClick={() => setConfirm(true)} disabled={busy}>
              {STEP2.decline}
            </button>
          )}
          <Button size="lg" loading={busy} disabled={!agree} iconEnd={<ArrowRight className="ic ic-sm" />} onClick={onAccept}>
            {STEP2.next}
          </Button>
        </div>
      </footer>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        size="sm"
        title={STEP2.declineConfirmTitle}
        description={STEP2.declineConfirmBody}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {STEP2.declineCancel}
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                setConfirm(false);
                onDecline();
              }}
            >
              {STEP2.declineConfirm}
            </Button>
          </>
        }
      />
    </>
  );
}

const TILE_ICONS = [BookOpen, Layers, Calculator, CalendarDays, Contact, Vote];

function Confetti() {
  const pieces = useRef(
    Array.from({ length: 36 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.6,
      dur: 1.6 + Math.random() * 1.2,
      rot: Math.random() * 360,
      hue: ['#4f6ef7', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444'][i % 5],
    })),
  );
  if (reduced()) return null;
  return (
    <div className="ob-confetti" aria-hidden>
      {pieces.current.map((p, i) => (
        <i key={i} style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, background: p.hue, transform: `rotate(${p.rot}deg)` }} />
      ))}
    </div>
  );
}

function Step3({ heading, busy, error, onDone }: { heading: RefObject<HTMLHeadingElement>; busy: boolean; error: string | null; onDone: () => void }) {
  return (
    <>
      <Confetti />
      <div className="ob-scroll ob-s3">
        <span className="ob-kicker ob-in" style={{ '--d': 0 } as CSSProperties}>
          <GraduationCap className="ic ic-sm" />
          {STEP3.title}
        </span>
        <h1 id="ob-h" ref={heading} tabIndex={-1} className="ob-title ob-grad ob-in" style={{ '--d': 1 } as CSSProperties}>
          {STEP3.heading}
        </h1>
        {STEP3.paragraphs.map((p, i) => (
          <p key={i} className="ob-p ob-in" style={{ '--d': i + 2 } as CSSProperties}>
            {p}
          </p>
        ))}
        <ul className="ob-tiles ob-in" style={{ '--d': 5 } as CSSProperties} aria-label="Tính năng">
          {STEP3.tiles.map((t, i) => {
            const Icon = TILE_ICONS[i] ?? BookOpen;
            return (
              <li key={t}>
                <Icon className="ic ic-sm" />
                <span>{t}</span>
              </li>
            );
          })}
        </ul>
        <p className="ob-p ob-in" style={{ '--d': 6 } as CSSProperties}>
          <b>{STEP3.closing}</b>
        </p>
      </div>
      <footer className="ob-foot">
        <ErrorLine error={error} onRetry={onDone} />
        <Button size="lg" loading={busy} iconEnd={<ArrowRight className="ic ic-sm" />} onClick={onDone}>
          {STEP3.button}
        </Button>
      </footer>
    </>
  );
}
