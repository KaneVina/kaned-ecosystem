import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, BadgeCheck, BookOpen, Calculator, CalendarDays, ChartPie, Check, ChevronDown, ChevronRight, CircleCheckBig, ClipboardCheck, Clock, FileText, Gauge, GraduationCap, Hash, Info, Layers, Lightbulb, ListChecks, ListTree, Lock, Pencil, RotateCcw, Route, School, Table2, Tags, Timer, TrendingUp, X } from 'lucide-react';
import { describeCompletion, evaluatePassCriteria, gradeBandFor, type CurriculumSubjectDto, type PassCriteriaValues, type PlannerResult, type SubjectStatus } from '@kaned/shared';
import { Skeleton } from '@/components/ui/Feedback';
import { useSubject } from '@/features/catalog/queries';
import { useDeckOutOfSource, useDecks } from '@/features/decks/api';
import { OOS_HELP } from '@/features/decks/oosHelp';
import { srsOn, summaryCounts } from '@/features/decks/model';
import { LockRow, useLockGate } from '@/features/decks/lockGate';
import type { DeckSummaryDto } from '@kaned/shared';
import { isInvalidScore, parseScore, type DraftEntry } from '@/features/grades/queries';
import { cn } from '@/lib/cn';
import { fmtRelative } from '@/lib/format';
import { PassCriteriaPanel } from './PassCriteriaPanel';
import { AssessmentPanel } from './AssessmentPanel';
import { RichText } from '@/components/ui/RichText';
import { STATUS } from './status';
import { SubjectDocuments } from './SubjectDocuments';
import { AlternativesPanel, CourseraPanel, courseraBonus, Difficulty, studyYear, subjectTags, type SubjectTag } from './Traits';
import { isFinalPart, parseAssessmentText } from './assessmentText';
import { SubjectPath } from './SubjectPath';
import { GradeRuler, PartsStrip, type Part } from './ScoreParts';
import { useSheetDrag } from './sheetDrag';

/** A topic may carry a link: "MOOC 1: … | https://…" or a URL anywhere in the line. */
function splitTopicLink(t: string): { text: string; url: string | null } {
  const m = t.match(/https?:\/\/[^\s|)]+/);
  if (!m) return { text: t, url: null };
  const text = t.replace(m[0], '').replace(/\s*[|—–-]\s*$/, '').replace(/^\s*[|—–-]\s*/, '').trim();
  return { text: text || m[0], url: m[0] };
}

/** "Vắng không quá…" inside a sentence; a subject code or "LAB" keeps its capitals. */
const lowerFirst = (t: string) => (/^\p{Lu}[\p{Lu}\d]/u.test(t) ? t : t.charAt(0).toLocaleLowerCase('vi') + t.slice(1));

type Tab = 'overview' | 'score' | 'docs';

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
  subjectOf,
  startTab = 'overview',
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
  startTab?: Tab;
  /** Any subject of the programme by its code, for names on the path. */
  subjectOf: (code: string) => CurriculumSubjectDto | undefined;
}) {
  const { data: detail, isLoading } = useSubject(subject.code);
  const { data: decks = [] } = useDecks({ subjectId: subject.id });
  const status = STATUS[result.status];
  const raw = entry?.score ?? '';
  const score = parseScore(raw);
  const invalid = isInvalidScore(raw);
  const band = score !== null && !entry?.inProgress ? gradeBandFor(score) : null;
  const criteria = subject.passCriteria ?? [];
  const scheme = subject.assessmentScheme ?? [];
  const crit = evaluatePassCriteria(criteria, entry?.inProgress ? null : score, entry?.criteria, scheme, passMark);
  const [tab, setTab] = useState<Tab>(startTab);
  const unmet = crit.checks.filter((c) => c.state !== 'ok').map((c) => (c.state === 'retake' ? `${c.text} (còn thi lại lần 2)` : c.text));

  const updatedAt = detail?.updatedAt ?? subject.updatedAt;
  const year = studyYear(subject.termNo, subject.university?.code);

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
  const open = (t: Tab) => {
    setTab(t);
    // The other tab starts from its beginning; the cover stays out of the way if it already was.
    const el = scroller.current;
    const cover = el?.querySelector<HTMLElement>('.sd-cover');
    if (el && cover) el.scrollTop = Math.min(el.scrollTop, cover.offsetHeight);
  };

  // Straight to one line of either tab: the condition or the note that was pressed, marked for a moment.
  const [goal, setGoal] = useState<{ find: string } | null>(null);
  const goTo = (t: Tab, find: string) => {
    setTab(t);
    setGoal({ find });
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    const at = goal && el?.querySelector<HTMLElement>(goal.find);
    if (!el || !at) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollTop + at.getBoundingClientRect().top - el.getBoundingClientRect().top - 160, behavior: still ? 'instant' : 'smooth' });
    at.animate([{ backgroundColor: 'var(--brand-100)' }, { backgroundColor: 'var(--brand-100)', offset: 0.6 }, { backgroundColor: 'transparent' }], { duration: 1600 });
    // On a phone this would throw the keyboard over what was just brought up.
    if (window.matchMedia('(hover: hover)').matches) at.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
  }, [goal]);

  const missing = result.checks.filter((c) => !c.ok);
  const answer: { title: string; why: string } =
    result.status === 'passed'
      ? { title: 'Đã qua môn', why: result.unlocks.length ? `Bạn đi tiếp được các môn cần ${subject.code}.` : '' }
      : result.status === 'in_progress'
        ? { title: 'Đang học kỳ này', why: `Các môn cần ${subject.code} sẽ mở khi có điểm.` }
        : result.status === 'failed'
          ? score !== null && score >= passMark
            ? { title: 'Đủ điểm nhưng chưa qua', why: `Còn ${unmet.length} điều kiện: ${unmet.map(lowerFirst).join('; ')}.` }
            : { title: 'Chưa qua, cần học lại', why: score !== null ? `Được ${score}, cần từ ${passMark.toFixed(1)}.` : `Cần từ ${passMark.toFixed(1)}.` }
          : result.status === 'blocked'
            ? { title: 'Chưa học được', why: `Còn vướng ${missing.length} điều kiện: ${missing.map((c) => lowerFirst(c.text)).join('; ')}.` }
            : { title: 'Học được ngay', why: result.checks.length ? `Bạn đã đủ ${result.checks.length > 1 ? `cả ${result.checks.length} ` : ''}điều kiện.` : 'Không cần học trước môn nào.' };

  // What the score is made of: the assessment table when there is one, else the syllabus text.
  const parts: Part[] = scheme.length
    ? scheme.filter((i) => !i.group || !scheme.some((x) => x.id === i.group)).map((i) => ({ name: i.name, weight: i.weight, final: i.type === 'final', rule: describeCompletion(i) }))
    : (detail?.assessment ? (parseAssessmentText(detail.assessment) ?? []) : []).map((r) => ({ ...r, final: isFinalPart(r.name) }));
  const tags = subjectTags(subject, result.late);
  const docCount = detail?.documentCount ?? subject.documentCount ?? 0;
  const TABS: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Tổng quan' },
    { id: 'score', label: 'Bảng điểm' },
    { id: 'docs', label: 'Tài liệu', count: docCount + decks.length },
  ];

  return (
    <article className={cn('sd', `is-${result.status}`)} aria-label={`Chi tiết ${subject.code}`}>
      <div className={cn('sd-bar', away && 'is-away')} ref={bar}>
        <span className="sd-grab" aria-hidden />
        <p className="sd-bar-title" aria-hidden>
          <b>{subject.code}</b>
          <span>{subject.nameVi}</span>
        </p>
        <TagRow tags={tags} difficulty={subject.difficulty} />
        {onClose && (
          <button type="button" className="sd-close" onClick={onClose} aria-label="Đóng chi tiết">
            <X className="ic" />
          </button>
        )}
      </div>

      <div className="sd-scroll" ref={scroller}>
        <header className="sd-cover">
          <div className="sd-cover-main">
            <div>
              <h2 ref={title}>
                <span className="sd-code">{subject.code}</span>
                <span className="sd-title">{subject.nameVi}</span>
              </h2>
              <p className="sd-en">{subject.name}</p>
            </div>
            {band && (
              <p className="sd-mine" aria-label={`Điểm của bạn ${score}, loại ${band.letter}`}>
                <b>{score}</b>
                <span>điểm {band.letter}</span>
              </p>
            )}
          </div>
          <div className="sd-tagline">
            <TagRow tags={tags} difficulty={subject.difficulty} onPick={(id) => goTo('overview', `[data-tag="${id}"]`)} />
            {updatedAt && (
              <p className="sd-updated">
                <Clock className="ic" aria-hidden />
                <span>
                  Cập nhật <time title={new Date(updatedAt).toLocaleString('vi-VN')}>{fmtRelative(updatedAt)}</time>
                </span>
              </p>
            )}
          </div>
          <div className="sd-answer">
            <status.icon className="ic" aria-hidden />
            <p>
              <b>{answer.title}.</b> {answer.why}
            </p>
          </div>
        </header>

        <nav className="sd-tabs" role="tablist" aria-label="Phần của môn">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => open(t.id)}>
              {t.label}
              {Boolean(t.count) && <small>{t.count}</small>}
            </button>
          ))}
        </nav>

        <div className="sd-page" key={tab}>
          {tab === 'overview' && (
            <>
              <section className="sd-sec">
                <div className="sd-h">
                  <h3>
                    <BookOpen className="ic" aria-hidden />
                    Giới thiệu
                  </h3>
                </div>
                <dl className="sd-facts">
                  <div>
                    <Hash className="ic" aria-hidden />
                    <dt>Tín chỉ</dt>
                    <dd>{subject.credits}</dd>
                  </div>
                  <div>
                    <CalendarDays className="ic" aria-hidden />
                    <dt>Kỳ</dt>
                    <dd>{subject.termNo ?? 'Tự chọn'}</dd>
                  </div>
                  {year && (
                    <div>
                      <School className="ic" aria-hidden />
                      <dt>Năm học</dt>
                      <dd>{year}</dd>
                    </div>
                  )}
                  <div>
                    <BadgeCheck className="ic" aria-hidden />
                    <dt>Loại môn</dt>
                    <dd>{subject.outside ? 'Cần để tốt nghiệp' : subject.choiceGroup ? 'Chọn 1' : subject.isRequired ? 'Bắt buộc' : 'Tự chọn'}</dd>
                  </div>
                </dl>
                {isLoading ? (
                  <>
                    <Skeleton style={{ height: 14, width: '95%' }} />
                    <Skeleton style={{ height: 14, width: '80%', marginTop: 10 }} />
                  </>
                ) : detail?.description ? (
                  <RichText className="sd-lead" text={detail.description} />
                ) : (
                  <p className="sd-empty">Môn chưa có mô tả.</p>
                )}
              </section>
              <section className="sd-sec">
                <div className="sd-h">
                  <h3>
                    <Route className="ic" aria-hidden />
                    Điều kiện
                  </h3>
                </div>
                <SubjectPath key={subject.id} code={subject.code} checks={result.checks} unlocks={result.unlocks} statusByCode={statusByCode} subjectOf={subjectOf} onPick={onPick} />
              </section>
              <CourseraPanel s={subject} values={entry?.criteria ?? {}} onChange={onCriteria} />
              {onTakenAs && <AlternativesPanel s={subject} takenAs={entry?.takenAs} onChange={onTakenAs} />}
              <section className="sd-sec">
                <div className="sd-h">
                  <h3>
                    <ChartPie className="ic" aria-hidden />
                    Cách đánh giá
                  </h3>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => open('score')}>
                    <Calculator className="ic ic-sm" />
                    {band ? 'Xem bảng điểm' : 'Tính điểm'}
                  </button>
                </div>
                {parts.length > 0 ? (
                  <PartsStrip parts={parts} />
                ) : detail?.assessment ? (
                  <p className="sd-say">{detail.assessment}</p>
                ) : isLoading ? (
                  <Skeleton style={{ height: 84 }} />
                ) : (
                  <p className="sd-empty">Chưa có cơ cấu điểm của môn này.</p>
                )}
              </section>
              <section className="sd-sec">
                <div className="sd-h">
                  <h3>
                    <ListChecks className="ic" aria-hidden />
                    Điều kiện qua môn
                  </h3>
                  {criteria.length > 0 && (
                    <small className={cn(crit.met && 'is-ok')}>
                      đạt {crit.checks.filter((c) => c.state === 'ok').length} trên {crit.checks.length}
                    </small>
                  )}
                </div>
                <ul className="cr">
                  {(criteria.length > 0
                    ? crit.checks.map((c) => ({ id: c.criterion.id, text: c.text, state: c.state, find: c.criterion.kind === 'total' ? '.sd-grade' : `[data-crit="${c.criterion.id}"]` }))
                    : [{ id: 'total', text: `Điểm tổng từ ${passMark.toFixed(1)}`, state: !band ? ('wait' as const) : score! >= passMark ? ('ok' as const) : ('bad' as const), find: '.sd-grade' }]
                  ).map((c) => {
                    const S = CRITERION[c.state];
                    return (
                      <li key={c.id} className={`is-${c.state}`}>
                        <button type="button" onClick={() => goTo('score', c.find)}>
                          <span className="cr-ic" aria-hidden>
                            <S.icon className="ic" />
                          </span>
                          <span className="cr-text">{c.text}</span>
                          <span className="cr-do">{S.label}</span>
                          <ChevronRight className="ic" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
              {detail?.topics && detail.topics.length > 0 && (
                <section className="sd-sec">
                  <div className="sd-h">
                    <h3>
                    <ListTree className="ic" aria-hidden />
                    Các chủ đề
                  </h3>
                    <small>{detail.topics.length} chủ đề</small>
                  </div>
                  <Topics topics={detail.topics} />
                </section>
              )}
              {detail?.outcomes && detail.outcomes.length > 0 && (
                <section className="sd-sec">
                  <div className="sd-h">
                    <h3>
                    <GraduationCap className="ic" aria-hidden />
                    Học xong làm được gì
                  </h3>
                  </div>
                  <ul className="sd-outcomes">
                    {detail.outcomes.map((o) => (
                      <li key={o}>
                        <CircleCheckBig className="ic" aria-hidden />
                        {o}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {tags.length > 0 && (
                <section className="sd-sec">
                  <div className="sd-h">
                    <h3>
                      <Tags className="ic" aria-hidden />
                      Chú thích các nhãn
                    </h3>
                  </div>
                  <ul className="tn">
                    {tags.map((t) => (
                      <li key={t.id} data-tag={t.id} className={cn(`tn-${t.id}`, t.id === 'difficulty' && `d${subject.difficulty}`)}>
                        <span className="tn-ic" aria-hidden>
                          <t.icon className="ic" />
                        </span>
                        <div>
                          <b>{t.full ?? t.label}</b>
                          <p>{t.help}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {tab === 'docs' && (
            <>
              <section className="sd-sec" aria-labelledby="sd-docs-h">
                <div className="sd-h">
                  <h3 id="sd-docs-h">
                    <FileText className="ic" aria-hidden />
                    Tài liệu {subject.code}
                  </h3>
                  {docCount > 0 && <small>{docCount} tệp</small>}
                </div>
                <SubjectDocuments subjectId={subject.id} universityId={subject.universityId} />
                <div className="sd-doc-actions">
                  <Link className="btn btn-primary btn-sm" to={`/app/upload?university=${subject.universityId}&subject=${subject.id}`}>
                    Chia sẻ tài liệu {subject.code}
                  </Link>
                  <Link className="btn btn-secondary btn-sm" to={`/app/library?subjectId=${subject.id}`}>
                    Mở trong thư viện
                  </Link>
                </div>
              </section>
              <section className="sd-sec" aria-labelledby="sd-decks-h">
                <div className="sd-h">
                  <h3 id="sd-decks-h">
                    <Layers className="ic" aria-hidden />
                    Luyện đề {subject.code}
                  </h3>
                  {decks.length > 0 && <small>{decks.length} bộ</small>}
                </div>
                {decks.length ? (
                  <div className="sd-deck-list">
                    {decks.map((d) => (
                      <SubjectDeckRow key={d.id} d={d} />
                    ))}
                  </div>
                ) : (
                  <p className="sd-empty">Chưa có bộ luyện đề cho {subject.code}.</p>
                )}
              </section>
              {decks[0] && <DeckTrend deckId={decks[0].id} />}
            </>
          )}

          {tab === 'score' && (
            <>
              <section className="sd-sec sd-grade" aria-label="Điểm của bạn">
                <div className="sd-h">
                  <label htmlFor="sd-score">
                    <h3>
                    <Gauge className="ic" aria-hidden />
                    Điểm tổng
                  </h3>
                  </label>
                  <label className="sd-switch">
                    <input type="checkbox" role="switch" className="switch" checked={Boolean(entry?.inProgress)} onChange={(e) => onInProgress(e.target.checked)} />
                    Đang học kỳ này
                  </label>
                </div>
                <div className="sd-grade-body">
                  <div className={cn('sd-score-box', invalid && 'invalid')}>
                    <input
                      id="sd-score"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="?"
                      value={entry?.inProgress ? '' : raw}
                      disabled={entry?.inProgress}
                      onChange={(e) => onScore(e.target.value)}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-describedby="sd-score-hint"
                      aria-invalid={invalid || undefined}
                    />
                    <span>trên 10</span>
                  </div>
                  <div className="sd-grade-out" id="sd-score-hint" aria-live="polite">
                    <p className="sd-verdict">
                      {invalid ? (
                        <b>Điểm phải là số từ 0 đến 10</b>
                      ) : entry?.inProgress ? (
                        <b>Đang học, chưa có điểm</b>
                      ) : band ? (
                        <>
                          <b>{score! < passMark ? 'Chưa qua' : criteria.length > 0 && !crit.met ? 'Đủ điểm, còn thiếu điều kiện' : 'Qua môn'}</b>
                          <span>
                            {band.letter}, {band.gpa4.toFixed(1)} hệ 4
                          </span>
                        </>
                      ) : (
                        <>
                          <b>Chưa có điểm</b>
                          <span>{scheme.length ? 'Nhập điểm tổng, hoặc điểm từng cột bên dưới để tính.' : 'Nhập điểm hệ 10 để xem kết quả.'}</span>
                        </>
                      )}
                    </p>
                    <GradeRuler score={band ? score : null} passMark={passMark} />
                  </div>
                </div>
                {band && score! < passMark && softUnlocks.length > 0 ? (
                  <p className="sd-note">
                    Dù chưa qua, điểm này vẫn đủ để học{' '}
                    {softUnlocks.map((c, i) => (
                      <span key={c}>
                        {i > 0 && ', '}
                        <button type="button" className="req-code" onClick={() => onPick(c)}>
                          {c}
                        </button>
                      </span>
                    ))}{' '}
                    (cần từ 4.0).
                  </p>
                ) : null}
              </section>

              {scheme.length > 0 && (
                <section className="sd-sec">
                  <div className="sd-h">
                    <h3>
                    <Table2 className="ic" aria-hidden />
                    Điểm từng cột
                  </h3>
                  </div>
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
                  <div className="sd-h">
                    <h3>
                    <ClipboardCheck className="ic" aria-hidden />
                    Điều kiện qua môn
                  </h3>
                    <small className={cn(crit.met && 'is-ok')}>
                      đạt {crit.checks.filter((c) => c.state === 'ok').length} trên {crit.checks.length}
                    </small>
                  </div>
                  <PassCriteriaPanel result={crit} criteria={criteria} values={entry?.criteria ?? {}} onChange={onCriteria} />
                </section>
              )}
            </>
          )}

        </div>
      </div>
    </article>
  );
}

/** How each state of a pass condition looks, and what pressing it is for. */
const CRITERION = {
  ok: { icon: Check, label: 'Đã đạt' },
  bad: { icon: X, label: 'Chưa đạt' },
  retake: { icon: RotateCcw, label: 'Chờ thi lại' },
  wait: { icon: Pencil, label: 'Cập nhật' },
} as const;

/** The subject's tags on its cover (each leads to its note) and, once that has scrolled away, in the bar. */
function TagRow({ tags, difficulty, onPick }: { tags: SubjectTag[]; difficulty?: number | null; onPick?: (id: SubjectTag['id']) => void }) {
  if (!tags.length) return null;
  return (
    <ul className="sd-tags" aria-hidden={!onPick || undefined}>
      {tags.map((t) => {
        const inside = (
          <>
            {t.id === 'difficulty' ? <Difficulty level={difficulty} compact /> : <t.icon className="ic" aria-hidden />}
            <span className="sd-tag-l">{t.label}</span>
          </>
        );
        return (
          <li key={t.id}>
            {onPick ? (
              <button type="button" title={t.help} onClick={() => onPick(t.id)}>
                {inside}
              </button>
            ) : (
              <span title={t.full ?? t.label}>{inside}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const TOPICS_SHOWN = 12;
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
const TREND_HELP = `${OOS_HELP} Tỉ lệ càng cao, học thuộc đề cũ càng ít tác dụng.`;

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
 * Xu hướng đề: how much of each FE sitting was new (never in an earlier FE), newest term first, only the
 * sittings that exist; the mean and how the latest regular sitting moved. The oldest term is what the rest is
 * compared with: it is marked, and counts in neither.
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
  const rows = [...board.rows].reverse().map((r) => ({ term: r.term, base: r.base, cells: r.cells.filter((c): c is NonNullable<typeof c> => Boolean(c)) })).filter((r) => r.cells.length);
  const std = board.rows.filter((r) => !r.base).map((r) => r.cells[0]).filter((c): c is NonNullable<typeof c> => Boolean(c));
  const move = std.length >= 2 ? std[std.length - 1]!.rate - std[std.length - 2]!.rate : null;
  const level = board.mean == null ? null : board.mean >= 0.35 ? 'Nhiều câu mới' : board.mean >= 0.15 ? 'Có câu mới' : 'Ít câu mới';
  return (
    <section className="sd-sec sd-trend">
      <div className="sd-h">
        <h3>
          <TrendingUp className="ic" aria-hidden />
          Xu hướng đề
        </h3>
      </div>
      {board.mean == null || !rows.length ? (
        <p className="sd-empty">{rows.length ? `Bộ đề mới có đề của kỳ ${rows[0]!.term}. Có thêm một kỳ nữa thì mới so được bao nhiêu câu là mới.` : 'Bộ đề chưa gắn kỳ thi cho câu FE nên chưa tính được.'}</p>
      ) : (
        <div className="xt-card">
          <div className="xt-head">
            <div className="xt-mean">
              <strong>{pctOf(board.mean)}</strong>
              <span className="xt-mean-t">
                <span className="xt-nw">
                  câu ngoài luồng
                  <button type="button" className="xt-info" data-tip={TREND_HELP} data-tip-pos="below" aria-label={TREND_HELP}>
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
              <li key={r.term} className={r.base ? 'is-base' : undefined}>
                <span className="xt-term">
                  {r.term}
                  {i === 0 ? <small>mới nhất</small> : r.base && <small>kỳ mốc</small>}
                </span>
                <div className="xt-cells">
                  {r.cells.map((c, k) => {
                    // The very first exam of the deck: nothing to compare it with, so no percentage.
                    const mark = r.base && k === 0;
                    const tip = mark ? 'đề cũ nhất trong bộ nên dùng làm mốc để so' : `${c.out}/${c.total} câu chưa từng ra trước đó${r.base ? ' (kỳ mốc, không tính vào trung bình)' : ''}`;
                    return (
                      <div key={c.code} className="xt-cell" title={`${SITTING[c.column]} ${r.term}: ${tip}`}>
                        <span className="xt-label">{SITTING[c.column]}</span>
                        <span className="xt-bar" aria-hidden>
                          {!mark && <i style={{ width: `${Math.max(2, Math.round(c.rate * 100))}%` }} />}
                        </span>
                        <b>{mark ? 'mốc' : pctOf(c.rate)}</b>
                        <small>{mark ? c.total : `${c.out}/${c.total}`}</small>
                      </div>
                    );
                  })}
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
