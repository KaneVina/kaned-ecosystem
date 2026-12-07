import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, CircleCheckBig, Eye, EyeOff, Hash, Lightbulb, Star } from 'lucide-react';
import { chapterTitle, foldVi } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { Pick } from '@/components/ui/Pick';
import { fmtInt } from '@/lib/format';
import { useDeckCtx, type BrowseState } from './context';
import { countsOf, exactPattern, exactTerms, fmtWait, LET, makeStatus, markTerms, matchScore, NEAR_MATCH, NEAR_MATCH_WITH_FULL, qLabel, searchTerms, type StudyQuestion } from './model';
import { BigSearch, Frame, Inline, KindTags, Notes, QText, Solution, StudyAids, hasAids, SeenTags } from './parts';

export function Browse() {
  const { m, state, settings, browse: B, setBrowse, startPractice, go, progress } = useDeckCtx();
  const [text, setText] = useState(B.q);
  const [shown, setShown] = useState<Set<string>>(new Set());
  // Jump to a question by the number printed on it ("Câu 172"), not by its place in the list.
  const [jumpText, setJumpText] = useState('');
  const [jumpMsg, setJumpMsg] = useState<{ text: string; clear?: boolean } | null>(null);
  const [pending, setPending] = useState<{ id: string; at: number } | null>(null);
  const flashT = useRef<number>();
  const listRef = useRef<HTMLDivElement>(null);
  /** The jump in progress, if any: cancel() stops it without highlighting anything. */
  const job = useRef<{ cancel: () => void } | null>(null);
  const pendingRef = useRef(false);
  useEffect(() => {
    // A jump waiting for its rows to render keeps the rendered limit it asked for.
    const t = window.setTimeout(() => setBrowse((b) => (b.q === text ? b : { ...b, q: text, limit: pendingRef.current ? b.limit : 40 })), 160);
    return () => window.clearTimeout(t);
  }, [text, setBrowse]);

  const now = Date.now();
  const { status, marked } = makeStatus(state, settings.srs, now);
  // Examples from this deck: chapter names, words in `code`, a question number.
  const hints = useMemo(() => {
    const out: string[] = [];
    for (const c of m.chapters.slice(0, 3)) out.push(`“${c.name.split(/\s+/).slice(0, 4).join(' ').toLowerCase()}”`);
    if (out.length < 3) {
      const seen = new Map<string, number>();
      for (const q of m.Q) for (const x of `${q.text} ${q.options.join(' ')}`.matchAll(/`([A-Za-z][\w.]{2,24})`/g)) seen.set(x[1], (seen.get(x[1]) ?? 0) + 1);
      for (const [w] of [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3 - out.length)) out.push(`“${w}”`);
    }
    if (m.Q.length > 12) out.push(`“${m.Q[11].id}” để mở câu ${m.Q[11].id}`);
    return out;
  }, [m]);
  const exact = useMemo(() => (B.cs || B.ww ? exactPattern(B.q, Boolean(B.cs), Boolean(B.ww)) : null), [B.q, B.cs, B.ww]);
  const terms = useMemo(() => searchTerms(B.q), [B.q]);
  const marks = useMemo(() => (exact ? exactTerms(exact) : markTerms(terms)), [terms, exact]);
  /**
   * Questions with every search word come first, in deck order. When the
   * search has three words or more, questions that differ by a word or two
   * (another wording of the same exam question) follow, closest first.
   */
  const { list, near } = useMemo(() => {
    const nd = foldVi(B.q.trim());
    const full: StudyQuestion[] = [];
    const part: Array<[number, StudyQuestion]> = [];
    m.Q.forEach((q, i) => {
      if (B.ch && q.chapter !== B.ch) return;
      const s = status(q.id);
      if (B.scope === 'ok' && s !== 'ok') return;
      if (B.scope === 'bad' && s !== 'bad') return;
      if (B.scope === 'new' && s !== 'new') return;
      if (B.scope === 'mk' && !marked(q.id)) return;
      if (B.scope === 'multi' && q.answers.length < 2) return;
      if (/^\d+(\.\d+)?$/.test(nd)) {
        if (q.id === nd || m.search[i].includes(nd)) full.push(q);
        return;
      }
      if (exact) {
        exact.lastIndex = 0;
        if (exact.test(m.raw[i])) full.push(q);
        return;
      }
      const sc = matchScore(m.search[i], terms);
      if (sc === 1) full.push(q);
      else if (terms.length >= 3 && sc >= NEAR_MATCH) part.push([sc, q]);
    });
    const keep = part.filter(([sc]) => sc >= (full.length ? NEAR_MATCH_WITH_FULL : NEAR_MATCH)).sort((a, b) => b[0] - a[0]);
    return { list: [...full, ...keep.map((x) => x[1])], near: keep.length };
    // status/marked come from state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, state, B.q, B.ch, B.scope, terms, exact]);

  /**
   * Scrolls the row of question `id` to the middle of the visible area and highlights it.
   * Rows far down are normally laid out with an estimated height, so the page is first
   * given real layout (`is-jumping`), then re-aligned frame by frame until the row sits
   * where it should and stays there. Gives up cleanly if the person scrolls, or on another jump.
   */
  const settle = useCallback((id: string) => {
    job.current?.cancel();
    const box = listRef.current;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const find = () => document.querySelector<HTMLElement>(`[data-qid="${CSS.escape(id)}"]`);
    // Space taken at the top by the site bar and the search bar when it is stuck.
    const inset = () => {
      const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0;
      const stuck = document.querySelector<HTMLElement>('.dk-browse .is-stuck');
      return nav + (stuck ? stuck.getBoundingClientRect().height + 12 : 0);
    };
    /** How far the row is from where it should be (positive: it is too low). */
    const offBy = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const top = inset();
      const room = window.innerHeight - top;
      const want = r.height > room - 32 ? top + 16 : top + (room - r.height) / 2;
      return { delta: r.top - want, room };
    };
    /** An instant move, whatever `scroll-behavior` the page sets: a smooth one is cut short each frame by the next correction and never arrives. */
    const move = (by: number) => window.scrollTo({ top: window.scrollY + by, behavior: 'instant' as ScrollBehavior });
    /** Whether the middle of the row is on screen, below the bars. */
    const onScreen = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const mid = r.top + Math.min(r.height, window.innerHeight) / 2;
      return mid > inset() && mid < window.innerHeight;
    };
    setJumpMsg(null);
    box?.classList.add('is-jumping');
    let raf = 0;
    let done = false;
    const t0 = performance.now();
    let frames = 0;
    let stable = 0;
    let missing = 0;
    let smoothing = 0;
    let prevY = -1;
    let edge = 0;
    const events = ['wheel', 'touchmove', 'keydown'] as const;
    const stop = (flash: boolean, failed = false) => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      events.forEach((ev) => window.removeEventListener(ev, onUser));
      const el = find();
      // Taking the forced layout away must not move the page: check once more, then release.
      let after = 0;
      const release = () => {
        const e = find();
        if (e && flash) {
          const { delta } = offBy(e);
          if (Math.abs(delta) > 4 && after < 3) {
            move(delta);
            after++;
            requestAnimationFrame(release);
            return;
          }
        }
        if (flash && e) {
          e.focus({ preventScroll: true });
          e.classList.add('is-flash');
          window.clearTimeout(flashT.current);
          flashT.current = window.setTimeout(() => e.classList.remove('is-flash'), 1500);
        }
        if (failed) setJumpMsg({ text: e ? `Chưa cuộn tới được câu ${id}, thử lại` : `Không hiển thị được câu ${id}, thử lại` });
      };
      box?.classList.remove('is-jumping');
      if (el) requestAnimationFrame(release);
      else release();
      if (job.current === handle) job.current = null;
    };
    const onUser = (e: Event) => {
      if (e.type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes((e as KeyboardEvent).key)) return;
      stop(false);
    };
    const handle = { cancel: () => stop(false) };
    job.current = handle;
    events.forEach((ev) => window.addEventListener(ev, onUser, { passive: true }));
    let lastY = -1;
    const tick = () => {
      if (done) return;
      const el = find();
      if (!el) {
        // The rows may still be rendering: give them a second before saying the row is not there.
        if (++missing > 8 && performance.now() - t0 > 1000) return stop(false, true);
        raf = requestAnimationFrame(tick);
        return;
      }
      if (smoothing) {
        // A short, smooth scroll is under way: wait for it to end, then check the landing.
        const y = window.scrollY;
        stable = y === lastY ? stable + 1 : 0;
        lastY = y;
        if (stable < 3 && performance.now() - smoothing < 900) {
          raf = requestAnimationFrame(tick);
          return;
        }
        smoothing = 0;
        stable = 0;
      }
      const { delta, room } = offBy(el);
      // The first and last questions cannot be centered when the page has no more room: that is as close as it gets.
      edge = frames > 0 && window.scrollY === prevY && Math.abs(delta) > 4 ? edge + 1 : 0;
      prevY = window.scrollY;
      if (edge >= 2 && onScreen(el)) return stop(true);
      if (Math.abs(delta) <= 4) {
        if (++stable >= 2) return stop(true);
      } else {
        stable = 0;
        if (!calm && frames === 0 && Math.abs(delta) < room * 2) {
          window.scrollBy({ top: delta, behavior: 'smooth' });
          smoothing = performance.now();
          lastY = -1;
        } else move(delta);
      }
      frames++;
      // Time, not frames: a slow device draws fewer of them. Arriving close, or with the row on screen, is a landing; only a row still out of sight is a failure.
      if (performance.now() - t0 > (smoothing ? 2200 : 1600)) {
        const left = offBy(el).delta;
        return Math.abs(left) <= 24 || onScreen(el) ? stop(true) : stop(false, true);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }, []);
  useEffect(
    () => () => {
      job.current?.cancel();
      window.clearTimeout(flashT.current);
    },
    [],
  );

  /** The one way to jump: from the field, from "Bỏ bộ lọc", and after the rows have rendered. `at` is the place in the list, when the caller knows it. */
  const jumpTo = (n: string, at?: number) => {
    job.current?.cancel();
    if (!m.Q.some((q) => q.id === n)) return setJumpMsg({ text: `Không có câu ${n} trong bộ đề này` });
    const place = at ?? list.findIndex((q) => q.id === n);
    if (place < 0) return setJumpMsg({ text: `Câu ${n} không có trong bộ lọc hiện tại`, clear: true });
    setJumpMsg(null);
    // Render far enough down for the question to exist; the rows are scrolled to once they are on the page.
    setBrowse((b) => (place < b.limit ? b : { ...b, limit: place + 20 }));
    pendingRef.current = true;
    setPending({ id: n, at: place });
  };
  const onJump = (e?: FormEvent) => {
    e?.preventDefault();
    const n = jumpText.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    if (n) jumpTo(n);
  };
  useLayoutEffect(() => {
    if (!pending || pending.at >= B.limit) return;
    pendingRef.current = false;
    setPending(null);
    settle(pending.id);
  }, [pending, B.limit, settle]);

  const k = countsOf(m, state, settings.srs, B.ch);
  const multiN = m.Q.filter((q) => (!B.ch || q.chapter === B.ch) && q.answers.length > 1).length;
  const set = (patch: Partial<BrowseState>) => setBrowse((b) => ({ ...b, ...patch, limit: 40 }));
  const scopes: Array<[BrowseState['scope'], string, number]> = [
    ['all', 'Tất cả', k.all],
    ['new', 'Chưa làm', k.nw],
    ['ok', 'Đã thuộc', k.ok],
    ['bad', 'Cần ôn', k.bad],
    ['mk', 'Đánh dấu', k.mk],
    ...(multiN ? [['multi', 'Nhiều đáp án', multiN] as [BrowseState['scope'], string, number]] : []),
  ];

  return (
    <div className="dk-browse">
      <div className="dk-searchrow">
      <BigSearch
        id="dk-bq"
        value={text}
        onChange={setText}
        label="Tìm câu hỏi"
        placeholder="Tìm theo từ khoá hoặc số câu"
        hints={hints}
        extra={
          <div className="dk-sopts" role="group" aria-label="Kiểu tìm">
            <button type="button" className={cn('dk-sopt', B.cs && 'is-on')} aria-pressed={Boolean(B.cs)} onClick={() => setBrowse((b) => ({ ...b, cs: !b.cs, limit: 40 }))} data-tip="Phân biệt hoa thường: Hello khác hello">
              Aa
            </button>
            <button type="button" className={cn('dk-sopt is-ww', B.ww && 'is-on')} aria-pressed={Boolean(B.ww)} onClick={() => setBrowse((b) => ({ ...b, ww: !b.ww, limit: 40 }))} data-tip="Chỉ khớp nguyên từ: cat không khớp category">
              ab
            </button>
          </div>
        }
      />
      <form className="dk-jump" onSubmit={onJump} role="search" aria-label="Đến câu hỏi">
        <div className="input-group ex-search-box">
          <Hash className="ic" />
          <label htmlFor="dk-jump" className="sr-only">
            Đến câu số
          </label>
          <input
            id="dk-jump"
            className="input input-lg"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            placeholder="Đến câu…"
            value={jumpText}
            maxLength={5}
            onChange={(e) => (setJumpText(e.target.value.replace(/\D/g, '')), setJumpMsg(null))}
          />
          <button type="submit" className="dk-jump-go" aria-label="Đến câu" disabled={!jumpText}>
            <ArrowRight className="ic ic-sm" />
          </button>
        </div>
      </form>
      </div>
      {jumpMsg && (
        <p className="dk-jumpmsg" role="status">
          {jumpMsg.text}
          {jumpMsg.clear && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setText('');
                setBrowse((b) => ({ ...b, q: '', ch: 0, scope: 'all', cs: false, ww: false, limit: 40 }));
                setJumpMsg(null);
                const id = jumpText.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
                // With no filters the list is the whole deck in order.
                jumpTo(id, m.Q.findIndex((q) => q.id === id));
              }}
            >
              Bỏ bộ lọc
            </button>
          )}
        </p>
      )}
      <div className="dk-filters dk-browse-filters">
        {m.chapters.length > 0 && (
          <Pick
            className="dk-pick dk-pick-ch"
            label="Chương"
            value={String(B.ch)}
            onChange={(v) => set({ ch: Number(v) })}
            options={[{ value: '0', label: 'Tất cả chương', count: m.Q.length }, ...m.chapters.map((c) => ({ value: String(c.n), label: chapterTitle(c), count: m.Q.filter((q) => q.chapter === c.n).length }))]}
          />
        )}
        <div className="seg dk-seg" role="group" aria-label="Lọc theo trạng thái">
          {scopes.map(([v, l, n]) => (
            <button key={v} type="button" aria-pressed={B.scope === v} onClick={() => set({ scope: v })}>
              {l}
              <span className="dk-n">{fmtInt(n)}</span>
            </button>
          ))}
        </div>
        <button type="button" className={cn('dk-toggle', B.hide && 'is-on')} aria-pressed={B.hide} onClick={() => (setBrowse((b) => ({ ...b, hide: !b.hide })), setShown(new Set()))}>
          {B.hide ? <EyeOff className="ic ic-sm" /> : <Eye className="ic ic-sm" />}
          Che đáp án
        </button>
      </div>
      <div className="dk-count">
        <span>
          {fmtInt(list.length - near)} câu{B.q.trim() ? ` khớp ${exact ? 'chính xác ' : ''}với “${B.q.trim()}”` : ''}
          {exact && B.q.trim() ? ` (${[B.cs && 'phân biệt hoa thường', B.ww && 'nguyên từ'].filter(Boolean).join(', ')})` : ''}
          {near ? `, thêm ${fmtInt(near)} câu gần giống (khác vài từ)` : ''}
        </span>
        {list.length > 0 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              startPractice({ custom: { ids: list.map((q) => q.id), label: `Đang luyện ${list.length} câu từ kết quả tra cứu` } });
              go('practice');
            }}
          >
            <CircleCheckBig className="ic ic-sm" />
            Luyện các câu này
          </button>
        )}
      </div>

      <div className="dk-qlist" ref={listRef}>
        {list.slice(0, B.limit).map((q) => {
          const s = status(q.id);
          const hidden = B.hide && !shown.has(q.id);
          const isMarked = marked(q.id);
          return (
            <article key={q.id} data-qid={q.id} tabIndex={-1} className={cn('dk-qitem', hidden && 'is-hidden')}>
              <div className="dk-qhead">
                <span className="dk-qnum">{qLabel(q)}</span>
                <KindTags q={q} />
                <SeenTags q={q} />
                {q.parent && <span className="dk-tag is-var">Kiểu hỏi khác</span>}
                {q.answers.length > 1 && <span className="dk-tag is-multi">{q.answers.length} đáp án</span>}
                {s !== 'new' && (
                  <span className="dk-tag">
                    <i className={cn('dk-dot', s === 'ok' ? 'is-ok' : 'is-bad')} />
                    {s === 'ok' ? 'Đã thuộc' : 'Cần ôn'}
                    {settings.srs && s === 'ok' && state.st[q.id]?.n ? ` · ôn lại sau ${fmtWait(state.st[q.id].n! - now)}` : ''}
                  </span>
                )}
                <span className="spacer" />
                <button type="button" className={cn('icon-btn dk-star', isMarked && 'is-on')} aria-pressed={isMarked} aria-label="Đánh dấu" onClick={() => progress.toggleMark(q.id)}>
                  <Star className="ic ic-sm" />
                </button>
              </div>
              <QText text={q.text} terms={marks} small as="h3" />
              {q.paper != null && m.papers.get(q.paper) && (
                <p className="dk-paper-ref">
                  Thuộc <b>Đề {q.paper}: {m.papers.get(q.paper)!.title}</b>
                </p>
              )}
              {q.written && !hidden && <Solution q={q} />}
              <ul className="dk-fopts">
                {q.options.map((o, j) => (
                  <li key={j} className={!hidden && q.answers.includes(j) ? 'is-right' : ''}>
                    <b>{LET[j]}</b>
                    <span>
                      <Inline text={o} terms={marks} />
                    </span>
                  </li>
                ))}
              </ul>
              {hidden ? (
                <button type="button" className="btn btn-secondary btn-sm dk-reveal" onClick={() => setShown((x) => new Set(x).add(q.id))}>
                  <Eye className="ic ic-sm" />
                  Hiện đáp án
                </button>
              ) : (
                <>
                  <Notes q={q} compact />
                  {(hasAids(q, settings, m.tips) || (q.written && q.frame)) && (
                    <details className="dk-tipd">
                      <summary>
                        <Lightbulb className="ic ic-xs" />
                        Mẹo nhớ{settings.sim && q.similar.length ? ' và câu dễ nhầm' : ''}
                        {q.warning ? ' · có lưu ý đáp án' : ''}
                      </summary>
                      {q.written && q.frame && <Frame q={q} />}
                      <StudyAids q={q} />
                    </details>
                  )}
                </>
              )}
            </article>
          );
        })}
        {!list.length && (
          <div className="dk-empty">
            <h3>Không tìm thấy câu nào</h3>
            <p>Thử từ khoá ngắn hơn hoặc bỏ bớt bộ lọc.</p>
          </div>
        )}
      </div>
      {list.length > B.limit && (
        <div className="dk-more">
          <button type="button" className="btn btn-secondary" onClick={() => setBrowse((b) => ({ ...b, limit: b.limit + 60 }))}>
            Xem thêm {fmtInt(Math.min(60, list.length - B.limit))} câu
          </button>
        </div>
      )}
    </div>
  );
}
