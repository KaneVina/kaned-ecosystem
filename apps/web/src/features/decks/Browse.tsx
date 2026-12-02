import { useEffect, useMemo, useState } from 'react';
import { CircleCheckBig, Eye, EyeOff, Lightbulb, Search, Star } from 'lucide-react';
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
  useEffect(() => {
    const t = window.setTimeout(() => setBrowse((b) => (b.q === text ? b : { ...b, q: text, limit: 40 })), 160);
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

      <div className="dk-qlist">
        {list.slice(0, B.limit).map((q) => {
          const s = status(q.id);
          const hidden = B.hide && !shown.has(q.id);
          const isMarked = marked(q.id);
          return (
            <article key={q.id} className={cn('dk-qitem', hidden && 'is-hidden')}>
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
