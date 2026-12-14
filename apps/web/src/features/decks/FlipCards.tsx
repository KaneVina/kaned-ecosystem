import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Check, Flame, RefreshCw, RotateCcw, Shuffle, Star, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { buzz } from '@/lib/haptics';
import { fmtInt } from '@/lib/format';
import { track } from './track';
import { useDeckCtx } from './context';
import { beep, LET, makePerm, qLabel, sfx } from './model';
import { Banner, FilterBar, Inline, Notes, QText, StudyAids, StudyEmpty, HintToggle, Frame, PaperCard, QuestionText, Solution } from './parts';
import type { StudyQuestion } from './model';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The card colours, in deal order: each card's band, and the cards waiting behind it. */
const SUITS = ['blue', 'violet', 'green', 'amber'] as const;
const suit = (i: number) => SUITS[((i % SUITS.length) + SUITS.length) % SUITS.length];

/** The coloured strip across the top of a card: question and chapter large, how often it was asked, and the star. */
function CardBand({ q, title, sub, marked, onMark }: { q: StudyQuestion; title: string; sub: string; marked: boolean; onMark: () => void }) {
  const terms = q.seen.map((t) => t.label);
  return (
    <div className="dk-fband">
      <div className="dk-fband-main">
        <span className="dk-fband-title">
          <b>{title}</b>
          {sub && <i>{sub}</i>}
        </span>
      </div>
      {/* One smooth S-curve from the tall part down to the strip, like the edge of a card tab. */}
      <svg className="dk-fband-curve" viewBox="0 0 48 74" preserveAspectRatio="none" aria-hidden>
        <path d="M0 0H48V46C26 46 24 74 0 74Z" />
      </svg>
      <div className="dk-fband-side">
        <span className={cn('dk-fband-seen', q.freq >= 3 && 'is-hot')} tabIndex={terms.length ? 0 : undefined} aria-label={q.freq ? `Đã ra đề ${q.freq} lần${terms.length ? `: ${terms.join(', ')}` : ''}` : 'Chưa ra đề'}>
          <small>Số lần ra đề</small>
          <b>
            {q.freq > 0 && <Flame className="ic ic-xs" />}
            {q.freq ? `${q.freq} lần` : 'Chưa ra'}
          </b>
          {terms.length > 0 && (
            <span className="dk-fband-pop" role="tooltip">
              {terms.map((l) => (
                <i key={l}>{l}</i>
              ))}
            </span>
          )}
        </span>
        <span className="dk-fband-sep" aria-hidden />
        <button type="button" className={cn('dk-fband-star', marked && 'is-on')} aria-pressed={marked} aria-label={marked ? 'Bỏ đánh dấu' : 'Đánh dấu'} onClick={onMark}>
          <Star className="ic ic-sm" />
        </button>
      </div>
    </div>
  );
}

/** Small tags that are not in the band: the paper, written, a variant, several answers. The exam codes show on hovering the count. */
function CardTags({ q }: { q: StudyQuestion }) {
  const tags = [
    q.paper != null && <span key="p" className="dk-tag is-paper">Đề {q.paper}</span>,
    q.written && <span key="w" className="dk-tag is-written">Tự luận</span>,
    q.parent && <span key="v" className="dk-tag is-var">Kiểu hỏi khác</span>,
    q.answers.length > 1 && <span key="m" className="dk-tag is-multi">{q.answers.length} đáp án</span>,
  ].filter(Boolean);
  return tags.length ? <div className="dk-ftags">{tags}</div> : null;
}

export function FlipCards() {
  const { deck, m, state, settings, flip: F, setFlip, startFlip, progress } = useDeckCtx();
  const [flipped, setFlipped] = useState(false);
  const [leaving, setLeaving] = useState<null | { ok: boolean; from: number }>(null);
  const drag = useRef<HTMLDivElement>(null);
  const id = F.ids[F.idx];
  const q = id ? m.QI.get(id) : undefined;

  const perm = useMemo(() => (q ? (F.perm[q.id] ?? makePerm(q, settings.shuf)) : []), [q, F.perm, settings.shuf]);
  useEffect(() => {
    if (q && !F.perm[q.id]) setFlip((s) => ({ ...s, perm: { ...s.perm, [q.id]: perm } }));
  }, [q, F.perm, perm, setFlip]);
  const shufRef = useRef(settings.shuf);
  useEffect(() => {
    if (shufRef.current === settings.shuf) return;
    shufRef.current = settings.shuf;
    setFlip((s) => ({ ...s, perm: {} }));
  }, [settings.shuf, setFlip]);

  /** Turns the card over, with its swoosh. */
  const turn = useCallback(() => {
    sfx('flip');
    setFlipped((f) => !f);
  }, []);

  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setFlipped(false);
    // Space flips the card in front of you, so it holds the focus.
    card.current?.focus({ preventScroll: true });
  }, [id]);

  // Auto flip: the front turns over by itself after the chosen seconds. Flipping by hand, or leaving, stops it.
  const autoFlip = settings.autoFlip && !flipped && !leaving && Boolean(q);
  useEffect(() => {
    if (!autoFlip) return;
    const t = window.setTimeout(() => {
      sfx('flip');
      setFlipped(true);
    }, Math.max(1, settings.autoFlipDelay) * 1000);
    return () => window.clearTimeout(t);
  }, [autoFlip, id, settings.autoFlipDelay]);

  const rate = useCallback(
    (ok: boolean, from = 0) => {
      if (!q || leaving) return;
      progress.record(q.id, ok, { streak: false });
      track(deck.id, 'answer', { q: q.id, ok, mode: 'flip' });
      if (settings.sound) beep(ok);
      buzz(ok ? 'ok' : 'bad');
      const finish = () => {
        setLeaving(null);
        setFlip((s) => ({ ...s, idx: s.idx + 1, know: ok ? [...s.know, q.id] : s.know, again: ok ? s.again : [...s.again, q.id] }));
      };
      if (reduced()) return finish();
      setLeaving({ ok, from });
      window.setTimeout(finish, 280);
    },
    [q, leaving, progress, settings.sound, setFlip],
  );

  // Swipe: drag sideways past 110px to answer; a tap flips.
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const turnRef = useRef(turn);
  turnRef.current = turn;
  useEffect(() => {
    const d = drag.current;
    if (!d) return;
    let x0: number | null = null;
    let dx = 0;
    let moved = false;
    let pid = -1;
    const hintL = d.querySelector<HTMLElement>('.dk-swipe.is-l');
    const hintR = d.querySelector<HTMLElement>('.dk-swipe.is-r');
    const reset = () => {
      d.style.transform = '';
      if (hintL) hintL.style.opacity = '0';
      if (hintR) hintR.style.opacity = '0';
    };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button,summary,details,a')) return;
      x0 = e.clientX;
      dx = 0;
      moved = false;
      pid = e.pointerId;
    };
    const move = (e: PointerEvent) => {
      if (x0 === null || e.pointerId !== pid) return;
      dx = e.clientX - x0;
      if (Math.abs(dx) > 8 && !moved) {
        moved = true;
        try {
          d.setPointerCapture(pid);
        } catch {
          /* pointer already gone */
        }
      }
      if (!moved) return;
      d.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
      const k = Math.min(1, Math.abs(dx) / 120);
      if (hintL) hintL.style.opacity = String(dx < 0 ? k : 0);
      if (hintR) hintR.style.opacity = String(dx > 0 ? k : 0);
    };
    const up = (e: PointerEvent) => {
      if (x0 === null) return;
      x0 = null;
      if (!moved) {
        if (!(e.target as HTMLElement).closest('button,summary,details,a')) turnRef.current();
        return;
      }
      if (Math.abs(dx) > 110) {
        const v = dx;
        reset();
        rateRef.current(v > 0, v);
      } else {
        d.style.transition = 'transform .3s var(--ease-out)';
        reset();
        window.setTimeout(() => (d.style.transition = ''), 320);
      }
    };
    const cancel = () => {
      x0 = null;
      reset();
    };
    d.addEventListener('pointerdown', down);
    d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up);
    d.addEventListener('pointercancel', cancel);
    return () => {
      d.removeEventListener('pointerdown', down);
      d.removeEventListener('pointermove', move);
      d.removeEventListener('pointerup', up);
      d.removeEventListener('pointercancel', cancel);
    };
  }, [id]);

  // A gentle 3D tilt that follows the mouse, with a sheen where the light would catch.
  const tilt = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = tilt.current;
    if (!t || reduced() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const r = t.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        t.style.setProperty('--ry', `${((x - 0.5) * 5).toFixed(2)}deg`);
        t.style.setProperty('--rx', `${((0.5 - y) * 4).toFixed(2)}deg`);
        t.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
        t.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
        t.classList.add('is-lit');
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(raf);
      t.style.setProperty('--ry', '0deg');
      t.style.setProperty('--rx', '0deg');
      t.classList.remove('is-lit');
    };
    t.addEventListener('pointermove', onMove);
    t.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      t.removeEventListener('pointermove', onMove);
      t.removeEventListener('pointerleave', onLeave);
    };
  }, [Boolean(q)]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!q) return;
      const t = e.target as HTMLElement;
      if (t.closest('input,select,textarea,[role="dialog"]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ' || e.key === 'Enter') {
        if ((t.tagName === 'BUTTON' && !t.closest('.dk-tabs')) || t.tagName === 'SUMMARY') return;
        e.preventDefault();
        turn();
      } else if (e.key === 'ArrowRight' || e.key === '2') {
        e.preventDefault();
        rate(true);
      } else if (e.key === 'ArrowLeft' || e.key === '1') {
        e.preventDefault();
        rate(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [q, rate, turn]);

  const header = F.custom ? (
    <Banner label={F.custom.label} exitLabel="Về toàn bộ thẻ" onExit={() => startFlip()} />
  ) : (
    <FilterBar compact={settings.look === 'minimal'} ch={F.ch} scope={F.scope} slice={F.slice} order={F.order} onChange={(o) => startFlip(o)} />
  );

  if (!F.ids.length) {
    return (
      <div className="dk-flip-wrap">
        {header}
        <StudyEmpty scope={F.scope} custom={Boolean(F.custom)} onAll={() => startFlip()} filtered={Boolean(F.slice.tf || F.slice.multi)} kw={F.slice.kw} onClearKw={() => startFlip({ ch: F.ch, scope: F.scope, order: F.order, slice: { ...F.slice, kw: '' } })} />
      </div>
    );
  }

  if (!q) {
    return (
      <div className="dk-flip-wrap">
        {header}
        <div className="dk-empty dk-finish">
          <h3>Hết bộ thẻ</h3>
          <p>
            Đã nhớ {fmtInt(F.know.length)} thẻ, chưa nhớ {fmtInt(F.again.length)} thẻ.{' '}
            {F.again.length ? 'Học lại ngay các thẻ chưa nhớ.' : 'Bạn đã nhớ hết bộ thẻ này.'}
          </p>
          <div className="dk-row-center">
            {F.again.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={() => startFlip({ custom: { ids: F.again.slice(), label: `Đang học lại ${F.again.length} thẻ chưa nhớ` } })}>
                <RotateCcw className="ic ic-sm" />
                Học lại {fmtInt(F.again.length)} thẻ chưa nhớ
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => startFlip({ ch: F.ch, scope: F.scope, slice: F.slice, order: 'rand', custom: F.custom })}>
              <Shuffle className="ic ic-sm" />
              Xáo bộ mới
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isMarked = Boolean(state.mk[q.id]);
  const leaveX = leaving ? (leaving.ok ? 1 : -1) * Math.round(window.innerWidth * 0.7) : 0;
  const total = F.ids.length;
  const pct = (n: number) => `${Math.min(100, (n / total) * 100)}%`;
  const chTag = m.chapterTag(q.chapter);
  const behind = Math.min(3, total - F.idx - 1);
  const mark = () => progress.toggleMark(q.id);
  // "Mặt trước: Đáp án" turns the card around: the right answer(s) up first, the question on the back.
  const answerFirst = settings.flipFront === 'a';
  const questionBand = <CardBand q={q} title={qLabel(q)} sub={chTag} marked={isMarked} onMark={mark} />;
  const answerBand = <CardBand q={q} title="Đáp án" sub={answerFirst ? chTag : qLabel(q)} marked={isMarked} onMark={mark} />;
  const questionBody = (
    <>
      <CardTags q={q} />
      <QuestionText q={q} />
      <ul className="dk-fopts">
        {perm.map((k, pos) => (
          <li key={k} className={answerFirst && q.answers.includes(k) ? 'is-right' : undefined}>
            <b>{LET[pos]}</b>
            <span>
              <Inline text={q.options[k]} />
            </span>
          </li>
        ))}
      </ul>
      {answerFirst ? <Notes q={q} /> : <HintToggle key={q.id} hint={q.hint} />}
    </>
  );
  const answerBody = (
    <>
      {q.written && (q.solution ? <Solution q={q} /> : <Frame q={q} />)}
      <ul className="dk-ans">
        {q.answers.map((k) => (
          <li key={k}>
            <b>{LET[perm.indexOf(k)]}</b>
            <span>
              <Inline text={q.options[k]} />
            </span>
          </li>
        ))}
      </ul>
      {!answerFirst && <Notes q={q} />}
      {!answerFirst && <StudyAids q={q} sim={false} />}
      {!answerFirst && (
        <details className="dk-review">
          <summary>Xem lại câu hỏi</summary>
          <QText text={q.text} small as="div" />
          <ul className="dk-fopts">
            {perm.map((k, pos) => (
              <li key={k} className={q.answers.includes(k) ? 'is-right' : ''}>
                <b>{LET[pos]}</b>
                <span>
                  <Inline text={q.options[k]} />
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
  const keys = (
    <span className="dk-fkeys">
      <span className="dk-fkeys-kb">
        <kbd>←</kbd> chưa nhớ · <kbd>Space</kbd> lật · <kbd>→</kbd> đã nhớ · vuốt thẻ sang trái hoặc phải
      </span>
      <span className="dk-fkeys-touch">Chạm để lật · vuốt trái chưa nhớ, vuốt phải đã nhớ</span>
    </span>
  );

  return (
    <>
      {header}
      <div className="dk-flip-wrap">
      <div className="dk-fprog">
        <div className="dk-fprog-n" aria-label={`Thẻ ${F.idx + 1} trên ${total}`}>
          <b key={F.idx}>{F.idx + 1}</b>
          <span>/ {fmtInt(total)}</span>
        </div>
        <div className="dk-fprog-track" role="progressbar" aria-label="Tiến độ bộ thẻ" aria-valuemin={0} aria-valuemax={total} aria-valuenow={F.idx}>
          <div className="dk-fprog-rail">
            <i className="is-ok" style={{ width: pct(F.know.length) }} />
            <i className="is-bad" style={{ width: pct(F.again.length) }} />
          </div>
          <span className="dk-fprog-thumb" style={{ left: pct(F.idx) }} />
        </div>
        <div className="dk-fprog-chips">
          <span className="is-ok" title="Đã nhớ">
            <Check className="ic ic-xs" />
            {fmtInt(F.know.length)}
          </span>
          <span className="is-bad" title="Chưa nhớ">
            <X className="ic ic-xs" />
            {fmtInt(F.again.length)}
          </span>
          <span className="is-left">còn {fmtInt(total - F.idx)}</span>
        </div>
      </div>

      {q.paper != null && <PaperCard q={q} />}
      <div className="dk-flip">
        <div ref={tilt} className="dk-tilt">
          {/* The cards still to come wait behind, each in the colour it will have. */}
          {Array.from({ length: behind }, (_, i) => (
            <div key={i} aria-hidden className={cn('dk-fback', `is-${suit(F.idx + i + 1)}`)} style={{ '--i': i + 1 } as CSSProperties} />
          )).reverse()}
        <div
          key={q.id}
          ref={drag}
          className={cn('dk-drag', leaving ? 'is-leaving' : 'is-entering')}
          style={leaving ? { transform: `translateX(${leaveX}px) rotate(${leaveX / 22}deg)`, opacity: 0 } : undefined}
        >
          <div className="dk-swipe is-l">Chưa nhớ</div>
          <div className="dk-swipe is-r">Đã nhớ</div>
          <div ref={card} className={cn('dk-fc', `is-${suit(F.idx)}`, flipped && 'is-flipped')} role="button" tabIndex={0} aria-label={flipped !== answerFirst ? 'Mặt đáp án. Bấm để lật' : 'Mặt câu hỏi. Bấm để lật'}>
            <div className="dk-face is-front" aria-hidden={flipped}>
              {answerFirst ? answerBand : questionBand}
              <div className="dk-face-body">{answerFirst ? answerBody : questionBody}</div>
              <div className="dk-face-foot">
                <RefreshCw className="ic ic-xs" />
                {answerFirst ? <span>Nhớ lại câu hỏi có đáp án này rồi lật thẻ</span> : q.written && <span>{q.solution ? 'Nghĩ cách làm rồi lật thẻ để xem lời giải' : 'Nghĩ cách làm rồi lật thẻ để xem khung làm bài'}</span>}
                {keys}
              </div>
              {autoFlip && (
                <span key={`${q.id}-${settings.autoFlipDelay}`} className="dk-autoflip" style={{ '--t': `${Math.max(1, settings.autoFlipDelay)}s` } as CSSProperties} role="timer" aria-label={`Tự lật sau ${settings.autoFlipDelay} giây`}>
                  <i />
                </span>
              )}
              <span className="dk-sheen" aria-hidden />
            </div>
            <div className="dk-face is-back" aria-hidden={!flipped}>
              {answerFirst ? questionBand : answerBand}
              <div className="dk-face-body">{answerFirst ? questionBody : answerBody}</div>
              <div className="dk-face-foot">
                <span>{answerFirst ? 'Bạn có nhớ đúng câu hỏi không?' : q.written ? (q.solution ? 'Bạn có làm ra được như lời giải không?' : 'Bài bạn nghĩ ra đã đủ ý theo khung chưa?') : 'Bạn đã nhớ đúng đáp án chưa?'}</span>
                {keys}
              </div>
              <span className="dk-sheen" aria-hidden />
            </div>
          </div>
        </div>
        </div>
      </div>

      <div className="dk-fctrl">
        <button type="button" className="btn btn-lg dk-again" onClick={() => rate(false)}>
          <X className="ic ic-sm" />
          Chưa nhớ
        </button>
        <button type="button" className="btn btn-secondary btn-lg dk-flipb" onClick={turn}>
          <RefreshCw className="ic ic-sm" />
          Lật thẻ
        </button>
        <button type="button" className="btn btn-lg dk-know" onClick={() => rate(true)}>
          <Check className="ic ic-sm" />
          Đã nhớ
        </button>
      </div>
    </div>
    </>
  );
}
