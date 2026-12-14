import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Search, Eraser } from 'lucide-react';
import { Typewriter } from '@/components/ui/Typewriter';
import { ArrowDownUp, BookOpenCheck, LayoutTemplate, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, FileCode2, Flame, Lightbulb, ListChecks, Maximize2, Minimize2, Shuffle, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import type { DeckQuestion } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { Pick } from '@/components/ui/Pick';
import { fmtInt } from '@/lib/format';
import { usePaperMarks } from './paperMarks';
import { useDeckCtx } from './context';
import { chapterTitle, matchesTermFilter, parseTermFilter, termFilterKey } from '@kaned/shared';
import { Bilingual, splitLang, type Lang } from './pe';
import { briefText, countsOf, highlight, isMultiAnswer, tfMatch, tfOf, makeStatus, NO_SLICE, type Order, type Scope, type Slice, type StudyQuestion } from './model';

/** Lets long identifiers like `a.b(c(d))` wrap after . ( , ; : and before camelCase humps instead of running off the card. */
const breakable = (x: string) => x.split(/(?<=[.(,;:\]\[{}<>=+\-/_])|(?<=[a-z])(?=[A-Z])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));

/** **bold** and `code` inside a line, optionally with search matches marked. */
export function Inline({ text, terms }: { text: string; terms?: string[] }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  const t = (x: string) => (terms?.length ? <Highlighted text={x} terms={terms} /> : x);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') && p.length > 4 ? (
          <b key={i}>{t(p.slice(2, -2))}</b>
        ) : p.startsWith('`') && p.endsWith('`') && p.length > 2 ? (
          <code key={i} className="dk-ic">
            {terms?.length ? t(p.slice(1, -1)) : breakable(p.slice(1, -1))}
          </code>
        ) : (
          <Fragment key={i}>{t(p)}</Fragment>
        ),
      )}
    </>
  );
}

/** A question's text: prose lines, and code between ``` lines shown as a block. */
export function QText({ text, terms, small, as: Tag = 'h2' }: { text: string; terms?: string[]; small?: boolean; as?: 'h2' | 'h3' | 'div' }) {
  const blocks: Array<{ code: boolean; table?: boolean; lines: string[] }> = [];
  let fence = false;
  for (const line of text.split('\n')) {
    if (/^```/.test(line.trim())) {
      fence = !fence;
      blocks.push({ code: fence, lines: [] });
      continue;
    }
    // Lines starting with "|" outside code form a table.
    const table = !fence && line.trim().startsWith('|');
    const last = blocks[blocks.length - 1];
    if (last && last.code === fence && Boolean(last.table) === table) last.lines.push(line);
    else blocks.push({ code: fence, table, lines: [line] });
  }
  const parts = blocks.filter((b) => b.lines.some((l) => l.trim()) || b.code);
  const hasCode = parts.some((b) => b.code || (b.table && b.lines.length >= 2));
  const Outer = hasCode ? 'div' : Tag;
  return (
    <Outer className={cn('dk-qtext', small && 'is-sm', hasCode && 'has-code')} {...(hasCode ? { role: 'heading', 'aria-level': Tag === 'h3' ? 3 : 2 } : {})}>
      {parts.map((b, i) =>
        b.table && b.lines.length >= 2 ? (
          <PipeTable key={i} rows={b.lines} terms={terms} />
        ) : b.code ? (
          <pre key={i} className="dk-codeblock">
            <code>{terms?.length ? <Highlighted text={b.lines.join('\n')} terms={terms} /> : b.lines.join('\n')}</code>
          </pre>
        ) : (
          <span key={i} className="dk-qline">
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <Inline text={l} terms={terms} />
              </Fragment>
            ))}
          </span>
        ),
      )}
    </Outer>
  );
}

/** A markdown pipe table: first row is the header, a "|---|" row is skipped. */
function PipeTable({ rows, terms }: { rows: string[]; terms?: string[] }) {
  const cells = rows
    .filter((r) => !/^\s*\|?\s*:?-{3,}/.test(r))
    .map((r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim()));
  const [head, ...body] = cells;
  return (
    <div className="dk-table-wrap dk-qtable">
      <table className="dk-table">
        <thead>
          <tr>{head!.map((c, k) => <th key={k}><Inline text={c.replace(/^\*\*(.*)\*\*$/, '$1')} terms={terms} /></th>)}</tr>
        </thead>
        <tbody>
          {body.map((r, j) => (
            <tr key={j}>{r.map((c, k) => <td key={k}><Inline text={c} terms={terms} /></td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A tip's text: paragraphs split by a blank line, "- " lines as a list, **bold**, pipe tables. */
export function TipBody({ body }: { body: string }) {
  return <Prose text={body} />;
}

export function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {highlight(text, terms).map((p, i) => (p.hit ? <mark key={i}>{p.t}</mark> : <Fragment key={i}>{p.t}</Fragment>))}
    </>
  );
}

/** Note, other exam's answer, other ways of asking, the original question: label + text. */
export function extraNotes(q: DeckQuestion, QI: Map<string, DeckQuestion>): Array<[string, ReactNode]> {
  const out: Array<[string, ReactNode]> = [];
  if (q.explain) out.push(['Giải thích', <TipInlineLines key="e" text={q.explain} />]);
  if (q.note) out.push(['Ghi chú', <TipInlineLines key="n" text={q.note} />]);
  if (q.alt)
    out.push([
      'Đề khác',
      <>
        Có đề dùng đáp án: <b>{q.alt}</b>
      </>,
    ]);
  for (const [i, a] of (q.asked ?? []).entries())
    out.push([
      'Hỏi cách khác',
      <Fragment key={i}>
        {a.q} <b>{a.a}</b>
      </Fragment>,
    ]);
  if (q.parent && QI.get(q.parent)) out.push(['Câu gốc', <>Kiểu hỏi khác của câu {q.parent}: {briefText(QI.get(q.parent)!.text)}</>]);
  return out;
}

function TipInlineLines({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((l, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          <Inline text={l} />
        </Fragment>
      ))}
    </>
  );
}

export function Notes({ q, compact }: { q: DeckQuestion; compact?: boolean }) {
  const { m } = useDeckCtx();
  const notes = extraNotes(q, m.QI);
  if (!notes.length) return null;
  return (
    <div className={cn('dk-notes', compact && 'is-compact')}>
      {notes.map(([k, v], i) => (
        <p key={i}>
          <span>{k}</span>
          <span>{v}</span>
        </p>
      ))}
    </div>
  );
}

/** The answer warning (always), the memory tips and the look-alike questions (if turned on). */
export function StudyAids({ q, sim = true, compact, openAll }: { q: DeckQuestion; sim?: boolean; compact?: boolean; openAll?: boolean }) {
  const { m, settings } = useDeckCtx();
  // A PE frame usually already holds the tip's template: show it once.
  const tips = settings.tips ? q.tips.map((n) => m.tips.get(n)).filter((t) => t && !tipCoveredBy(t.body, q.frame)) : [];
  const similar = sim && settings.sim ? q.similar.map((id) => m.QI.get(id)).filter((x): x is StudyQuestion => Boolean(x)) : [];
  if (!q.warning && !tips.length && !similar.length) return null;
  if (compact) {
    return (
      <div className="dk-aids is-compact">
        {q.warning && (
          <div className="dk-tip is-warn">
            <div className="dk-tip-h">
              <TriangleAlert className="ic ic-sm" />
              Lưu ý về đáp án câu này
            </div>
            <TipBody body={q.warning} />
          </div>
        )}
        {tips.map((t) => (
          <details key={`${q.id}-${t!.n}`} className="dk-acc is-tip" open={openAll}>
            <summary>
              <Lightbulb className="ic ic-sm" />
              <span>Mẹo nhớ: {t!.title}</span>
              <ChevronDown className="ic ic-sm dk-acc-chev" />
            </summary>
            <div className="dk-acc-body">
              <TipBody body={t!.body} />
            </div>
          </details>
        ))}
        {similar.length > 0 && (
          <details key={`${q.id}-sim`} className="dk-acc is-sim" open={openAll}>
            <summary>
              <Copy className="ic ic-sm" />
              <span>{similar.length} câu dễ nhầm</span>
              <ChevronDown className="ic ic-sm dk-acc-chev" />
            </summary>
            <div className="dk-acc-body">
              {similar.map((r) => (
                <div key={r.id} className="dk-sim-row">
                  <span className="dk-sim-n">Câu {r.id}</span>
                  <span>
                    <Inline text={briefText(r.text)} />
                  </span>
                  <span className="dk-sim-a">
                    {r.written ? <em>Câu tự luận · xem lời giải ở câu {r.id}</em> : <Inline text={r.answers.map((k) => r.options[k]).join('; ')} />}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    );
  }
  return (
    <div className="dk-aids">
      {q.warning && (
        <div className="dk-tip is-warn">
          <div className="dk-tip-h">
            <TriangleAlert className="ic ic-sm" />
            Lưu ý về đáp án câu này
          </div>
          <TipBody body={q.warning} />
        </div>
      )}
      {tips.map((t) => (
        <div key={t!.n} className="dk-tip">
          <div className="dk-tip-h">
            <Lightbulb className="ic ic-sm" />
            Mẹo nhớ: {t!.title}
          </div>
          <TipBody body={t!.body} />
        </div>
      ))}
      {similar.length > 0 && (
        <div className="dk-sim">
          <div className="dk-tip-h">
            <Copy className="ic ic-sm" />
            Câu dễ nhầm
          </div>
          {similar.map((r) => (
            <div key={r.id} className="dk-sim-row">
              <span className="dk-sim-n">Câu {r.id}</span>
              <span>
                <Inline text={briefText(r.text)} />
              </span>
              <span className="dk-sim-a">
                {r.written ? <em>Câu tự luận · xem lời giải ở câu {r.id}</em> : <Inline text={r.answers.map((k) => r.options[k]).join('; ')} />}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function hasAids(q: DeckQuestion, settings: { tips: boolean; sim: boolean }, tips?: Map<number, { body: string }>) {
  const ownTips = q.tips.filter((n) => !tips || !tipCoveredBy(tips.get(n)?.body ?? '', q.frame));
  return Boolean(q.warning || (settings.tips && ownTips.length) || (settings.sim && q.similar.length));
}

const normLine = (s: string) => s.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Whether a question's frame already contains most of a tip (the frame was built from that tip). */
export function tipCoveredBy(tip: string, frame?: string | null) {
  if (!frame) return false;
  const F = normLine(frame);
  const lines = tip.split('\n').map(normLine).filter((l) => l.length > 3);
  if (!lines.length) return false;
  return lines.filter((l) => F.includes(l)).length / lines.length >= 0.5;
}

const SCOPES: Array<[Scope, string, keyof ReturnType<typeof countsOf>]> = [
  ['all', 'Tất cả', 'all'],
  ['new', 'Chưa làm', 'nw'],
  ['bad', 'Cần ôn', 'bad'],
  ['mk', 'Đánh dấu', 'mk'],
];

/** How often a question has been asked and in which terms, from the tags in front of its text. */
export function SeenTags({ q, compact }: { q: StudyQuestion; compact?: boolean }) {
  if (!q.freq) return null;
  if (compact) {
    const labels = q.seen.map((t) => t.label);
    const span = labels.length > 1 ? `${labels[0]} → ${labels[labels.length - 1]}` : labels[0];
    return (
      <span className={cn('dk-tag dk-freq dk-freq-sum', q.freq >= 3 && 'is-hot')} tabIndex={0} aria-label={`Đã ra đề ${q.freq} lần: ${labels.join(', ')}`}>
        <Flame className="ic ic-sm" />
        Ra {q.freq} lần{span ? <span className="dk-freq-span"> · {span}</span> : null}
        {labels.length > 0 && (
          <span className="dk-freq-pop" role="tooltip">
            {labels.map((l) => (
              <i key={l}>{l}</i>
            ))}
          </span>
        )}
      </span>
    );
  }
  return (
    <>
      <span className={cn('dk-tag dk-freq dk-freq-sum', q.freq >= 3 && 'is-hot')} tabIndex={0} aria-label={`Đã ra đề ${q.freq} lần: ${q.seen.map((t) => t.label).join(', ')}`}>
        <Flame className="ic ic-sm" />
        Ra {q.freq} lần
        {q.seen.length > 0 && (
          <span className="dk-freq-pop" role="tooltip">
            {q.seen.map((t) => (
              <i key={t.label}>{t.label}</i>
            ))}
          </span>
        )}
      </span>
      {q.seen.map((t) => (
        <span key={t.label} className="dk-tag dk-term" title={`Kỳ ${t.term}${t.block ? `, block ${t.block} tuần` : ''}${t.retake ? ', thi lại' : ''}`}>
          {t.label}
        </span>
      ))}
    </>
  );
}

type FilterValue = { ch: number; scope: Scope; slice: Slice; order: Order };

/** Chapter, which questions, which exam terms and how often, question order and answer order — shared by practice and cards. */
export function FilterBar({
  ch,
  scope,
  slice = NO_SLICE,
  order,
  onChange,
  extra,
  compact,
}: {
  ch: number;
  scope: Scope;
  slice?: Slice;
  order: Order;
  onChange: (next: FilterValue) => void;
  /** Shown at the end of the first row, e.g. the shortcuts button. */
  extra?: ReactNode;
  /** One row: the less used filters move into a "Bộ lọc" popover. */
  compact?: boolean;
}) {
  const { m, state, settings, setSetting } = useDeckCtx();
  const k = countsOf(m, state, settings.srs, ch);
  const set = (patch: Partial<FilterValue>) => onChange({ ch, scope, slice, order, ...patch });
  const inChapter = m.Q.filter((q) => !ch || q.chapter === ch);
  const newestRank = m.terms[0]?.rank;
  const [open, setOpen] = useState(false);
  const pop = useRef<HTMLDivElement>(null);
  const hoverOff = useRef<number>();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!pop.current?.contains(t) && !t.closest('.dd-list')) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const chapterPick = m.chapters.length > 0 && (
    <Pick
      className="dk-pick dk-pick-ch"
      label="Chương"
      value={String(ch)}
      onChange={(v) => set({ ch: Number(v) })}
      options={[
        { value: '0', label: 'Tất cả chương', count: m.Q.length },
        ...m.chapters.map((c) => ({ value: String(c.n), label: chapterTitle(c), count: m.Q.filter((q) => q.chapter === c.n).length })),
      ]}
    />
  );
  const scopeSeg = (
    <div className="seg dk-seg" role="group" aria-label="Phạm vi câu hỏi">
      {SCOPES.map(([v, l, key]) => (
        <button key={v} type="button" aria-pressed={scope === v} onClick={() => set({ scope: v })}>
          {l}
          <span className="dk-n">{fmtInt(k[key])}</span>
        </button>
      ))}
    </div>
  );
  const shuffleQ = (
    <button type="button" className={cn('dk-toggle', order === 'rand' && 'is-on')} aria-pressed={order === 'rand'} onClick={() => set({ order: order === 'rand' ? 'seq' : 'rand' })}>
      <Shuffle className="ic ic-sm" />
      Xáo câu
    </button>
  );
  const shuffleA = (
    <button type="button" className={cn('dk-toggle', settings.shuf && 'is-on')} aria-pressed={settings.shuf} onClick={() => setSetting('shuf', !settings.shuf)}>
      <ArrowDownUp className="ic ic-sm" />
      Xáo đáp án
    </button>
  );
  const termPick = m.terms.length > 0 && (
    <Pick
      className="dk-pick"
      label="Kỳ thi"
      value={termFilterKey(slice.term)}
      onChange={(v) => set({ slice: { ...slice, term: parseTermFilter(v) } })}
      options={[
        { value: '', label: 'Mọi kỳ thi' },
        ...m.terms.map((t, i) => ({
          value: `only:${t.code}`,
          label: `Chỉ ${t.code}`,
          count: inChapter.filter((q) => matchesTermFilter(q.seen, { mode: 'only', code: t.code })).length,
          group: i === 0 ? 'Một kỳ thi' : undefined,
        })),
        ...m.terms
          .filter((t) => t.rank !== newestRank)
          .map((t, i) => ({
            value: `from:${t.code}`,
            label: `Từ ${t.code} trở đi`,
            count: inChapter.filter((q) => matchesTermFilter(q.seen, { mode: 'from', code: t.code })).length,
            group: i === 0 ? 'Từ một kỳ trở đi' : undefined,
          })),
      ]}
    />
  );
  const freqPick = m.terms.length > 0 && m.maxFreq > 1 && (
    <Pick
      className="dk-pick"
      label="Tần suất xuất hiện"
      value={String(slice.min)}
      onChange={(v) => set({ slice: { ...slice, min: Number(v) } })}
      options={[
        { value: '0', label: 'Mọi tần suất' },
        ...Array.from({ length: m.maxFreq - 1 }, (_, i) => i + 2).map((n) => ({
          value: String(n),
          label: `Ra từ ${n} lần trở lên`,
          count: inChapter.filter((q) => q.freq >= n).length,
        })),
      ]}
    />
  );
  const freqOrder = m.terms.length > 0 && (
    <button type="button" className={cn('dk-toggle', order === 'freq' && 'is-on')} aria-pressed={order === 'freq'} onClick={() => set({ order: order === 'freq' ? 'seq' : 'freq' })}>
      <Flame className="ic ic-sm" />
      Hay ra trước
    </button>
  );
  const clearTerms = (Boolean(slice.term) || slice.min > 1) && (
    <button type="button" className="dk-toggle" onClick={() => set({ slice: { ...slice, term: null, min: 0 } })}>
      Bỏ lọc kỳ
    </button>
  );

  const keyword = <KeywordFilter slice={slice} onChange={(s) => set({ slice: s })} />;
  const kwTarget = (
    <div className="seg dk-seg dk-seg-sm" role="group" aria-label="Tìm từ khoá trong">
      {(
        [
          ['all', 'Cả câu'],
          ['q', 'Đề bài'],
          ['a', 'Đáp án đúng'],
        ] as const
      ).map(([v, l]) => (
        <button key={v} type="button" aria-pressed={(slice.kwIn ?? 'all') === v} onClick={() => set({ slice: { ...slice, kwIn: v === 'all' ? undefined : v } })}>
          {l}
        </button>
      ))}
    </div>
  );
  const tfN = (tf: NonNullable<Slice['tf']>) => inChapter.filter((q) => tfMatch(q, tf)).length;
  const tfCount = tfN('any');
  // Which pairs the deck has at all: True/False, Yes/No, or both.
  const pairs = useMemo(() => {
    const seen = new Set(m.Q.map((q) => tfOf(q)).filter(Boolean));
    return { tf: seen.has('T') || seen.has('F'), yn: seen.has('Y') || seen.has('N') };
  }, [m]);
  const hasTf = pairs.tf || pairs.yn;
  const tfKinds = [pairs.tf && 'True/False', pairs.yn && 'Yes/No'].filter(Boolean).join(', ');
  const tfChoices = [
    ['any', 'Tất cả', tfCount, null],
    ...(pairs.tf
      ? ([
          ['T', 'True', tfN('T'), 'is-t'],
          ['F', 'False', tfN('F'), 'is-f'],
        ] as const)
      : []),
    ...(pairs.yn
      ? ([
          ['Y', 'Yes', tfN('Y'), 'is-t'],
          ['N', 'No', tfN('N'), 'is-f'],
        ] as const)
      : []),
  ] as ReadonlyArray<readonly [NonNullable<Slice['tf']>, string, number, string | null]>;
  const tfAt = Math.max(0, tfChoices.findIndex(([v]) => v === slice.tf));
  const tfOpts = [[undefined, 'Mọi câu', inChapter.length] as const, ...tfChoices.map(([v, l, n]) => [v, v === 'any' ? 'Chỉ câu lựa chọn' : `Đáp án ${l}`, n] as const)];
  const tfSeg = hasTf && (
    <div className={cn('dk-tf', slice.tf && 'is-on')}>
      <button type="button" role="switch" aria-checked={Boolean(slice.tf)} className="dk-tf-switch" onClick={() => set({ slice: { ...slice, tf: slice.tf ? undefined : 'any' } })}>
        <span className="dk-tf-txt">
          <b>Chỉ câu lựa chọn</b>
          <small>
            {tfKinds} · {fmtInt(tfCount)} / {fmtInt(inChapter.length)} câu
          </small>
        </span>
        <i className="dk-tf-knob" aria-hidden />
      </button>
      <div className="dk-tf-more" aria-hidden={!slice.tf}>
        <div>
          <div className={cn('dk-tf-opts', tfChoices.length > 3 && 'is-wide')} role="radiogroup" aria-label="Lọc theo đáp án đúng" style={{ ['--k' as string]: tfAt, ['--n' as string]: tfChoices.length }}>
            <i className="dk-tf-pill" aria-hidden />
            {tfChoices.map(([v, l, n, c]) => (
              <button key={v} type="button" role="radio" tabIndex={slice.tf ? 0 : -1} aria-checked={slice.tf === v} aria-label={c ? `Đáp án ${l}` : l} className={cn(c, slice.tf === v && 'is-on')} onClick={() => set({ slice: { ...slice, tf: v } })}>
                {c && <span className="dk-tf-dot" aria-hidden />}
                {c && tfChoices.length <= 3 ? `Đáp án ${l}` : l}
                <span className="dk-n">{fmtInt(n)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
  const multiCount = inChapter.filter(isMultiAnswer).length;
  const hasMulti = useMemo(() => m.Q.some(isMultiAnswer), [m]);
  const multiSeg = hasMulti && (
    <div className={cn('dk-tf', slice.multi && 'is-on')}>
      <button type="button" role="switch" aria-checked={Boolean(slice.multi)} className="dk-tf-switch" onClick={() => set({ slice: { ...slice, multi: slice.multi ? undefined : true } })}>
        <span className="dk-tf-txt">
          <b>Chỉ câu nhiều đáp án</b>
          <small>{fmtInt(multiCount)} / {fmtInt(inChapter.length)} câu</small>
        </span>
        <i className="dk-tf-knob" aria-hidden />
      </button>
    </div>
  );
  const multiBtn = hasMulti && (
    <button type="button" className={cn('dk-toggle', slice.multi && 'is-on')} aria-pressed={Boolean(slice.multi)} onClick={() => set({ slice: { ...slice, multi: slice.multi ? undefined : true } })}>
      Chỉ câu nhiều đáp án
      <span className="dk-n">{fmtInt(multiCount)}</span>
    </button>
  );
  const tfPick = hasTf && (
    <Pick
      className="dk-pick"
      label="Câu lựa chọn"
      value={slice.tf ?? ''}
      onChange={(v) => set({ slice: { ...slice, tf: (v || undefined) as Slice['tf'] } })}
      options={tfOpts.map(([v, l, n]) => ({ value: v ?? '', label: l, count: n }))}
    />
  );

  if (compact) {
    const active = (slice.term ? 1 : 0) + (slice.min > 0 ? 1 : 0) + (slice.kw?.trim() ? 1 : 0) + (slice.tf ? 1 : 0) + (slice.multi ? 1 : 0) + (order !== 'seq' ? 1 : 0) + (settings.shuf ? 1 : 0);
    return (
      <div className="dk-filters-wrap is-compact">
        <div className="dk-filters">
          {chapterPick}
          {scopeSeg}
          <div
            className="dk-more"
            ref={pop}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'mouse') return;
              window.clearTimeout(hoverOff.current);
              setOpen(true);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'mouse') return;
              // A short grace so the pointer can cross the gap, and a dropdown inside can stay open.
              hoverOff.current = window.setTimeout(() => {
                if (!document.querySelector('.dk-more-pop .dd.is-open')) setOpen(false);
              }, 250);
            }}
          >
            <button type="button" className={cn('dk-toggle', (open || active > 0) && 'is-on')} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
              <SlidersHorizontal className="ic ic-sm" />
              Bộ lọc
              {active > 0 && <span className="dk-more-n">{active}</span>}
            </button>
            {open && (
              <div className="dk-more-pop" role="dialog" aria-label="Bộ lọc thêm">
                <section>
                  <b>Từ khoá</b>
                  {keyword}
                  {slice.kw?.trim() && kwTarget}
                </section>
                {tfSeg && (
                  <section>
                    {tfSeg}
                  </section>
                )}
                {multiSeg && (
                  <section>
                    {multiSeg}
                  </section>
                )}
                {m.terms.length > 0 && (
                  <section>
                    <b>Kỳ thi và tần suất</b>
                    {termPick}
                    {freqPick}
                    {clearTerms && <div className="dk-more-row">{clearTerms}</div>}
                  </section>
                )}
                <section>
                  <b>Thứ tự</b>
                  {/* The order buttons share the row evenly, as wide as the fields above. */}
                  <div className="dk-more-row is-even">
                    {freqOrder}
                    {shuffleQ}
                    {shuffleA}
                  </div>
                </section>
              </div>
            )}
          </div>
          {extra}
        </div>
      </div>
    );
  }

  return (
    <div className="dk-filters-wrap">
      <div className="dk-filters">
        {chapterPick}
        {scopeSeg}
        {shuffleQ}
        {shuffleA}
        {extra}
      </div>
      <div className="dk-filters dk-filters-terms" role="group" aria-label="Lọc theo từ khoá, kỳ thi và tần suất">
        {keyword}
        {tfPick}
        {multiBtn}
        {termPick}
        {freqPick}
        {freqOrder}
        {clearTerms}
      </div>
    </div>
  );
}

/** Keyword box with match case (Aa) and whole word (ab), like the lookup search. */
function KeywordFilter({ slice, onChange }: { slice: Slice; onChange: (s: Slice) => void }) {
  const [text, setText] = useState(slice.kw ?? '');
  const latest = useRef({ slice, onChange });
  latest.current = { slice, onChange };
  useEffect(() => setText(slice.kw ?? ''), [slice.kw]);
  useEffect(() => {
    if (text === (latest.current.slice.kw ?? '')) return;
    const t = window.setTimeout(() => latest.current.onChange({ ...latest.current.slice, kw: text }), 400);
    return () => window.clearTimeout(t);
  }, [text]);
  const flip = (k: 'cs' | 'ww') => onChange({ ...slice, kw: text, [k]: !slice[k] });
  return (
    <div className="dk-kw">
      <Search className="ic ic-sm" />
      <input
        type="search"
        className="input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') onChange({ ...slice, kw: text });
        }}
        placeholder="Lọc câu theo từ khoá"
        aria-label="Lọc câu theo từ khoá"
        autoComplete="off"
      />
      <div className="dk-sopts" role="group" aria-label="Kiểu tìm">
        <button type="button" className={cn('dk-sopt', slice.cs && 'is-on')} aria-pressed={Boolean(slice.cs)} onClick={() => flip('cs')} data-tip="Phân biệt hoa thường: Hello khác hello">
          Aa
        </button>
        <button type="button" className={cn('dk-sopt is-ww', slice.ww && 'is-on')} aria-pressed={Boolean(slice.ww)} onClick={() => flip('ww')} data-tip="Chỉ khớp nguyên từ: cat không khớp category">
          ab
        </button>
      </div>
    </div>
  );
}

export function StudyEmpty({ scope, onAll, custom, kw, onClearKw, filtered }: { scope: Scope; onAll: () => void; custom?: boolean; kw?: string; onClearKw?: () => void; filtered?: boolean }) {
  const { settings } = useDeckCtx();
  const msg: Record<Scope, [string, string]> = {
    new: ['Bạn đã làm hết câu ở mục này', 'Chọn Cần ôn để luyện lại câu sai, hoặc Tất cả để làm lại từ đầu.'],
    bad: settings.srs
      ? ['Hôm nay không còn câu nào cần ôn', 'Câu sai, câu đoán và câu tới hạn ôn sẽ hiện ở đây.']
      : ['Không còn câu nào cần ôn', 'Câu bạn trả lời sai sẽ xuất hiện ở đây để luyện lại.'],
    mk: ['Chưa có câu đánh dấu', 'Bấm ngôi sao trên câu hỏi để lưu câu khó.'],
    all: ['Không có câu hỏi', 'Thử chọn chương khác.'],
  };
  const k = kw?.trim();
  const [title, text] = custom ? ['Không có câu nào', 'Danh sách này đang trống.'] : k ? [`Không có câu nào khớp “${k}”`, 'Thử từ khoá khác, tắt Aa hoặc ab, hoặc chọn chương và mục khác.'] : filtered ? ['Không có câu nào khớp bộ lọc', 'Thử tắt bớt bộ lọc câu lựa chọn hoặc nhiều đáp án, hoặc chọn chương khác.'] : msg[scope];
  return (
    <div className="dk-empty">
      <h3>{title}</h3>
      <p>{text}</p>
      <button type="button" className="btn btn-primary" onClick={k && onClearKw ? onClearKw : onAll}>
        {k && onClearKw ? 'Bỏ từ khoá' : 'Xem tất cả câu'}
      </button>
    </div>
  );
}

/** A ring that fills to `value` percent. */
export function Ring({ value, tone = 'violet', size = 200, gradient = false, children }: { value: number; tone?: 'violet' | 'good' | 'low'; size?: number; gradient?: boolean; children?: ReactNode }) {
  const v = Math.max(0, Math.min(100, value));
  const gid = `dk-ring-g-${useId().replace(/:/g, '')}`;
  return (
    <div className={cn('dk-ring', `is-${tone}`, gradient && 'is-gradient')} style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" aria-hidden>
        {gradient && (
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" className="dk-ring-g1" />
              <stop offset="100%" className="dk-ring-g2" />
            </linearGradient>
          </defs>
        )}
        <circle className="dk-ring-track" cx="60" cy="60" r="52" />
        <circle className={cn('dk-ring-fill', v < 0.5 && 'is-zero')} cx="60" cy="60" r="52" pathLength={100} style={{ ['--v' as string]: v, ...(gradient ? { stroke: `url(#${gid})` } : {}) }} />
      </svg>
      <div className="dk-ring-in">{children}</div>
    </div>
  );
}

export function Banner({ label, onExit, exitLabel }: { label: string; onExit: () => void; exitLabel: string }) {
  return (
    <div className="dk-banner">
      <span>{label}</span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onExit}>
        {exitLabel}
      </button>
    </div>
  );
}

export function SelectChevron() {
  return <ChevronDown className="ic ic-xs" aria-hidden />;
}

/** Bursts of colour for a strong exam result; skipped when motion is reduced. */
export function confetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas');
  cv.className = 'dk-confetti';
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d')!;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);
  const cols = ['#2448D8', '#5B88F6', '#E7A033', '#17865B', '#CF3A31'];
  const P = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 180,
    y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 13,
    vy: -Math.random() * 13 - 4,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    w: 6 + Math.random() * 6,
    h: 4 + Math.random() * 4,
    c: cols[Math.floor(Math.random() * cols.length)],
  }));
  const t0 = performance.now();
  const step = (now: number) => {
    const el = now - t0;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of P) {
      p.vy += 0.32;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - el / 2600);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (el < 2600) requestAnimationFrame(step);
    else cv.remove();
  };
  requestAnimationFrame(step);
}

/** "Gợi ý" before answering: closed until asked for. */
export function HintToggle({ hint }: { hint?: string }) {
  const [open, setOpen] = useState(false);
  if (!hint) return null;
  return open ? (
    <div className="dk-hintbox">
      <div className="dk-tip-h">
        <Lightbulb className="ic ic-sm" />
        Gợi ý
      </div>
      <p>
        <Inline text={hint} />
      </p>
    </div>
  ) : (
    <button
      type="button"
      className="btn btn-ghost btn-sm dk-hint-btn"
      onClick={(e) => {
        e.stopPropagation();
        setOpen(true);
      }}
    >
      <Lightbulb className="ic ic-sm" />
      Gợi ý
    </button>
  );
}

/** The library's big search box: typing examples until you click in it. */
export { BigSearch } from '@/components/ui/BigSearch';

/* ─────────────────────────────── PE ─────────────────────────────── */

/** Statement or model answer: ``` code blocks kept exactly, the rest as paragraphs and "- " lists. */
export function RichBody({ text, className }: { text: string; className?: string }) {
  const blocks: Array<{ code: boolean; lang: string; lines: string[] }> = [];
  let fence = false;
  for (const line of text.split('\n')) {
    const f = /^\s*```\s*([\w#+.-]*)/.exec(line);
    if (f) {
      fence = !fence;
      blocks.push({ code: fence, lang: fence ? f[1] : '', lines: [] });
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.code === fence) last.lines.push(line);
    else blocks.push({ code: fence, lang: '', lines: [line] });
  }
  return (
    <div className={cn('dk-rich', className)}>
      {blocks
        .filter((b) => b.lines.some((l) => l.trim()) || b.code)
        .map((b, i) =>
          b.code ? (
            <pre key={i} className="dk-codeblock" data-lang={b.lang || undefined}>
              <code>{b.lines.join('\n')}</code>
            </pre>
          ) : (
            <Prose key={i} text={b.lines.join('\n').trim()} />
          ),
        )}
    </div>
  );
}

/** Paragraphs, with runs of "- " or "1. " lines inside them shown as lists, and pipe tables. */
export function Prose({ text }: { text: string }) {
  const out: ReactNode[] = [];
  text.split(/\n{2,}/).forEach((para, i) => {
    const rows = para.split('\n');
    if (rows.length >= 2 && rows.every((r) => r.trim().startsWith('|'))) {
      const cells = rows
        .filter((r) => !/^\s*\|?\s*:?-{3,}/.test(r))
        .map((r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim()));
      const [head, ...body] = cells;
      out.push(
        <div key={i} className="dk-table-wrap">
          <table className="dk-table">
            <thead>
              <tr>{head!.map((c, k) => <th key={k}><Inline text={c.replace(/^\*\*(.*)\*\*$/, '$1')} /></th>)}</tr>
            </thead>
            <tbody>
              {body.map((r, j) => (
                <tr key={j}>{r.map((c, k) => <td key={k}><Inline text={c} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      return;
    }
    let run: { kind: 'ul' | 'ol' | 'p'; lines: string[] } | null = null;
    const runs: Array<{ kind: 'ul' | 'ol' | 'p'; lines: string[] }> = [];
    for (const l of para.split('\n')) {
      const kind = /^\s*[-•*]\s+/.test(l) ? 'ul' : /^\s*\d+[.)]\s+/.test(l) ? 'ol' : 'p';
      if (!run || run.kind !== kind) runs.push((run = { kind, lines: [] }));
      run.lines.push(kind === 'ul' ? l.replace(/^\s*[-•*]\s+/, '') : kind === 'ol' ? l.replace(/^\s*\d+[.)]\s+/, '') : l);
    }
    runs.forEach((r, j) => {
      const key = `${i}-${j}`;
      if (r.kind === 'p')
        out.push(
          <p key={key}>
            {r.lines.map((l, k) => (
              <Fragment key={k}>
                {k > 0 && <br />}
                <Inline text={l} />
              </Fragment>
            ))}
          </p>,
        );
      else {
        const L = r.kind;
        out.push(
          <L key={key}>
            {r.lines.map((l, k) => (
              <li key={k}>
                <Inline text={l} />
              </li>
            ))}
          </L>,
        );
      }
    });
  });
  return <div className="dk-tipbody dk-prose">{out}</div>;
}

/** Whether each paper is folded, kept while moving between its questions. */
const folded = new Map<number, boolean>();

/**
 * The PE paper a question is about, above the question: the full statement,
 * its exam terms, and every question asked about it so the learner can move
 * between them or practise the whole paper.
 */
export function PaperCard({
  q,
  onGo,
  onPracticeAll,
  lang,
  eos,
}: {
  q: StudyQuestion;
  onGo?: (id: string) => void;
  onPracticeAll?: (ids: string[], label: string) => void;
  /** Given in the PE view: show the English and Vietnamese halves side by side. */
  lang?: Lang;
  /** EOS layout: the whole paper, always open, scrolling in its own column. */
  eos?: boolean;
}) {
  const { deck, m, state, settings } = useDeckCtx();
  const paper = q.paper != null ? m.papers.get(q.paper) : undefined;
  const [closed, setClosed] = useState(() => (paper ? (folded.get(paper.n) ?? false) : false));
  const [full, setFull] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const marks = usePaperMarks(bodyRef, paper ? `kd.marks.${deck.id}.${paper.n}` : null, [lang, full, closed, eos, paper?.n]);
  if (!paper) return null;
  const ids = m.paperQuestions.get(paper.n) ?? [];
  const { status } = makeStatus(state, settings.srs);
  const toggle = () => {
    folded.set(paper.n, !closed);
    setClosed(!closed);
  };
  // Move between papers without finishing this one.
  const all = [...m.papers.values()].filter((p) => (m.paperQuestions.get(p.n) ?? []).length > 0).sort((a, b) => a.n - b.n);
  const at = all.findIndex((p) => p.n === paper.n);
  const goPaper = (n: number) => {
    const first = (m.paperQuestions.get(n) ?? [])[0];
    if (first) onGo?.(first);
  };
  const doneIn = (n: number) => (m.paperQuestions.get(n) ?? []).filter((id) => status(id) !== 'new').length;
  const bi = lang ? splitLang(paper.body) : null;
  const shown = bi ? (lang === 'en' ? bi.en : lang === 'vi' ? bi.vi : bi.en.length > bi.vi.length ? bi.en : bi.vi) : paper.body;
  const long = !eos && (shown.length > (bi && lang === 'both' ? 1400 : 900) || shown.split('\n').length > 24);
  const isClosed = closed && !eos;
  return (
    <section className={cn('dk-paper', isClosed && 'is-closed', eos && 'is-eos')} aria-label={`Đề ${paper.n}`}>
      <header className="dk-paper-head">
        <span className="dk-paper-ic">
          <FileCode2 className="ic ic-sm" />
        </span>
        <div className="dk-paper-title">
          <small>Đề {paper.n} · {ids.length} câu</small>
          <b>{paper.title}</b>
        </div>
        {onGo && all.length > 1 && (
          <nav className="dk-paper-nav" aria-label="Chuyển đề">
            <button type="button" className="icon-btn" disabled={at <= 0} onClick={() => goPaper(all[at - 1]!.n)} aria-label="Đề trước" title="Đề trước">
              <ChevronLeft className="ic ic-sm" />
            </button>
            <Pick
              className="dk-pick dk-paper-pick"
              label="Chọn đề"
              value={String(paper.n)}
              onChange={(v) => goPaper(Number(v))}
              options={all.map((p) => {
                const d = doneIn(p.n);
                const n = (m.paperQuestions.get(p.n) ?? []).length;
                return { value: String(p.n), label: `Đề ${p.n}/${all[all.length - 1]!.n} — ${p.title}`, count: d ? undefined : n, ...(d ? { label: `Đề ${p.n}/${all[all.length - 1]!.n} — ${p.title} (đã làm ${d}/${n})` } : {}) };
              })}
            />
            <button type="button" className="icon-btn" disabled={at >= all.length - 1} onClick={() => goPaper(all[at + 1]!.n)} aria-label="Đề sau" title="Đề sau">
              <ChevronRight className="ic ic-sm" />
            </button>
          </nav>
        )}
        {marks.count > 0 && (
          <button type="button" className="icon-btn dk-paper-unmark" onClick={marks.clear} aria-label={`Bỏ ${marks.count} gạch chân trong đề`} data-tip-pos="below" data-tip={`Bỏ hết gạch chân (${marks.count})`}>
            <Eraser className="ic ic-sm" />
          </button>
        )}
        {!eos && <button type="button" className="icon-btn" onClick={toggle} aria-expanded={!closed} aria-label={closed ? 'Mở đề' : 'Thu gọn đề'} data-tip-pos="below" data-tip={closed ? 'Mở đề' : 'Thu gọn đề'}>
          {closed ? <ChevronDown className="ic ic-sm" /> : <ChevronUp className="ic ic-sm" />}
        </button>}
      </header>
      {!isClosed && (
        <>
          <div ref={bodyRef} className={cn('dk-paper-body', long && !full && 'is-clipped', bi && 'is-pe', marks.on && 'is-markable')}>
            {bi ? (
              <>
                {bi.head && <RichBody text={bi.head} className="pe-head" />}
                <Bilingual parts={bi} lang={lang!} />
              </>
            ) : (
              <RichBody text={paper.body} />
            )}
          </div>
          {long && (
            <button type="button" className="btn btn-ghost btn-sm dk-paper-more" onClick={() => setFull((f) => !f)}>
              {full ? <Minimize2 className="ic ic-xs" /> : <Maximize2 className="ic ic-xs" />}
              {full ? 'Thu ngắn đề' : 'Xem toàn bộ đề'}
            </button>
          )}
        </>
      )}
      {ids.length > 1 && (
        <footer className="dk-paper-qs">
          <span>Câu trong đề</span>
          <div>
            {ids.map((id) => {
              const st = status(id);
              return (
                <button
                  key={id}
                  type="button"
                  className={cn('dk-paper-q', id === q.id && 'is-cur', st !== 'new' && `is-${st}`)}
                  aria-current={id === q.id ? 'true' : undefined}
                  disabled={!onGo || id === q.id}
                  onClick={() => onGo?.(id)}
                >
                  {m.QI.get(id)?.written ? <BookOpenCheck className="ic ic-xs" /> : <ListChecks className="ic ic-xs" />}
                  {id}
                </button>
              );
            })}
          </div>
          {onPracticeAll && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPracticeAll(ids, `Đang luyện Đề ${paper.n}: ${paper.title}`)}>
              Luyện cả đề
            </button>
          )}
        </footer>
      )}
      {marks.toolbar}
    </section>
  );
}

/** The model answer of a written question. */
export function Solution({ q, title = 'Lời giải mẫu' }: { q: StudyQuestion; title?: string }) {
  if (!q.solution) return null;
  return (
    <div className="dk-solution">
      <div className="dk-tip-h">
        <BookOpenCheck className="ic ic-sm" />
        {title}
      </div>
      <RichBody text={q.solution} />
    </div>
  );
}

/** How to set out a written answer, without the answer. */
export function Frame({ q, title = 'Khung làm bài' }: { q: StudyQuestion; title?: string }) {
  if (!q.frame) return null;
  return (
    <div className="dk-frame">
      <div className="dk-tip-h">
        <LayoutTemplate className="ic ic-sm" />
        {title}
      </div>
      <RichBody text={q.frame} />
    </div>
  );
}

/** A question's text: written (PE) ones may hold lists and tables. */
export function QuestionText({ q, terms, small }: { q: StudyQuestion; terms?: string[]; small?: boolean }) {
  if (q.written && !terms?.length) return <RichBody text={q.text} className={cn('dk-qrich', small && 'is-sm')} />;
  return <QText text={q.text} terms={terms} small={small} as={small ? 'h3' : 'h2'} />;
}

/** Tags at the top of a question: chapter (or PE), paper, written. */
export function KindTags({ q }: { q: StudyQuestion }) {
  const { m } = useDeckCtx();
  const ch = m.chapterTag(q.chapter);
  return (
    <>
      {ch && <span className={cn('dk-tag', ch === 'PE' && 'is-pe')}>{ch}</span>}
      {q.paper != null && <span className="dk-tag is-paper">Đề {q.paper}</span>}
      {q.written && <span className="dk-tag is-written">Tự luận</span>}
    </>
  );
}
