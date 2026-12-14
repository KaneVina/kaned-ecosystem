import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CircleCheckBig, Lightbulb, TriangleAlert } from 'lucide-react';
import { fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useDeckCtx } from './context';
import { track } from './track';
import { QText, TipBody } from './parts';

export function TipsView() {
  const { deck, m, state, progress, startPractice, go } = useDeckCtx();
  const [ch, setCh] = useState(0);
  const [hideLearned, setHideLearned] = useState(false);
  const learned = (n: number) => Boolean(state.tl?.[String(n)]);
  const tipsOf = (chapter?: number) => [...m.tips.values()].filter((t) => chapter == null || t.chapter === chapter);
  const learnedOf = (chapter?: number) => tipsOf(chapter).filter((t) => learned(t.n)).length;
  const toggle = (n: number, title: string) => {
    const on = progress.toggleTip(n);
    track(deck.id, 'setting', { key: 'tipLearned', value: on, tip: n, title: title.slice(0, 60) });
  };
  const rail = useRef<HTMLDivElement>(null);
  const chapterCounts = m.chapters
    .map((c) => ({ c, n: [...m.tips.values()].filter((t) => t.chapter === c.n).length + m.warnings.filter((q) => q.chapter === c.n).length }))
    .filter((x) => x.n > 0);
  const current = chapterCounts.find((x) => x.c.n === ch);
  const [fade, setFade] = useState({ l: false, r: false });
  const edges = () => {
    const el = rail.current;
    if (el) setFade({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  useEffect(edges, []);
  // Picking a chapter keeps the chip in view and brings the list back to its start.
  const pick = (n: number) => {
    setCh(n);
    rail.current?.querySelector<HTMLElement>(`[aria-pressed="true"]`)?.blur();
    requestAnimationFrame(() => {
      rail.current?.querySelector<HTMLElement>('.is-on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      const top = rail.current?.closest('nav')?.getBoundingClientRect().top ?? 0;
      if (top < 0) window.scrollBy({ top: top - 90, behavior: 'smooth' });
    });
  };
  const covered = useMemo(() => m.Q.filter((q) => q.tips.length).length, [m]);
  const total = m.tips.size;
  const groups = useMemo(() => {
    const chapters = m.chapters.length ? m.chapters : [{ n: 0, name: '' }];
    return chapters
      .filter((c) => !ch || c.n === ch)
      .map((c) => ({
        ...c,
        tips: [...m.tips.values()].filter((t) => t.chapter === c.n),
        warnings: m.warnings.filter((q) => q.chapter === c.n),
      }))
      .filter((g) => g.tips.length || g.warnings.length);
  }, [m, ch]);

  const practise = (ids: string[], label: string) => {
    startPractice({ custom: { ids, label } });
    go('practice');
  };

  if (!total && !m.warnings.length) {
    return (
      <div className="dk-empty">
        <h3>Bộ đề này chưa có mẹo nhớ</h3>
        <p>Mẹo sẽ hiện ở đây khi bộ đề được cập nhật.</p>
      </div>
    );
  }

  return (
    <div className="dk-tips">
      <p className="dk-lead">
        {fmtInt(total)} mẹo gom các ý hay bị hỏi, các cặp câu dễ nhầm và cách nhận ra đáp án qua từ khoá, dùng cho {fmtInt(covered)} câu. Mẹo cũng hiện ngay sau khi bạn trả lời (tắt được trong Tùy chỉnh trải nghiệm).
        {m.warnings.length > 0 && ` ${m.warnings.length} câu có đáp án khác giáo trình.`}
      </p>
      {m.chapters.length > 1 && (
        <nav className="dk-chnav" aria-label="Lọc mẹo theo chương">
          <div className="dk-chnav-row" ref={rail} onScroll={edges}>
            <button type="button" className={cn('dk-chnav-all', !ch && 'is-on')} aria-pressed={!ch} onClick={() => pick(0)}>
              Tất cả
              <span>{fmtInt(total + m.warnings.length)}</span>
            </button>
            <span className="dk-chnav-sep" aria-hidden />
            {chapterCounts.map(({ c, n }) => (
              <button
                key={c.n}
                type="button"
                className={cn('dk-chnav-n', ch === c.n && 'is-on', c.pe && 'is-pe')}
                aria-pressed={ch === c.n}
                aria-label={`${c.pe ? 'PE' : `Chương ${c.n}`}${c.name ? `: ${c.name}` : ''}, ${n} mẹo`}
                data-tip={c.name ? `${c.pe ? 'PE' : `Chương ${c.n}`} · ${c.name}` : undefined}
                data-tip-pos="below"
                onClick={() => pick(c.n)}
              >
                <b>{c.pe ? 'PE' : c.n}</b>
                <small>{n}</small>
                {tipsOf(c.n).length > 0 && (
                  <i className="dk-chnav-prog" aria-hidden>
                    <i style={{ width: `${(learnedOf(c.n) / tipsOf(c.n).length) * 100}%` }} />
                  </i>
                )}
              </button>
            ))}
          </div>
          <p className="dk-chnav-cap" aria-live="polite">
            {current ? (
              <>
                <b>{current.c.pe ? 'PE' : `Chương ${current.c.n}`}</b>
                {current.c.name && <span> · {current.c.name}</span>}
                <em>
                  Đã học {learnedOf(current.c.n)}/{tipsOf(current.c.n).length}
                </em>
              </>
            ) : (
              <>
                <b>Tất cả</b>
                <span> · {chapterCounts.length} chương</span>
                <em>
                  Đã học {fmtInt(learnedOf())}/{fmtInt(tipsOf().length)}
                </em>
              </>
            )}
            <button type="button" className={cn('dk-chnav-hide', hideLearned && 'is-on')} aria-pressed={hideLearned} onClick={() => setHideLearned((v) => !v)}>
              {hideLearned ? 'Hiện cả mẹo đã học' : 'Ẩn mẹo đã học'}
            </button>
          </p>
          <span className={cn('dk-chrail-fade is-l', fade.l && 'is-on')} aria-hidden />
          <span className={cn('dk-chrail-fade is-r', fade.r && 'is-on')} aria-hidden />
        </nav>
      )}

      {groups.map((g) => (
        <section key={g.n} className="dk-tip-group">
          {g.name && (
            <div className="dk-ch-head">
              <span className="dk-lnum">{g.n || '–'}</span>
              <h2>{g.name}</h2>
            </div>
          )}
          <div className="dk-tip-grid">
            {g.tips.filter((t) => !hideLearned || !learned(t.n)).map((t) => {
              const ids = m.tipQuestions.get(t.n) ?? [];
              const done = learned(t.n);
              return (
                <article key={t.n} className={cn('dk-tip-card', done && 'is-learned')}>
                  <h3>
                    <Lightbulb className="ic ic-sm" />
                    <span>{t.title}</span>
                    <button
                      type="button"
                      className={cn('dk-learn', done && 'is-on')}
                      aria-pressed={done}
                      onClick={() => toggle(t.n, t.title)}
                      title={done ? 'Bỏ đánh dấu đã học' : 'Đánh dấu đã học'}
                    >
                      <Check className="ic ic-xs" />
                      {done ? 'Đã học' : 'Đánh dấu đã học'}
                    </button>
                  </h3>
                  <TipBody body={t.body} />
                  <footer>
                    <span>{ids.length ? `${fmtInt(ids.length)} câu liên quan` : 'Mẹo chung'}</span>
                    {ids.length > 0 && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => practise(ids, `Đang luyện ${ids.length} câu của mẹo “${t.title}”`)}>
                        <CircleCheckBig className="ic ic-sm" />
                        Luyện các câu này
                      </button>
                    )}
                  </footer>
                </article>
              );
            })}
            {g.warnings.map((q) => (
              <article key={`w${q.id}`} className={cn('dk-tip-card', 'is-warn')}>
                <h3>
                  <TriangleAlert className="ic ic-sm" />
                  <span>Lưu ý · Đáp án câu {q.id}</span>
                </h3>
                <QText text={q.text} small as="div" />
                <TipBody body={q.warning!} />
                <footer>
                  <span>Đáp án theo bộ đề: {q.answers.map((k) => q.options[k]).join('; ')}</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => practise([q.id], `Đang luyện câu ${q.id}`)}>
                    <CircleCheckBig className="ic ic-sm" />
                    Luyện câu này
                  </button>
                </footer>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
