import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, Info, ChevronRight, Flame, RotateCcw, Star, Timer, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useAmbientPage } from '@/lib/ambientPref';
import { buzz } from '@/lib/haptics';
import { fmtInt } from '@/lib/format';
import { track } from './track';
import { useDeckCtx } from './context';
import { useSubjectColor } from './colors';
import { FocusLight } from './FocusLight';
import { StudyStats } from './StudyStats';
import type { Grade, MemoryRecord } from '@kaned/shared';
import { beep, CONFIDENCE, fmtWait, LET, makePerm, qLabel, sameSet, type StudyQuestion } from './model';
import { HoldRing, useCardHold } from './useCardHold';
import { Banner, FilterBar, SeenTags, Inline, KindTags, Notes, PaperCard, QuestionText, StudyAids, StudyEmpty, HintToggle } from './parts';
import { marksOf, PeQuestion, PeTools, PeWorkspace, splitLang, usePeView, type SelfScale } from './pe';

export function Practice() {
  const { deck, m, state, settings, setSetting, practice: P, setPractice, startPractice, progress, go, setExam } = useDeckCtx();
  const subjectTint = useSubjectColor(deck.subject.code);
  // Focus mode turns the whole page dark, like a video's ambient light, so the card's colours can spread over it.
  useAmbientPage(settings.focus);
  const mainRef = useRef<HTMLDivElement>(null);
  // The side column is kept no taller than the card beside it: it reads its height here.
  useEffect(() => {
    const main = mainRef.current;
    const study = main?.parentElement;
    if (!main || !study) return;
    const ro = new ResizeObserver(() => study.style.setProperty('--main-h', `${Math.round(main.getBoundingClientRect().height)}px`));
    ro.observe(main);
    return () => ro.disconnect();
  });
  const [sel, setSel] = useState<number[]>([]);
  const [dir, setDir] = useState(0);
  /** "Cho thử lại câu sai": per question, the wrong tries so far and the record from before the first miss. */
  const [tries, setTries] = useState<Record<string, { n: number; wrong: number[]; last: number | null; base: MemoryRecord | null }>>({});
  const autoTimer = useRef<number>();
  /** The pending automatic move, so the card can show it and offer to stay. */
  const [autoNext, setAutoNext] = useState<{ id: string; ms: number } | null>(null);
  const id = P.ids[P.idx];
  const q = id ? m.QI.get(id) : undefined;
  const res = id ? P.res[id] : undefined;
  const multi = (q?.answers.length ?? 0) > 1;
  const written = Boolean(q?.written);
  // Written (PE) questions: whether the learner has finished writing and is grading.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [view, setView] = usePeView();
  // EOS mode is the exam room: English only and no answer frame, whatever the toolbar says outside it.
  const eosOn = settings.eos;
  const revealed = Boolean(q && (opened[q.id] || res));

  // Answer order: kept per question for the session, reshuffled when the setting changes.
  const perm = useMemo(() => (q ? (P.perm[q.id] ?? makePerm(q, settings.shuf)) : []), [q, P.perm, settings.shuf]);
  useEffect(() => {
    if (q && !P.perm[q.id]) setPractice((s) => ({ ...s, perm: { ...s.perm, [q.id]: perm } }));
  }, [q, P.perm, perm, setPractice]);
  const shufRef = useRef(settings.shuf);
  useEffect(() => {
    if (shufRef.current === settings.shuf) return;
    shufRef.current = settings.shuf;
    setPractice((s) => ({ ...s, perm: Object.fromEntries(Object.entries(s.perm).filter(([k]) => s.res[k])) }));
  }, [settings.shuf, setPractice]);

  // Remember where practice stopped.
  useEffect(() => {
    if (id) progress.setResume({ ch: P.custom ? 0 : P.ch, id });
  }, [id, P.ch, P.custom, progress]);

  useEffect(() => () => window.clearTimeout(autoTimer.current), []);

  // A new round (another set of questions, e.g. "Luyện lại 9 câu sai") starts with no wrong tries shown.
  useEffect(() => setTries({}), [P.ids]);

  // Moving to another question: bring the progress bar up to just under the header, the card right below,
  // in one step (a smooth scroll on every question is dizzying). Only when the reader had scrolled past it.
  const firstQ = useRef(true);
  useLayoutEffect(() => {
    if (firstQ.current) {
      firstQ.current = false;
      return;
    }
    const align = () => {
      const main = mainRef.current;
      if (!main) return;
      const head = document.querySelector('.nav')?.getBoundingClientRect().bottom ?? 64;
      const top = main.getBoundingClientRect().top;
      const line = head + 12;
      if (top < line - 1) window.scrollTo({ top: window.scrollY + top - line, behavior: 'instant' as ScrollBehavior });
    };
    // Before the new card is painted, and once more after it has settled (its hints and pictures can still move it).
    align();
    const raf = requestAnimationFrame(align);
    const t = window.setTimeout(align, 120);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [id]);

  const later = useCallback(
    (qid: string, ms: number) => {
      window.clearTimeout(autoTimer.current);
      const at = P.idx;
      setAutoNext({ id: qid, ms });
      autoTimer.current = window.setTimeout(() => {
        setAutoNext(null);
        setPractice((s) => (s.idx === at ? (s.idx + 1 >= s.ids.length ? { ...s, finished: true } : { ...s, idx: s.idx + 1 }) : s));
        setSel([]);
        setDir(1);
      }, ms);
    },
    [P.idx, setPractice],
  );
  const stay = () => {
    if (autoNext) track(deck.id, 'auto', { q: autoNext.id, stay: true, ms: autoNext.ms });
    window.clearTimeout(autoTimer.current);
    setAutoNext(null);
  };

  const move = useCallback(
    (d: number) => {
      window.clearTimeout(autoTimer.current);
      setAutoNext(null);
      setSel([]);
      setDir(d);
      setPractice((s) => {
        const n = s.idx + d;
        if (n >= s.ids.length) return { ...s, finished: true };
        if (n < 0) return s;
        return { ...s, idx: n };
      });
    },
    [setPractice],
  );

  // Hold the left mouse button on the question card for 2 seconds: left half = previous question, right half = next. One hold, one step.
  const moveRef = useRef(move);
  moveRef.current = move;
  const lastQuestion = P.idx >= P.ids.length - 1;
  const cardHold = useCardHold({
    canPrev: settings.holdNav && P.idx > 0,
    canNext: settings.holdNav && !lastQuestion && !(multi && !res),
    onPrev: () => moveRef.current(-1),
    onNext: () => moveRef.current(1),
  });
  const resetHold = cardHold.reset;
  // A new question: forget any press in progress.
  useEffect(() => {
    resetHold();
  }, [id, resetHold]);

  // When the current question appeared, for the time-to-answer in the activity log.
  const shownAt = useRef(Date.now());
  useEffect(() => {
    shownAt.current = Date.now();
  }, [q?.id]);

  const grade = useCallback(
    (chosen: number[]) => {
      if (!q || P.res[q.id]) return;
      const ok = sameSet(chosen, q.answers);
      const tried = tries[q.id];
      if (settings.retry && !ok) {
        // A wrong pick: the first one counts as a miss (recorded once); the answer stays hidden.
        const n = (tried?.n ?? 0) + 1;
        if (!tried) {
          progress.record(q.id, false, { grade: 1 });
          track(deck.id, 'answer', { q: q.id, ok: false, ms: Date.now() - shownAt.current, mode: 'practice', multi: q.answers.length > 1, look: settings.look, retry: true });
        }
        setTries((t) => ({ ...t, [q.id]: { n, wrong: q.answers.length > 1 ? [] : [...(t[q.id]?.wrong ?? []), chosen[0]], last: q.answers.length > 1 ? null : chosen[0], base: t[q.id]?.base ?? progress.state.st[q.id] ?? null } }));
        if (q.answers.length > 1) setSel([]);
        if (settings.sound) beep(false);
        buzz('bad');
        return;
      }
      if (tried) {
        // Right after wrong tries: it stays a miss in the progress (recorded once), so nothing is recorded again.
        setPractice((s) => ({ ...s, res: { ...s.res, [q.id]: { sel: chosen, ok: true, g: 1, base: tried.base, retried: true } } }));
        if (settings.sound) beep(true);
        buzz('ok');
        if (settings.auto) later(q.id, Math.max(0.5, settings.autoDelay) * 1000);
        return;
      }
      // With scheduling on, a right answer counts as "unsure" until the learner says otherwise.
      const g: Grade = !ok ? 1 : settings.srs ? 2 : 3;
      const base = progress.state.st[q.id] ?? null;
      setPractice((s) => ({ ...s, res: { ...s.res, [q.id]: { sel: chosen, ok, g, base } } }));
      progress.record(q.id, ok, { grade: g });
      track(deck.id, 'answer', { q: q.id, ok, ms: Date.now() - shownAt.current, mode: 'practice', multi: q.answers.length > 1, look: settings.look });
      if (settings.sound) beep(ok);
      buzz(ok ? 'ok' : 'bad');
      if (ok && settings.auto && !settings.srs) later(q.id, Math.max(0.5, settings.autoDelay) * 1000);
      if (!ok && settings.autoBad) later(q.id, Math.max(1, settings.autoBadDelay) * 1000);
    },
    [q, P.res, tries, setPractice, progress, deck.id, settings.retry, settings.look, settings.sound, settings.auto, settings.srs, settings.autoDelay, settings.autoBad, settings.autoBadDelay, later],
  );

  /** Gives up retrying: the right answer is shown as after any wrong answer, and the miss is not recorded twice. */
  const reveal = useCallback(() => {
    const tried = q && tries[q.id];
    if (!q || !tried || P.res[q.id]) return;
    setPractice((s) => ({ ...s, res: { ...s.res, [q.id]: { sel: tried.wrong, ok: false, g: 1, base: tried.base, retried: true } } }));
    if (settings.autoBad) later(q.id, Math.max(1, settings.autoBadDelay) * 1000);
  }, [q, tries, P.res, setPractice, settings.autoBad, settings.autoBadDelay, later]);

  /** How sure the learner was about a right answer: changes when it comes back. */
  const confide = useCallback(
    (g: Grade) => {
      const r = q && P.res[q.id];
      if (!q || !r?.ok) return;
      track(deck.id, 'confidence', { q: q.id, g });
      if (r.g !== g) {
        setPractice((s) => ({ ...s, res: { ...s.res, [q.id]: { ...r, g } } }));
        progress.record(q.id, true, { grade: g, base: r.base ?? null });
      }
      if (settings.auto) later(q.id, Math.max(0.5, settings.autoDelay) * 1000);
    },
    [q, P.res, setPractice, progress, settings.auto, settings.autoDelay, later],
  );

  /** A written question, checked by the learner against the model answer. */
  const selfGrade = useCallback(
    (g: Grade) => {
      if (!q || P.res[q.id]) return;
      const ok = g > 1;
      const base = progress.state.st[q.id] ?? null;
      setPractice((s) => ({ ...s, res: { ...s.res, [q.id]: { sel: [], ok, g, base } } }));
      progress.record(q.id, ok, { grade: g });
      track(deck.id, 'answer', { q: q.id, ok, g, ms: Date.now() - shownAt.current, mode: 'practice', pe: true });
      if (settings.sound) beep(ok);
      buzz(ok ? 'ok' : 'bad');
    },
    [q, P.res, setPractice, progress, settings.sound],
  );

  /** Jump to another question of the same paper: inside this session, or a session of the whole paper. */
  const goTo = useCallback(
    (qid: string) => {
      const i = P.ids.indexOf(qid);
      setSel([]);
      if (i >= 0) {
        setDir(i > P.idx ? 1 : -1);
        setPractice((s) => ({ ...s, idx: i }));
        return;
      }
      const paper = m.QI.get(qid)?.paper;
      const ids = paper != null ? (m.paperQuestions.get(paper) ?? [qid]) : [qid];
      const p = paper != null ? m.papers.get(paper) : undefined;
      startPractice({ custom: { ids, label: p ? `Đang luyện Đề ${p.n}: ${p.title}` : `Câu ${qid}` } });
      setPractice((s) => ({ ...s, idx: Math.max(0, s.ids.indexOf(qid)) }));
    },
    [P.ids, P.idx, setPractice, m, startPractice],
  );

  const choose = useCallback(
    (k: number) => {
      if (!q || res || tries[q.id]?.wrong.includes(k)) return;
      if (multi) setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
      else grade([k]);
    },
    [q, res, multi, grade, tries],
  );

  const toggleMark = () => q && progress.toggleMark(q.id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!q || P.finished) return;
      const t = e.target as HTMLElement;
      if (t.closest('input,select,textarea,[role="dialog"]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      if (written) {
        const sg = !res && revealed ? (q.solution ? SELF : SELF_FRAME).find((c) => c.key === key) : undefined;
        if (sg) {
          e.preventDefault();
          selfGrade(sg.g);
        } else if (key === 'Enter' && res) {
          e.preventDefault();
          move(1);
        } else if (key === 'ArrowRight') {
          e.preventDefault();
          move(1);
        } else if (key === 'ArrowLeft') {
          e.preventDefault();
          move(-1);
        } else if (key === 'M') toggleMark();
        return;
      }
      const conf = res?.ok && settings.srs ? CONFIDENCE.find((c) => c.key === key) : undefined;
      if (conf) {
        e.preventDefault();
        confide(conf.g);
        return;
      }
      let p = LET.indexOf(key);
      if (p < 0) p = '12345678'.indexOf(key);
      if (p >= 0 && p < perm.length) {
        e.preventDefault();
        choose(perm[p]);
      } else if (key === 'Enter') {
        e.preventDefault();
        if (res) move(1);
        else if (multi && sel.length) grade(sel);
      } else if (key === 'ArrowRight') {
        e.preventDefault();
        move(1);
      } else if (key === 'ArrowLeft') {
        e.preventDefault();
        move(-1);
      } else if (key === 'M') toggleMark();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const minimal = settings.look === 'minimal';
  const done = Object.keys(P.res).length;
  const okN = Object.values(P.res).filter((r) => r.ok).length;
  const header = P.custom ? (
    <Banner label={P.custom.label} exitLabel="Về toàn bộ câu hỏi" onExit={() => startPractice()} />
  ) : (
    <FilterBar
      compact={minimal}
      ch={P.ch}
      scope={P.scope}
      slice={P.slice}
      order={P.order}
      onChange={(o) => startPractice(o)}
      extra={
        <div className="dk-keys-btn" tabIndex={0} role="button" aria-label="Phím tắt" aria-describedby="dk-keys-pop">
          <Info className="ic ic-sm" />
          <div id="dk-keys-pop" role="tooltip" className="dk-keys-pop dk-keys">
            <b>Phím tắt</b>
            <div>
              <span>Chọn đáp án</span>
              <span>
                <kbd>A</kbd>–<kbd>D</kbd> hoặc <kbd>1</kbd>–<kbd>4</kbd>
              </span>
            </div>
            <div>
              <span>Kiểm tra, câu tiếp</span>
              <kbd>Enter</kbd>
            </div>
            <div>
              <span>Chuyển câu</span>
              <span>
                <kbd>←</kbd> <kbd>→</kbd>
              </span>
            </div>
            {settings.srs && (
              <div>
                <span>Chắc, phân vân, đoán</span>
                <span>
                  <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>
                </span>
              </div>
            )}
            <div>
              <span>Đánh dấu</span>
              <kbd>M</kbd>
            </div>
                    </div>
        </div>
      }
    />
  );

  if (!P.ids.length) {
    return (
      <>
        {header}
        <StudyEmpty scope={P.scope} custom={Boolean(P.custom)} onAll={() => startPractice()} filtered={Boolean(P.slice.tf || P.slice.multi)} kw={P.slice.kw} onClearKw={() => startPractice({ ch: P.ch, scope: P.scope, order: P.order, slice: { ...P.slice, kw: '' } })} />
      </>
    );
  }

  if (P.finished || !q) {
    const wrong = Object.entries(P.res)
      .filter(([, r]) => !r.ok || r.g === 1)
      .map(([k]) => k);
    const guessed = Object.values(P.res).filter((r) => r.ok && r.g === 1).length;
    const missed = wrong.length - guessed;
    const again = guessed ? (missed ? 'câu sai và câu đoán' : 'câu đoán') : 'câu sai';
    return (
      <>
        {header}
        <div className="dk-empty dk-finish">
          <h3>
            Xong {fmtInt(done)} / {fmtInt(P.ids.length)} câu
          </h3>
          <p>
            Bạn trả lời đúng {fmtInt(okN)} câu{guessed ? ` (${fmtInt(guessed)} câu đoán)` : ''}
            {missed ? `, sai ${fmtInt(missed)} câu` : ''}
            {wrong.length ? `. Luyện lại ngay các ${again} để nhớ lâu hơn.` : '. Làm tốt lắm.'}
          </p>
          <div className="dk-row-center">
            {wrong.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={() => startPractice({ custom: { ids: wrong, label: `Đang luyện lại ${wrong.length} ${again} của lượt trước` } })}>
                <RotateCcw className="ic ic-sm" />
                Luyện lại {fmtInt(wrong.length)} {again}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => startPractice({ ch: P.ch, scope: P.scope, slice: P.slice, order: P.order, custom: P.custom })}>
              Làm lại từ đầu
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setExam((e) => (e.phase === 'run' ? e : { ...e, phase: 'setup' }));
                go('exam');
              }}
            >
              <Timer className="ic ic-sm" />
              Thi thử
            </button>
          </div>
        </div>
      </>
    );
  }

  const correctLetters = q.answers
    .map((k) => LET[perm.indexOf(k)])
    .sort()
    .join(', ');
  const isMarked = Boolean(state.mk[q.id]);
  const marks = written ? marksOf(q.text) : null;
  const paper = q.paper != null ? m.papers.get(q.paper) : undefined;
  const bilingual = written && Boolean(splitLang(q.text) || (paper && splitLang(paper.body)));
  // EOS layout: only for a written PE question that belongs to a paper.
  const eos = eosOn && written && Boolean(paper);
  const lang = view.trans && !eos ? 'both' : 'en';


  return (
    <>
      {header}
      <div className={cn('dk-study', written && 'is-pe', eos && 'is-eos', minimal && 'dk-min', settings.focus && 'is-focus')}>
        <div className="dk-study-main" ref={mainRef}>
          {settings.focus && <FocusLight root={mainRef} tint={subjectTint ?? '#4F6BFF'} />}
          <div className={cn('dk-progress', written && 'pe-top', minimal && 'is-sticky')}>
            <span>
              <b>{P.idx + 1}</b> / {fmtInt(P.ids.length)}
            </span>
            <div className="dk-bar">
              <i className="is-ok" style={{ width: `${((P.idx + 1) / P.ids.length) * 100}%` }} />
            </div>
            {minimal && !written && (
              <span className="dk-pstats" aria-label="Kết quả lượt này">
                <span className="is-ok"><Bump value={okN} /> đúng</span>
                <span className="is-bad"><Bump value={done - okN} /> sai</span>
                <span className={cn('is-streak', state.streak >= 3 && 'is-hot')}>
                  <Flame className="ic ic-xs" />
                  <Bump value={state.streak} />
                </span>
              </span>
            )}
            {written && (
              <PeTools
                view={view}
                onChange={setView}
                canTranslate={bilingual && !eos}
                canFrame={Boolean(q.frame) && !revealed && !eos}
                eos={paper ? { on: settings.eos, flip: () => setSetting('eos', !settings.eos) } : undefined}
              />
            )}
          </div>

          <div className={cn(eos && 'dk-eos')}>
          <div className={cn(eos && 'dk-eos-paper')}>
          <PaperCard key={eos ? `paper-${q.paper}` : 'paper'} q={q} eos={eos} lang={written ? lang : undefined} onGo={goTo} onPracticeAll={P.custom?.ids.join() === (m.paperQuestions.get(q.paper ?? -1) ?? []).join() ? undefined : (ids, label) => startPractice({ custom: { ids, label } })} />
          </div>
          <div className={cn(eos && 'dk-eos-work')}>
          <article key={q.id} className={cn('dk-card', res && 'is-locked', written && 'is-written', dir > 0 ? 'enter-r' : dir < 0 ? 'enter-l' : '')} {...cardHold.bind}>
            <div className="dk-qhead">
              <span className="dk-qnum">{qLabel(q)}</span>
              <KindTags q={q} />
              <SeenTags q={q} compact={minimal} />
              {q.parent && <span className="dk-tag is-var">Kiểu hỏi khác</span>}
              {multi && <span className="dk-tag is-multi">Chọn {q.answers.length} đáp án</span>}
              {written && marks && <span className="dk-tag pe-marks">{marks} điểm</span>}
              <span className="spacer" />
              <button type="button" className={cn('icon-btn dk-star', isMarked && 'is-on')} aria-pressed={isMarked} aria-label="Đánh dấu câu này" data-tip-pos="below" data-tip="Đánh dấu (M)" onClick={toggleMark}>
                <Star className="ic ic-sm" />
              </button>
            </div>
            {written ? <PeQuestion q={q} lang={lang} /> : <QuestionText q={q} />}
            {res && written && (
              <div className={cn('dk-fb', res.ok ? (res.g === 2 ? 'is-mid' : 'is-ok') : 'is-bad')}>
                <div className="dk-fb-head">
                  {res.ok ? <Check className="ic" /> : <X className="ic" />}
                  {(q.solution ? SELF : SELF_FRAME).find((c) => c.g === res.g)?.verdict ?? (res.ok ? 'Làm được' : 'Chưa làm được')}
                </div>
                {settings.srs && <p className="dk-conf-next">{res.ok ? `Hẹn ôn lại sau ${fmtWait((state.st[q.id]?.n ?? Date.now()) - Date.now())}.` : `Câu này vào mục Cần ôn và sẽ quay lại sau ${fmtWait((state.st[q.id]?.n ?? Date.now()) - Date.now())}.`}</p>}
                <Notes q={q} />
              </div>
            )}
            {written ? (
              <PeWorkspace
                key={`pe-${q.id}`}
                q={q}
                scale={q.solution ? SELF : SELF_FRAME}
                revealed={revealed}
                onReveal={() => setOpened((o) => ({ ...o, [q.id]: true }))}
                onBack={() => setOpened((o) => ({ ...o, [q.id]: false }))}
                graded={res?.g}
                onGrade={selfGrade}
                frameOpen={view.frame}
                noFrame={eos}
                onFrame={(frame) => setView({ frame })}
              />
            ) : (
            <ol className={cn('dk-opts', multi && 'is-multi')}>
              {perm.map((k, pos) => {
                const picked = res ? res.sel.includes(k) : sel.includes(k);
                const right = q.answers.includes(k);
                // A wrong try (with "Cho thử lại câu sai"): only that option turns red; the right one stays hidden.
                const tried = !res && Boolean(tries[q.id]?.wrong.includes(k));
                const cls = res ? (right ? 'is-ok' : picked ? 'is-bad' : 'is-dim') : tried ? 'is-bad is-tried' : picked ? 'is-sel' : '';
                return (
                  <li key={k}>
                    <button type="button" className={cn('dk-opt', cls, tried && tries[q.id]?.last === k && 'is-shake', res && right && !res.sel.includes(k) && 'is-reveal')} onClick={() => choose(k)} disabled={Boolean(res) || tried}>
                      <span className="dk-key">{LET[pos]}</span>
                      <span className="dk-otext"><Inline text={q.options[k]} /></span>
                      <span className="dk-tick">{res && right ? <Check className="ic" /> : (res && picked) || tried ? <X className="ic" /> : null}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            )}

            {settings.retry && !written && !res && (
              <div className="dk-retry">
                <p role="status">{tries[q.id] ? `${multi ? 'Chưa đúng, chọn lại' : 'Chưa đúng, thử lại'} · đã thử ${tries[q.id].n} lần` : ''}</p>
                {tries[q.id] && (
                  <button type="button" className="dk-retry-show" onClick={reveal}>
                    Xem đáp án
                  </button>
                )}
              </div>
            )}
            {!res && !(written && revealed) && <HintToggle key={q.id} hint={q.hint} />}
            {res && !written && (
              <div className={cn('dk-fb', res.ok ? 'is-ok' : 'is-bad', minimal && 'is-compact')}>
                <div className="dk-fb-head">
                  {res.ok ? <Check className="ic" /> : <X className="ic" />}
                  {res.ok ? 'Chính xác' : 'Chưa đúng'}
                  {res.ok && state.streak > 1 && (
                    <span className="dk-streak">
                      <Flame className="ic ic-xs" />
                      {fmtInt(state.streak)} câu đúng liên tiếp
                    </span>
                  )}
                </div>
                <p>
                  Đáp án đúng: <b>{correctLetters}</b>
                  {q.answers.length === 1 && (
                    <>
                      . <Inline text={q.options[q.answers[0]]} />
                    </>
                  )}
                </p>
                {res.retried && <p className="dk-conf-next">{res.ok ? 'Đúng sau khi thử lại: câu này vẫn tính là sai lần đầu và sẽ quay lại để ôn.' : 'Câu này đã tính là sai và sẽ quay lại để ôn.'}</p>}
                {settings.srs && !res.retried && <Confidence res={res} due={state.st[q.id]?.n} onPick={confide} />}
                {autoNext?.id === q.id && (
                  <div className="dk-auto" role="status">
                    <i style={{ animationDuration: `${autoNext.ms}ms` }} aria-hidden />
                    <span>Tự chuyển sang câu tiếp theo sau {Math.round(autoNext.ms / 100) / 10} giây</span>
                    <button type="button" onClick={stay}>
                      Ở lại câu này
                    </button>
                  </div>
                )}
                <Notes q={q} />
              </div>
            )}
            {res && <StudyAids q={q} compact={minimal} openAll={minimal && !res.ok} />}

            <div className="dk-qfoot">
              <button type="button" className="btn btn-ghost" onClick={() => move(-1)} disabled={P.idx === 0}>
                <ChevronLeft className="ic ic-sm" />
                Câu trước
              </button>
              <span className="spacer" />
              <span className="dk-hint">
                {written ? (
                  res ? (
                    <>
                      <kbd>Enter</kbd> câu tiếp
                    </>
                  ) : revealed ? (
                    <>
                      Tự chấm: <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>
                    </>
                  ) : (
                    'Viết xong thì bấm Làm xong, tự chấm'
                  )
                ) : multi && !res ? (
                  'Chọn đủ đáp án rồi bấm Kiểm tra'
                ) : (
                  <>
                    <kbd>A</kbd>–<kbd>{LET[Math.max(0, perm.length - 1)]}</kbd> chọn, <kbd>Enter</kbd> câu tiếp
                  </>
                )}
              </span>
              {multi && !res ? (
                <button type="button" className="btn btn-primary" disabled={!sel.length} onClick={() => grade(sel)}>
                  <Check className="ic ic-sm" />
                  Kiểm tra
                </button>
              ) : (
                <button type="button" className={cn('btn', res ? 'btn-primary' : 'btn-secondary')} onClick={() => move(1)}>
                  {P.idx >= P.ids.length - 1 ? 'Hoàn thành' : 'Câu tiếp'}
                  <ChevronRight className="ic ic-sm" />
                </button>
              )}
            </div>
          </article>
          </div>
          </div>
          <HoldRing hold={cardHold.hold} />
        </div>

        {!written && minimal && (
          <aside className="dk-side">
            <MapSheet
              ids={P.ids}
              current={P.idx}
              state={(x) => (P.res[x] ? (P.res[x].ok ? (P.res[x].retried || (settings.srs && P.res[x].g === 1) ? 'is-guess' : 'is-ok') : 'is-bad') : '')}
              flagged={(x) => Boolean(state.mk[x])}
              onGo={(i) => {
                setSel([]);
                setDir(i > P.idx ? 1 : -1);
                setPractice((s) => ({ ...s, idx: i }));
              }}
            />
            <StudyStats m={m} state={state} srs={settings.srs} />
          </aside>
        )}
        {!written && !minimal && (
        <aside className="dk-side">
          <div className="panel dk-panel">
            <h3>
              Lượt này{' '}
              <span>
                {fmtInt(done)} / {fmtInt(P.ids.length)} câu
              </span>
            </h3>
            <div className="dk-mini">
              <div>
                <Bump value={okN} className="is-ok" />
                <span>Đúng</span>
              </div>
              <div>
                <Bump value={done - okN} className="is-bad" />
                <span>Sai</span>
              </div>
              <div>
                <Bump value={state.streak} className={state.streak >= 3 ? 'is-hot' : undefined} />
                <span>Chuỗi đúng</span>
              </div>
            </div>
          </div>
          <AnswerSheet
            ids={P.ids}
            current={P.idx}
            cls={(x) => (P.res[x] ? (P.res[x].ok ? (P.res[x].retried || (settings.srs && P.res[x].g === 1) ? 'is-guess' : 'is-ok') : 'is-bad') : '')}
            flagged={(x) => Boolean(state.mk[x])}
            onGo={(i) => {
              setSel([]);
              setDir(i > P.idx ? 1 : -1);
              setPractice((s) => ({ ...s, idx: i }));
            }}
            legend={[
              ['is-ok', 'Đúng'],
              ...(settings.srs || settings.retry ? [['is-guess', settings.srs ? 'Đoán, thử lại' : 'Đúng sau khi thử lại'] as [string, string]] : []),
              ['is-bad', 'Sai'],
              ['is-flag', 'Đánh dấu'],
            ]}
            title="Bảng câu hỏi"
          />
          <StudyStats m={m} state={state} srs={settings.srs} />
        </aside>
        )}
      </div>
    </>
  );
}

/**
 * After a right answer: how sure was it? Sure answers come back later and
 * later; guesses come back soon, as if they had been wrong.
 */
/** A counter that bumps and floats a "+1" when it goes up. */
function Bump({ value, className }: { value: number; className?: string }) {
  const prev = useRef(value);
  const [burst, setBurst] = useState<{ n: number; d: number } | null>(null);
  useEffect(() => {
    const d = value - prev.current;
    prev.current = value;
    if (d <= 0) return;
    setBurst({ n: value, d });
    const t = window.setTimeout(() => setBurst(null), 800);
    return () => window.clearTimeout(t);
  }, [value]);
  return (
    <b className={cn(className, 'dk-bump-wrap')}>
      <em key={burst ? `s${burst.n}` : 'rest'} className={cn('dk-num', burst && 'dk-bump')}>
        {fmtInt(value)}
      </em>
      {burst && (
        <i key={`p${burst.n}`} className="dk-plus" aria-hidden>
          +{fmtInt(burst.d)}
        </i>
      )}
    </b>
  );
}

function Confidence({ res, due, onPick }: { res: { ok: boolean; g?: Grade }; due?: number; onPick: (g: Grade) => void }) {
  const wait = due ? fmtWait(due - Date.now()) : '';
  if (!res.ok) {
    return <p className="dk-conf-next">Câu này vào mục Cần ôn và sẽ quay lại sau {wait}.</p>;
  }
  return (
    <div className="dk-conf">
      <div className="dk-conf-row" role="group" aria-label="Bạn chắc đến đâu?">
        <span className="dk-conf-q">Bạn chắc đến đâu?</span>
        {CONFIDENCE.map((c) => (
          <button key={c.g} type="button" className={cn('dk-conf-btn', c.tone)} aria-pressed={res.g === c.g} onClick={() => onPick(c.g)}>
            <kbd>{c.key}</kbd>
            {c.label}
          </button>
        ))}
      </div>
      <p className="dk-conf-next">
        {res.g === 1 ? `Câu đoán được tính như chưa thuộc, sẽ quay lại sau ${wait}.` : `Hẹn ôn lại sau ${wait}.`} Càng chắc, lịch ôn càng giãn ra.
      </p>
    </div>
  );
}

/** Compact map of every question: one small square each, coloured by result. */
function MapSheet({
  ids,
  current,
  state,
  flagged,
  onGo,
}: {
  ids: string[];
  current: number;
  state: (id: string) => string;
  flagged: (id: string) => boolean;
  onGo: (i: number) => void;
}) {
  const [onlyBad, setOnlyBad] = useState(false);
  const bad = ids.filter((x) => state(x) === 'is-bad').length;
  const shown = ids.map((x, i) => ({ x, i })).filter(({ x }) => !onlyBad || state(x) === 'is-bad' || state(x) === 'is-guess');
  return (
    <div className="panel dk-panel dk-map">
      <h3>
        Bản đồ câu <span>{fmtInt(current + 1)} / {fmtInt(ids.length)}</span>
      </h3>
      <div className="dk-map-grid" role="list">
        {shown.map(({ x, i }) => (
          <button
            key={x}
            type="button"
            role="listitem"
            className={cn('dk-sq', state(x), flagged(x) && 'is-flag', i === current && 'is-cur')}
            onClick={() => onGo(i)}
            aria-label={`Câu ${i + 1}`}
            title={`Câu ${i + 1}`}
          />
        ))}
        {onlyBad && !shown.length && <p className="dk-map-empty">Chưa có câu sai trong lượt này.</p>}
      </div>
      <div className="dk-map-foot">
        <span className="dk-legend">
          <span><i className="dk-dot is-ok" />Đúng</span>
          {ids.some((x) => state(x) === 'is-guess') && (
            <span title="Đoán đúng, hoặc đúng sau khi thử lại: chưa tính là đã thuộc">
              <i className="dk-dot is-guess" />
              Chưa chắc
            </span>
          )}
          <span><i className="dk-dot is-bad" />Sai</span>
          <span><i className="dk-dot is-flag" />Đánh dấu</span>
        </span>
        <button type="button" className={cn('dk-map-only', onlyBad && 'is-on')} aria-pressed={onlyBad} onClick={() => setOnlyBad((v) => !v)}>
          {onlyBad ? 'Xem tất cả' : `Chỉ câu sai (${fmtInt(bad)})`}
        </button>
      </div>
    </div>
  );
}

/** The numbered bubbles: where you are, what is done, what is flagged. */
export function AnswerSheet({
  ids,
  current,
  cls,
  flagged,
  onGo,
  legend,
  title,
  sub,
}: {
  ids: string[];
  current: number;
  cls: (id: string) => string;
  flagged: (id: string) => boolean;
  onGo: (i: number) => void;
  legend: Array<[string, string]>;
  title: string;
  sub?: string;
}) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const g = grid.current;
    const cur = g?.querySelector<HTMLElement>('.is-cur');
    if (g && cur) g.scrollTop = cur.offsetTop - g.clientHeight / 2 + cur.offsetHeight / 2;
  }, [current]);
  return (
    <div className="panel dk-panel">
      <h3>
        {title} <span>{sub ?? 'bấm để chuyển'}</span>
      </h3>
      <div className="dk-sheet" ref={grid}>
        {ids.map((x, i) => (
          <button key={x} type="button" className={cn('dk-bub', cls(x), flagged(x) && 'is-flag', i === current && 'is-cur')} onClick={() => onGo(i)} aria-label={`Câu ${i + 1}`}>
            {i + 1}
          </button>
        ))}
      </div>
      <div className="dk-legend">
        {legend.map(([c, l]) => (
          <span key={c}>
            <i className={cn('dk-dot', c)} />
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}

/** How a written answer compares with the model answer: the learner's own grade. */
const SELF: SelfScale = [
  { g: 3, label: 'Làm đúng', verdict: 'Bạn làm đúng', key: '1', tone: 'is-sure' },
  { g: 2, label: 'Gần đúng', verdict: 'Gần đúng, còn thiếu một chút', key: '2', tone: 'is-unsure' },
  { g: 1, label: 'Chưa làm được', verdict: 'Chưa làm được', key: '3', tone: 'is-guess' },
];
/** No model answer: the learner checks their work against the frame instead. */
const SELF_FRAME: typeof SELF = [
  { g: 3, label: 'Đủ ý', verdict: 'Bài của bạn đủ ý theo khung', key: '1', tone: 'is-sure' },
  { g: 2, label: 'Còn thiếu', verdict: 'Còn thiếu vài ý so với khung', key: '2', tone: 'is-unsure' },
  { g: 1, label: 'Chưa làm được', verdict: 'Chưa làm được', key: '3', tone: 'is-guess' },
];

