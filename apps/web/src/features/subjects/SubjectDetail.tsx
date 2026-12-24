import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, ChevronDown, CircleCheckBig, Clock, Info, Layers, Lightbulb, ListChecks, Lock, Timer, X } from 'lucide-react';
import { describeCriterion, evaluatePassCriteria, gradeBandFor, type CurriculumSubjectDto, type PassCriteriaValues, type PlannerResult, type SubjectStatus } from '@kaned/shared';
import { Skeleton } from '@/components/ui/Feedback';
import { useSubject } from '@/features/catalog/queries';
import { useDeckOutOfSource, useDecks } from '@/features/decks/api';
import { srsOn, summaryCounts } from '@/features/decks/model';
import { LockRow, useLockGate } from '@/features/decks/lockGate';
import type { DeckSummaryDto } from '@kaned/shared';
import { isInvalidScore, parseScore, type DraftEntry } from '@/features/grades/queries';
import { cn } from '@/lib/cn';
import { fmtRelative } from '@/lib/format';
import { RequirementList } from './RequirementList';
import { PassCriteriaPanel } from './PassCriteriaPanel';
import { AssessmentPanel } from './AssessmentPanel';
import { RichText } from '@/components/ui/RichText';
import { STATUS } from './status';
import { SubjectDocuments } from './SubjectDocuments';
import { AlternativesPanel, CourseraPanel, courseraBonus, DIFFICULTY_LABEL, Difficulty, parseAssessmentText, studyYear, TraitChips } from './Traits';
import { useSheetDrag } from './sheetDrag';

/** A topic may carry a link: "MOOC 1: … | https://…" or a URL anywhere in the line. */
function splitTopicLink(t: string): { text: string; url: string | null } {
  const m = t.match(/https?:\/\/[^\s|)]+/);
  if (!m) return { text: t, url: null };
  const text = t.replace(m[0], '').replace(/\s*[|—–-]\s*$/, '').replace(/^\s*[|—–-]\s*/, '').trim();
  return { text: text || m[0], url: m[0] };
}

export function SubjectDetail({
  subject,
  result,
  entry,
  passMark,
  statusByCode,
  softUnlocks,
  onScore,
  onInProgress,
  onCriteria,
  onTakenAs,
  onPick,
  onClose,
  startTab = 'main',
}: {
  subject: CurriculumSubjectDto;
  result: PlannerResult;
  entry: DraftEntry | undefined;
  passMark: number;
  statusByCode: Map<string, SubjectStatus>;
  /** Later subjects this score already satisfies even though it is not a pass. */
  softUnlocks: string[];
  onScore: (value: string) => void;
  onInProgress: (value: boolean) => void;
  onCriteria: (value: PassCriteriaValues) => void;
  onTakenAs?: (code: string | null) => void;
  onPick: (code: string) => void;
  onClose?: () => void;
  /** Open on the scores instead, when a score is what is asked for. */
  startTab?: 'main' | 'detail';
}) {
  const { data: detail, isLoading } = useSubject(subject.code);
  const { data: decks = [] } = useDecks({ subjectId: subject.id });
  const status = STATUS[result.status];
  const raw = entry?.score ?? '';
  const score = parseScore(raw);
  const invalid = isInvalidScore(raw);
  const band = score !== null && !entry?.inProgress ? gradeBandFor(score) : null;
  const known = new Set(statusByCode.keys());
  const criteria = subject.passCriteria ?? [];
  const scheme = subject.assessmentScheme ?? [];
  const crit = evaluatePassCriteria(criteria, entry?.inProgress ? null : score, entry?.criteria, scheme, passMark);
  const [tab, setTab] = useState<'main' | 'detail'>(startTab);
  const unmet = crit.checks.filter((c) => c.state !== 'ok').map((c) => (c.state === 'retake' ? `${c.text} (còn thi lại lần 2)` : c.text));

  const updatedAt = detail?.updatedAt ?? subject.updatedAt;
  const year = studyYear(subject.termNo, subject.university?.code);
  const hasTraits = Boolean(subject.coursera || subject.hardPass || subject.block3Rare || subject.choiceGroup);

  // Once the title has scrolled away, the bar at the top says which subject this is.
  const scroller = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!title.current || !scroller.current) return;
    const io = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting), { root: scroller.current });
    io.observe(title.current);
    return () => io.disconnect();
  }, []);
  const bar = useRef<HTMLDivElement>(null);
  useSheetDrag(bar, onClose);
  const open = (t: 'main' | 'detail') => {
    setTab(t);
    // Start the other tab from its beginning, with the title out of the way if it already was.
    const el = scroller.current;
    const tabs = el?.querySelector<HTMLElement>('.sd-tabs');
    const head = el?.querySelector<HTMLElement>('.sd-head');
    if (el && tabs && head) el.scrollTop = Math.min(el.scrollTop, head.offsetHeight);
  };

  return (
    <article className="sd" aria-label={`Chi tiết ${subject.code}`}>
      <div className={cn('sd-bar', away && 'is-away')} ref={bar}>
        <span className="sd-grab" aria-hidden />
        <span className="sd-code">{subject.code}</span>
        <span className="sd-bar-title" aria-hidden>
          {subject.nameVi}
        </span>
        <span className={cn('sd-status', `is-${status.tone}`)}>
          <status.icon className="ic ic-xs" aria-hidden />
          {status.label}
        </span>
        {onClose && (
          <button type="button" className="sd-close" onClick={onClose} aria-label="Đóng chi tiết">
            <X className="ic" />
          </button>
        )}
      </div>

      <div className="sd-scroll" ref={scroller}>
        <header className="sd-head">
          <h2 className="sd-title" ref={title}>
            {subject.nameVi}
          </h2>
          <p className="sd-en">{subject.name}</p>
          {hasTraits && (
            <div className="sd-traits">
              {subject.choiceGroup && <span className="st-chip">Chọn 1 trong nhóm</span>}
              <TraitChips s={subject} />
            </div>
          )}
          <dl className="sd-glance">
            <div>
              <dt>Tín chỉ</dt>
              <dd>{subject.credits}</dd>
            </div>
            <div>
              <dt>Học vào</dt>
              <dd>
                {subject.termNo ? `Kỳ ${subject.termNo}` : 'Tự chọn'}
                {year ? <small>năm {year}</small> : null}
              </dd>
            </div>
            <div>
              <dt>Loại</dt>
              <dd>{subject.outside ? 'Ngoài CT' : subject.choiceGroup ? 'Chọn 1' : subject.isRequired ? 'Bắt buộc' : 'Tự chọn'}</dd>
            </div>
            {subject.difficulty ? (
              <div>
                <dt>Độ khó</dt>
                <dd className="sd-diff">
                  {DIFFICULTY_LABEL[subject.difficulty]}
                  <Difficulty level={subject.difficulty} compact />
                </dd>
              </div>
            ) : null}
          </dl>
        </header>

        <nav className="sd-tabs" role="tablist" aria-label="Phần của môn">
          <button type="button" role="tab" aria-selected={tab === 'main'} onClick={() => open('main')}>
            Thông tin &amp; điều kiện
          </button>
          <button type="button" role="tab" aria-selected={tab === 'detail'} onClick={() => open('detail')}>
            Bảng điểm
            {scheme.length > 0 && <span className="sd-count">{scheme.length} cột</span>}
          </button>
        </nav>

      {tab === 'detail' ? (
        <>
      <section className={cn('sd-grade', band && (score! >= passMark ? (criteria.length > 0 && !crit.met ? 'is-wait' : 'is-pass') : 'is-fail'), entry?.inProgress && 'is-progress')} aria-label="Điểm của bạn">
        <div className="sd-grade-top">
          <label htmlFor="sd-score" className="sd-h">
            Điểm tổng
          </label>
          <label className="sd-switch">
            Đang học kỳ này
            <input type="checkbox" role="switch" className="switch" checked={Boolean(entry?.inProgress)} onChange={(e) => onInProgress(e.target.checked)} />
          </label>
        </div>

        <div className="sd-grade-body">
          <div className={cn('sd-score-box', invalid && 'invalid')}>
            <input
              id="sd-score"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.0"
              value={entry?.inProgress ? '' : raw}
              disabled={entry?.inProgress}
              onChange={(e) => onScore(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              aria-describedby="sd-score-hint"
              aria-invalid={invalid || undefined}
            />
            <span className="sd-of">/ 10</span>
          </div>
          <dl className="sd-glance sd-grade-out" aria-live="polite">
            <div>
              <dt>Điểm chữ</dt>
              <dd>{band ? band.letter : '–'}</dd>
            </div>
            <div>
              <dt>Hệ 4</dt>
              <dd>{band ? band.gpa4.toFixed(1) : '–'}</dd>
            </div>
            <div>
              <dt>Kết quả</dt>
              <dd className="sd-verdict">{entry?.inProgress ? 'Đang học' : !band ? '–' : score! < passMark ? 'Chưa qua' : criteria.length > 0 && !crit.met ? 'Chờ điều kiện' : 'Qua môn'}</dd>
            </div>
          </dl>
        </div>

        {band && (
          <div className="sd-scale" aria-hidden>
            <i style={{ width: `${Math.min(100, score! * 10)}%` }} />
            <span style={{ left: `${passMark * 10}%` }}>đạt {passMark.toFixed(1)}</span>
          </div>
        )}

        <p className={cn('sd-note', invalid && 'is-bad')} id="sd-score-hint">
          {invalid ? (
            'Điểm phải là số từ 0 đến 10.'
          ) : entry?.inProgress ? (
            <>Các môn cần {subject.code} sẽ chờ tới khi có điểm.</>
          ) : !band ? (
            <>
              Nhập điểm hệ 10 để xem điểm chữ, hệ 4 và các môn được mở.
              {(scheme.length > 0 || criteria.length > 0) && ' Chưa có điểm tổng thì nhập điểm thành phần bên dưới để tính.'}
            </>
          ) : score! >= passMark && criteria.length > 0 && !crit.met ? (
            <>Điểm đủ nhưng còn thiếu: {unmet.join(', ')}.</>
          ) : score! < passMark && softUnlocks.length > 0 ? (
            <>
              Vẫn đủ điều kiện “≥ 4.0” để học{' '}
              {softUnlocks.map((c, i) => (
                <span key={c}>
                  {i > 0 && ', '}
                  <button type="button" className="req-code" onClick={() => onPick(c)}>
                    {c}
                  </button>
                </span>
              ))}
              .
            </>
          ) : null}
        </p>
      </section>

      {scheme.length > 0 && (
        <section className="sd-sec">
          <h3 className="sd-h">
            Cơ cấu điểm
          </h3>
          <AssessmentPanel
            scheme={scheme}
            values={entry?.criteria ?? {}}
            onChange={onCriteria}
            passMark={passMark}
            score={entry?.inProgress ? null : score}
            onUseTotal={(t) => onScore(String(t))}
            bonus={courseraBonus(subject, entry?.criteria)}
          />
        </section>
      )}

      {criteria.length > 0 && (
        <section className="sd-sec">
          <h3 className="sd-h">
            Điều kiện qua môn
            <span className={cn('sd-count', crit.met && 'is-ok')}>
              {crit.checks.filter((c) => c.state === 'ok').length}/{crit.checks.length}
            </span>
          </h3>
          <PassCriteriaPanel result={crit} criteria={criteria} values={entry?.criteria ?? {}} onChange={onCriteria} />
        </section>
      )}
        </>
      ) : (
        <>
      <div className="sd-cond">
        <CourseraPanel s={subject} values={entry?.criteria ?? {}} onChange={onCriteria} />
        {onTakenAs && <AlternativesPanel s={subject} takenAs={entry?.takenAs} onChange={onTakenAs} />}
      </div>

      <section className="sd-sec">
        <h3 className="sd-h">
          Điều kiện để học môn này
        </h3>
        {result.checks.length ? (
          <RequirementList checks={result.checks} known={known} onPick={onPick} />
        ) : (
          <p className="sd-empty">Không có điều kiện tiên quyết. Học được ngay từ kỳ {subject.termNo ?? 1}.</p>
        )}
      </section>

      {result.unlocks.length > 0 && (
        <section className="sd-sec">
          <h3 className="sd-h">
            Môn này mở khoá
          </h3>
          <div className="sd-unlocks">
            {result.unlocks.map((code) => {
              const st = statusByCode.get(code);
              return (
                <button key={code} type="button" className={cn('unlock', st && `st-${st}`)} onClick={() => onPick(code)}>
                  {st && (() => { const S = STATUS[st].icon; return <S className="ic ic-xs" />; })()}
                  {code}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="sd-sec">
        <h3 className="sd-h">
          Môn này học gì
        </h3>
        {isLoading ? (
          <>
            <Skeleton style={{ height: 13, width: '95%' }} />
            <Skeleton style={{ height: 13, width: '80%', marginTop: 8 }} />
          </>
        ) : (
          <>
            {detail?.description ? <RichText className="sd-desc" text={detail.description} /> : <p className="sd-empty">Môn chưa có mô tả.</p>}
            {detail?.topics && detail.topics.length > 0 && <Topics topics={detail.topics} />}
          </>
        )}
      </section>

      {detail?.outcomes && detail.outcomes.length > 0 && (
        <section className="sd-sec">
          <h3 className="sd-h">
            Học xong làm được gì
          </h3>
          <ul className="sd-outcomes">
            {detail.outcomes.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </section>
      )}

      {(detail?.assessment || criteria.length > 0) && (
        <section className="sd-sec">
          <h3 className="sd-h">
            Cách đánh giá
          </h3>
          {detail?.assessment &&
            (() => {
              const rows = parseAssessmentText(detail.assessment);
              if (!rows) return <p className="sd-desc sd-pre">{detail.assessment}</p>;
              const total = rows.reduce((n, r) => n + r.weight, 0);
              return (
                <ul className="sd-weights">
                  {rows.map((r) => (
                    <li key={r.name}>
                      <span className="sd-w-name">{r.name}</span>
                      <span className="sd-w-bar" aria-hidden>
                        <i style={{ width: `${Math.min(100, (r.weight / Math.max(total, 100)) * 100)}%` }} />
                      </span>
                      <b>{r.weight}%</b>
                    </li>
                  ))}
                </ul>
              );
            })()}
          {criteria.length > 0 && (
            <div className="sd-rules">
              <h4>Điều kiện qua môn</h4>
              <ul>
                {criteria.map((c, i) => (
                  <li key={i}>
                    <Check className="ic ic-xs" aria-hidden />
                    {describeCriterion(c)}
                  </li>
                ))}
              </ul>
              <button type="button" className="sd-to-detail" onClick={() => open('detail')}>
                Nhập điểm thành phần để kiểm tra
              </button>
            </div>
          )}
        </section>
      )}

      {decks[0] ? (
        <DeckTrend deckId={decks[0].id} />
      ) : (
        <section className="sd-sec sd-trend">
          <h3 className="sd-h">
            Xu hướng đề
          </h3>
          <p className="sd-empty">Môn này chưa có bộ đề nên chưa có số liệu câu ngoài luồng.</p>
        </section>
      )}

      <section className="sd-sec">
        <h3 className="sd-h">
          Tài liệu
          <span className="sd-count">{detail?.documentCount ?? subject.documentCount ?? 0}</span>
        </h3>
        <SubjectDocuments subjectId={subject.id} universityId={subject.universityId} />
        <div className="sd-doc-actions">
          <Link className="btn btn-secondary btn-sm" to={`/app/library?subjectId=${subject.id}`}>
            Mở trong thư viện
          </Link>
          <Link className="btn btn-ghost btn-sm" to={`/app/upload?university=${subject.universityId}&subject=${subject.id}`}>
            Chia sẻ tài liệu
          </Link>
        </div>
      </section>

      {/* Flashcards are learning material too: they sit with the documents. */}
      {decks.length > 0 && (
        <section className="sd-sec" aria-label="Luyện đề của môn">
          <h3 className="sd-h">
            Luyện đề môn này
            <span className="sd-count">{decks.length}</span>
          </h3>
          <div className="sd-deck-list">
            {decks.map((d) => (
              <SubjectDeckRow key={d.id} d={d} />
            ))}
          </div>
        </section>
      )}

      <section className="sd-sec">
        <h3 className="sd-h">Thông tin khác</h3>
        <dl className="sd-facts">
          <div>
            <dt>Loại môn</dt>
            <dd>{subject.outside ? 'Ngoài chương trình, cần qua để tốt nghiệp' : subject.choiceGroup ? 'Chọn 1 trong nhóm' : subject.isRequired ? 'Bắt buộc' : 'Tự chọn'}</dd>
          </div>
          <div>
            <dt>Ngành</dt>
            <dd>{detail?.majors?.length ? detail.majors.map((m) => m.major.nameVi ?? m.major.name).join(', ') : 'Chưa có'}</dd>
          </div>
          <div>
            <dt>Trường</dt>
            <dd>{detail?.university?.nameVi ?? subject.university?.nameVi ?? subject.university?.code ?? 'Chưa có'}</dd>
          </div>
          {updatedAt && (
            <div>
              <dt>Cập nhật</dt>
              <dd title={new Date(updatedAt).toLocaleString('vi-VN')}>{fmtRelative(updatedAt)}</dd>
            </div>
          )}
        </dl>
      </section>
        </>
      )}
      </div>
    </article>
  );
}

const TOPICS_SHOWN = 8;
/** What the subject covers, in order. A long list opens in full on request. */
function Topics({ topics }: { topics: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all || topics.length <= TOPICS_SHOWN + 2 ? topics : topics.slice(0, TOPICS_SHOWN);
  return (
    <>
      <ol className="sd-topics">
        {shown.map((t) => {
          const { text, url } = splitTopicLink(t);
          return (
            <li key={t}>
              {url ? (
                <a href={url} target="_blank" rel="noopener noreferrer">
                  {text}
                  <ArrowUpRight className="ic ic-xs" aria-label="(mở trang khác)" />
                </a>
              ) : (
                text
              )}
            </li>
          );
        })}
      </ol>
      {shown.length < topics.length && (
        <button type="button" className="sd-more" onClick={() => setAll(true)}>
          Xem đủ {topics.length} chủ đề <ChevronDown className="ic ic-xs" aria-hidden />
        </button>
      )}
    </>
  );
}

/** What "câu ngoài luồng" means: the tooltip and the label of the info button beside it. */
const OOS_HELP = 'Câu ngoài luồng: câu chưa từng xuất hiện trong đề FE các kỳ trước. Tỉ lệ càng cao, học thuộc đề cũ càng ít tác dụng.';

/**
 * One deck under "Luyện đề môn này", with the same lock logic as the deck card on
 * /app/flashcards: a locked deck shows how to open it, and every way in opens the
 * unlock dialog, then goes on to where the learner was heading.
 */
function SubjectDeckRow({ d }: { d: DeckSummaryDto }) {
  const { locked, gate, dialog } = useLockGate(d);
  const href = `/app/flashcards/${d.id}`;
  const ok = !locked && d.progress?.seen ? Math.round((summaryCounts(d.progress, srsOn()).ok / Math.max(1, d.questionCount)) * 100) : null;
  return (
    <article className={cn('sd-deck', locked && 'is-locked')}>
      {dialog}
      <div className="sd-deck-info">
        <Link to={href} className="sd-deck-title" onClick={gate(href)} title={d.title}>
          <b>{d.title}</b>
        </Link>
        <div className="sd-deck-meta">
          {locked && (
            <span className="sd-deck-locked">
              <Lock className="ic ic-xs" aria-hidden />
              Chưa mở khoá
            </span>
          )}
          <span>
            <ListChecks className="ic ic-xs" aria-hidden />
            {d.questionCount} câu
          </span>
          {d.tipCount > 0 && (
            <span>
              <Lightbulb className="ic ic-xs" aria-hidden />
              {d.tipCount} mẹo
            </span>
          )}
          <span>
            <Clock className="ic ic-xs" aria-hidden />
            cập nhật {fmtRelative(d.updatedAt)}
          </span>
        </div>
        {ok !== null && (
          <div className="sd-deck-prog">
            <span className="sd-deck-bar" aria-hidden>
              <i style={{ width: `${ok}%` }} />
            </span>
            <small>Đã thuộc {ok}%</small>
          </div>
        )}
      </div>
      {locked ? (
        <div className="sd-deck-lock">
          <LockRow d={d} onOpen={gate(href)} />
          <LockRow d={d} onOpen={gate(href)} compact />
        </div>
      ) : (
        <nav className="sd-deck-modes" aria-label={`Mở nhanh ${d.title}`}>
          <Link to={`${href}/practice`} className="is-primary">
            <CircleCheckBig className="ic ic-xs" aria-hidden />
            {ok !== null ? 'Ôn tiếp' : 'Luyện tập'}
          </Link>
          <Link to={`${href}/flip`}>
            <Layers className="ic ic-xs" aria-hidden />
            Lật thẻ
          </Link>
          <Link to={`${href}/exam`}>
            <Timer className="ic ic-xs" aria-hidden />
            Thi thử
          </Link>
        </nav>
      )}
    </article>
  );
}

const SITTING: Record<string, string> = { STD: 'Thi thường', RE: 'Thi lại', B5: 'Block 5', B5_RE: 'Block 5 thi lại' };
const pctOf = (r: number) => `${Math.round(r * 100)}%`;

/**
 * Xu hướng đề: how much of each FE sitting was new (never in an earlier term's FE), newest term
 * first, only the sittings that exist; the mean and how the latest regular sitting moved.
 */
function DeckTrend({ deckId }: { deckId: string }) {
  const { data: board } = useDeckOutOfSource(deckId);
  // Three terms tall; older terms scroll inside.
  const listRef = useRef<HTMLOListElement>(null);
  const [maxH, setMaxH] = useState<number | undefined>();
  useLayoutEffect(() => {
    const items = listRef.current ? [...listRef.current.children] : [];
    if (items.length <= 3) return setMaxH(undefined);
    const top = (items[0] as HTMLElement).offsetTop;
    const third = items[2] as HTMLElement;
    setMaxH(third.offsetTop + third.offsetHeight - top);
  }, [board]);
  if (!board) return null;
  const rows = [...board.rows].reverse().map((r) => ({ term: r.term, cells: r.cells.filter((c): c is NonNullable<typeof c> => Boolean(c)) })).filter((r) => r.cells.length);
  const std = board.rows.map((r) => r.cells[0]).filter((c): c is NonNullable<typeof c> => Boolean(c));
  const move = std.length >= 2 ? std[std.length - 1]!.rate - std[std.length - 2]!.rate : null;
  const level = board.mean == null ? null : board.mean >= 0.35 ? 'Nhiều câu mới' : board.mean >= 0.15 ? 'Có câu mới' : 'Ít câu mới';
  return (
    <section className="sd-sec sd-trend">
      <h3 className="sd-h">
        Xu hướng đề
      </h3>
      {board.mean == null || !rows.length ? (
        <p className="sd-empty">Bộ đề chưa gắn kỳ thi cho câu FE nên chưa tính được.</p>
      ) : (
        <div className="xt-card">
          <div className="xt-head">
            <div className="xt-mean">
              <strong>{pctOf(board.mean)}</strong>
              <span className="xt-mean-t">
                <span className="xt-nw">
                  câu ngoài luồng
                  <button type="button" className="xt-info" data-tip={OOS_HELP} data-tip-pos="below" aria-label={OOS_HELP}>
                    <Info className="ic ic-xs" aria-hidden />
                  </button>
                </span>{' '}
                <span className="xt-nw">trung bình mỗi đề FE</span>
              </span>
            </div>
            <div className="xt-tags">
              {level && <span className={cn('xt-tag', board.mean >= 0.35 ? 'is-high' : board.mean >= 0.15 ? 'is-mid' : 'is-low')}>{level}</span>}
              {move !== null && Math.abs(move) >= 0.01 && (
                <span className={cn('xt-tag', move > 0 ? 'is-up' : 'is-down')}>
                  {move > 0 ? '↑' : '↓'} {Math.round(Math.abs(move) * 100)} điểm so với kỳ trước
                </span>
              )}
            </div>
          </div>
          <ol ref={listRef} className={cn('xt-rows', maxH !== undefined && 'is-scroll')} style={maxH !== undefined ? { maxHeight: maxH } : undefined} tabIndex={maxH !== undefined ? 0 : undefined} aria-label="Tỉ lệ câu ngoài luồng theo kỳ">
            {rows.map((r, i) => (
              <li key={r.term}>
                <span className="xt-term">
                  {r.term}
                  {i === 0 && <small>mới nhất</small>}
                </span>
                <div className="xt-cells">
                  {r.cells.map((c) => (
                    <div key={c.code} className="xt-cell" title={`${SITTING[c.column]} ${r.term}: ${c.out}/${c.total} câu chưa từng ra ở kỳ trước`}>
                      <span className="xt-label">{SITTING[c.column]}</span>
                      <span className="xt-bar" aria-hidden>
                        <i style={{ width: `${Math.max(2, Math.round(c.rate * 100))}%` }} />
                      </span>
                      <b>{pctOf(c.rate)}</b>
                      <small>
                        {c.out}/{c.total}
                      </small>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          {rows.length > 3 && <p className="xt-more">{rows.length} kỳ - cuộn trong khung để xem các kỳ cũ hơn</p>}
        </div>
      )}
    </section>
  );
}
