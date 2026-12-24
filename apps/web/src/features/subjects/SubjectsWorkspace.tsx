import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useEntityTitle } from '@/lib/pageTitle';
import { useScrollLock } from '@/lib/scrollLock';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Eye, EyeOff, Columns3, GraduationCap, Info, Layers, Lightbulb, ListTree, RotateCcw, Save, Search } from 'lucide-react';
import { useDecks } from '@/features/decks/api';
import type { DeckSummaryDto } from '@kaned/shared';
import {
  evaluatePlan,
  suggestNextTerm,
  type PlannerSubject,
  type SubjectStatus,
} from '@kaned/shared';
import { TextScramble } from '@/components/ui/TextScramble';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { useCurriculum, useMajors } from '@/features/catalog/queries';
import { isInvalidScore, parseScore, useGradeDraft } from '@/features/grades/queries';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Difficulty, LateChip, studyYear, useHideScores } from './Traits';
import { SubjectsOverview } from './SubjectsOverview';
import { useOutlook } from './outlook';
import { SubjectDetail } from './SubjectDetail';
import { KanbanBoard } from './KanbanBoard';
import { SubjectsScene } from '@/components/scenes/HeadScenes';
import { STATUS, STATUS_ORDER } from './status';
import { SearchOpts } from '@/components/ui/SearchOpts';
import { advancedCount, groupCounts, inDifficulty, inTerms, NO_ADVANCED, textMatcher, type AdvancedFilters } from './subjectFilter';
import { SubjectFilterButton, SubjectFilterChips, type TermOption } from './SubjectFilters';
import { Picker } from '@/components/ui/Picker';

type Filter = 'all' | SubjectStatus;
type View = 'list' | 'kanban';

const VIEW_KEY = 'kaned.subjects.view';
const readView = (): View => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'kanban' ? 'kanban' : 'list';
  } catch {
    return 'list';
  }
};

/** Lộ trình (term by term) or Kanban (by status); remembered per browser. */
function ViewSwitch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="seg view-switch" role="group" aria-label="Kiểu xem">
      <button type="button" aria-pressed={view === 'list'} onClick={() => onChange('list')}>
        <ListTree className="ic ic-sm" />
        Lộ trình
      </button>
      <button type="button" aria-pressed={view === 'kanban'} onClick={() => onChange('kanban')}>
        <Columns3 className="ic ic-sm" />
        Kanban
      </button>
    </div>
  );
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();


/** Brings the selected row to the middle of whatever scrolls the list. False while the row is not there yet. */
function revealRow(glide: boolean) {
  const row = document.querySelector<HTMLElement>('.sw-list .sw-row.on');
  if (!row) return false;
  const pane = row.closest<HTMLElement>('.sw-scroll')!;
  const own = getComputedStyle(pane).overflowY === 'auto';
  const r = row.getBoundingClientRect();
  const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 64;
  const [top, height] = own ? [pane.getBoundingClientRect().top, pane.clientHeight] : [nav, window.innerHeight - nav];
  if (r.top >= top + 34 && r.bottom <= top + height - 8) return true;
  // On a phone the page is the list, and the first subject is chosen by Kaned, not by the person: stay at the top.
  if (!own && !glide && !/\/subjects\/.+/.test(window.location.pathname)) return true;
  const target: Element = own ? pane : document.scrollingElement!;
  const from = target.scrollTop;
  const to = Math.max(0, from + r.top - top - (height - r.height) / 2);
  const still = !glide || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Quick and the same length however far: the browser's own smooth scroll drags on over eight terms.
  const start = performance.now();
  const step = (now: number) => {
    const k = still ? 1 : Math.min(1, (now - start) / 220);
    target.scrollTo({ top: from + (to - from) * (1 - (1 - k) ** 3), behavior: 'instant' });
    if (k < 1) requestAnimationFrame(step);
  };
  step(start);
  return true;
}

const SUBJECT_TITLES = ['Môn học', 'Điều kiện', 'Điểm thành phần', 'Tư vấn lộ trình tốt nghiệp'];
export function SubjectsWorkspace() {
  const { code: codeParam } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [hideScores, setHideScores] = useHideScores();
  const toast = useToast();
  const [majorId, setMajorId] = useState(user?.majorId ?? '');
  const [filter, setFilter] = useState<Filter>('all');
  // The search palette's "Xem tất cả" opens this page with ?q=.
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [withDecks, setWithDecks] = useState(false);
  // "Bộ lọc": local to the workspace, kept across Lộ trình / Kanban, gone on reload.
  const [adv, setAdv] = useState<AdvancedFilters>(NO_ADVANCED);
  const advOn = advancedCount(adv) > 0;
  const { data: allDecks = [] } = useDecks();
  /** Flashcard decks by subject id, so each subject can show it has one. */
  const decksBySubject = useMemo(() => {
    const m = new Map<string, DeckSummaryDto[]>();
    for (const d of allDecks) m.set(d.subject.id, [...(m.get(d.subject.id) ?? []), d]);
    return m;
  }, [allDecks]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [wantScore, setWantScore] = useState(false);
  const [view, setViewState] = useState<View>(readView);
  const setView = (v: View) => {
    setViewState(v);
    setMobileOpen(false);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  };
  const detailRef = useRef<HTMLDivElement>(null);

  const { data: majors = [] } = useMajors(user?.universityId ?? undefined);
  const { data: curriculum, isLoading, isError, refetch } = useCurriculum(majorId || undefined);
  const criteriaById = useMemo(() => new Map((curriculum?.subjects ?? []).map((s) => [s.id, s])), [curriculum]);
  const criteriaFor = useCallback((id: string) => criteriaById.get(id), [criteriaById]);
  const grades = useGradeDraft(criteriaFor);

  const passMark = curriculum?.major.passMark ?? 5;
  const subjects = curriculum?.subjects ?? [];

  // The planner runs on every keystroke, entirely in the browser.
  const summary = useMemo(() => {
    const list: PlannerSubject[] = subjects.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      nameVi: s.nameVi,
      credits: s.credits,
      termNo: s.termNo,
      outside: s.outside,
      isRequired: s.isRequired,
      choiceGroup: s.choiceGroup,
      requirements: s.requirements,
    }));
    return evaluatePlan(list, grades.plannerGrades, { passMark });
  }, [subjects, grades.plannerGrades, passMark]);

  const suggestion = useMemo(() => suggestNextTerm(summary), [summary]);
  // Cohort, last on-campus term and when the graduation plan finishes (top card).
  const outlook = useOutlook({
    userId: user?.id,
    majorId,
    studentCode: user?.studentCode,
    universityCode: user?.university?.code,
    subjects,
    plannerGrades: grades.plannerGrades,
    draft: grades.draft,
    passMark,
  });
  const resultById = useMemo(() => new Map(summary.results.map((r) => [r.subjectId, r])), [summary]);
  const statusByCode = useMemo(() => new Map(summary.results.map((r) => [r.code, r.status])), [summary]);
  const byCode = useMemo(() => new Map(subjects.map((s) => [s.code.toUpperCase(), s])), [subjects]);

  // The selected subject comes from the URL; with none, start at the first thing worth doing.
  const selected =
    (codeParam && byCode.get(codeParam.toUpperCase())) ||
    subjects.find((s) => resultById.get(s.id)?.status === 'available') ||
    subjects[0];
  useEntityTitle(codeParam && selected ? `${selected.code} ${selected.nameVi}` : null);

  // The list follows the detail: whatever is open there, its row is on screen here, at once.
  const shownRow = useRef<string | null>(null);
  const selectedId = selected?.id;
  const listReady = !isLoading && grades.ready && view !== 'kanban';
  useLayoutEffect(() => {
    if (!listReady) shownRow.current = null;
    else if (selectedId && shownRow.current !== selectedId && revealRow(shownRow.current !== null)) shownRow.current = selectedId;
  });

  const pick = (code: string) => {
    const s = byCode.get(code.toUpperCase());
    if (!s) return;
    if (!matches(s)) resetAll(); // hidden by the search or a filter: its row has to show
    navigate(`/app/subjects/${code}`, { replace: Boolean(codeParam) });
    setMobileOpen(true);
    setWantScore(false);
    detailRef.current?.querySelector('.sd-scroll')?.scrollTo({ top: 0 });
  };

  useEffect(() => {
    if (!grades.changed) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [grades.changed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  useScrollLock(mobileOpen && (view === 'kanban' || window.innerWidth <= 1000));

  const save = async () => {
    try {
      await grades.commit((id) => subjects.find((s) => s.id === id)?.termNo ?? null);
      toast.success('Đã lưu điểm', 'Bảng GPA và tổng quan đã cập nhật theo điểm mới.');
    } catch (e) {
      toast.error('Không lưu được điểm', toApiError(e).message);
    }
  };

  /** Later subjects a below-pass score still satisfies, because they only ask for ≥ 4. */
  const softUnlocks = (code: string, score: number | null) => {
    if (score === null || score >= passMark) return [];
    return subjects
      .filter((s) =>
        s.requirements.some((r) => r.kind === 'subject' && r.codes.includes(code) && typeof r.min === 'number' && score >= r.min),
      )
      .map((s) => s.code);
  };

  const terms = useMemo(() => {
    const map = new Map<number, typeof subjects>();
    for (const s of subjects) {
      // -1: outside the programme, listed last; 0: no term yet.
      const t = s.outside ? -1 : (s.termNo ?? 0);
      if (!map.has(t)) map.set(t, []);
      map.get(t)!.push(s);
    }
    const rank = (t: number) => (t === -1 ? 100 : t || 99);
    return [...map.entries()].sort(([a], [b]) => rank(a) - rank(b));
  }, [subjects]);

  const counts = {
    all: summary.results.length,
    available: summary.available.length,
    blocked: summary.blocked.length,
    failed: summary.failed.length,
    in_progress: summary.inProgress.length,
    passed: summary.passed.length,
  };

  const deckCount = subjects.filter((s) => decksBySubject.has(s.id)).length;
  const textOk = useMemo(() => textMatcher(query, adv.cs, adv.ww), [query, adv.cs, adv.ww]);
  /** Status pill, "Có luyện đề" and the search box. */
  const baseOk = (s: (typeof subjects)[number]) => {
    const r = resultById.get(s.id);
    if (filter !== 'all' && r?.status !== filter) return false;
    if (withDecks && !decksBySubject.has(s.id)) return false;
    return textOk(s);
  };
  // AND across groups, OR inside a group.
  const matches = (s: (typeof subjects)[number]) => baseOk(s) && inDifficulty(s, adv) && inTerms(s, adv);
  const diffCounts = groupCounts(subjects, adv, baseOk, 'difficulty');
  const termCounts = groupCounts(subjects, adv, baseOk, 'terms');
  const termOptions: TermOption[] = terms.map(([t]) => {
    const y = t > 0 ? studyYear(t, user?.university?.code) : null;
    return { key: t, label: t === -1 ? 'Ngoài chương trình' : t ? `Kỳ ${t}` : 'Tự chọn', hint: y ? `Năm ${y}` : undefined };
  });
  const shownCount = subjects.filter(matches).length;
  /** Status and "Có luyện đề" live in the "Bộ lọc" panel too. */
  const statusFilter = {
    value: filter,
    onChange: (v: string) => setFilter(v as Filter),
    options: (['all', ...STATUS_ORDER] as Filter[]).map((f) => ({ key: f, label: f === 'all' ? 'Tất cả' : STATUS[f].label, count: counts[f] })),
    decks: { on: withDecks, onChange: setWithDecks, count: deckCount },
  };
  /** The empty state's way out: every filter and the search text. */
  const resetAll = () => {
    setFilter('all');
    setWithDecks(false);
    setAdv(NO_ADVANCED);
    setQuery('');
  };

  /* ───────────────────────── states ───────────────────────── */

  if (!majorId) {
    return (
      <>
        <PageHead crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Môn học' }]} title={<TextScramble words={SUBJECT_TITLES} />} />
        <div className="container">
          <EmptyState
            title="Chọn ngành để xem chương trình học"
            description="Chương trình học xác định thứ tự môn và điều kiện tiên quyết. Lưu ngành vào hồ sơ để không phải chọn lại."
            art={
              <span className="confirm-ic">
                <GraduationCap className="ic ic-lg" />
              </span>
            }
            action={
              <Picker className="select" style={{ maxWidth: 360 }} value={majorId} onChange={(e) => setMajorId(e.target.value)}>
                <option value="">Chọn ngành</option>
                {majors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nameVi} — {m.name}
                  </option>
                ))}
              </Picker>
            }
          />
        </div>
      </>
    );
  }

  if (isError) {
    return (
      <div className="container nf">
        <ErrorState title="Không tải được chương trình học" onRetry={() => refetch()} />
      </div>
    );
  }

  const selectedResult = selected ? resultById.get(selected.id) : undefined;
  const selectedEntry = selected ? grades.draft[selected.id] : undefined;

  return (
    <>
      <PageHead
        scene={<SubjectsScene />}
        crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Môn học' }]}
        title={<TextScramble words={SUBJECT_TITLES} />}
        description={
          curriculum
            ? `${curriculum.major.nameVi} — ${subjects.length} môn, ${summary.totalCredits} tín chỉ. Nhập điểm từng môn để biết kỳ tới học được môn nào.`
            : 'Đang tải chương trình học…'
        }
        actions={
          <div className="sw-actions">
            {majors.length > 1 && (
              <Picker className="select select-sm" value={majorId} onChange={(e) => setMajorId(e.target.value)} aria-label="Ngành">
                {majors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nameVi}
                  </option>
                ))}
              </Picker>
            )}
          </div>
        }
      >
        <SubjectsOverview
          university={user?.university}
          outlook={outlook}
          progress={summary.progressPercent}
          earned={summary.earnedCredits}
          total={summary.totalCredits}
          counts={counts}
          filter={filter}
          onFilter={(st) => {
            setFilter(filter === st ? 'all' : st);
            // Small screens: the list is below the fold, bring it up.
            if (window.matchMedia('(max-width: 1000px)').matches) {
              window.setTimeout(() => {
                document.querySelector('.sw-list, .kb-wrap')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
              }, 60);
            }
          }}
          showPathway={subjects.length > 0}
        />
      </PageHead>

      {view === 'kanban' ? (
        <div className="container kb-wrap">
          <div className="kb-toolbar">
            <div className="sw-toolrow">
            <ViewSwitch view={view} onChange={setView} />
            <button type="button" className={cn('sw-hide', hideScores && 'is-on')} aria-pressed={hideScores} onClick={() => setHideScores(!hideScores)} title={hideScores ? 'Hiện lại điểm' : 'Ẩn điểm'}>
              {hideScores ? <EyeOff className="ic ic-sm" /> : <Eye className="ic ic-sm" />}
              <span>{hideScores ? 'Hiện điểm' : 'Ẩn điểm'}</span>
            </button>
            </div>
            <div className="input-group">
              <Search className="ic ic-sm" />
              <input className="input input-sm" type="search" placeholder="Tìm mã môn hoặc tên môn" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Tìm môn" />
            </div>
            {deckCount > 0 && (
              <button type="button" className="pill sw-fc-pill" aria-pressed={withDecks} onClick={() => setWithDecks((v) => !v)}>
                <Layers className="ic ic-xs" />
                Có luyện đề
                <span className="count">{deckCount}</span>
              </button>
            )}
            {suggestion.length > 0 && (
              <p className="kb-suggest">
                <Lightbulb className="ic ic-sm" />
                Gợi ý kỳ tới:
                {suggestion.map((s) => (
                  <button key={s.subjectId} type="button" className={cn('unlock', `st-${s.status}`)} onClick={() => pick(s.code)}>
                    {s.code}
                  </button>
                ))}
              </p>
            )}
          </div>
          {isLoading || !grades.ready ? (
            <div className="kb">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="kb-col">
                  <Skeleton style={{ height: 16, width: 110, margin: '4px 4px 12px' }} />
                  {Array.from({ length: 3 }, (_, j) => (
                    <Skeleton key={j} style={{ height: 92, marginBottom: 8, borderRadius: 12 }} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <KanbanBoard
              subjects={subjects}
              resultById={resultById}
              draft={grades.draft}
              statusByCode={statusByCode}
              visible={(s) => (!withDecks || decksBySubject.has(s.id)) && (!query || fold(`${s.code} ${s.name} ${s.nameVi}`).includes(fold(query)))}
              deckQuestions={(id) => decksBySubject.get(id)?.reduce((n, d) => n + d.questionCount, 0) ?? 0}
              selectedId={mobileOpen ? selected?.id : undefined}
              onOpen={pick}
              onStart={(s) => {
                grades.setEntry(s.id, { inProgress: true, termNo: s.termNo });
                toast.info(`${s.code} → Đang học`, 'Bấm “Lưu điểm” để giữ thay đổi.');
              }}
              onStop={(s) => grades.setEntry(s.id, { inProgress: false, termNo: s.termNo })}
              onNeedScore={(s) => {
                grades.setEntry(s.id, { inProgress: false, termNo: s.termNo });
                pick(s.code);
                setWantScore(true);
                window.setTimeout(() => document.getElementById('sd-score')?.focus(), 380);
              }}
            />
          )}
          <p className="sw-note">
            <Info className="ic ic-xs" />
            Kéo thẻ giữa “Học được” và “Đang học”; thả vào “Đã qua” hoặc “Chưa qua” để nhập điểm. Cột do điểm và điều kiện tiên quyết quyết định.
          </p>
          <div className={cn('kb-drawer', mobileOpen && 'open')} ref={detailRef} aria-hidden={!mobileOpen}>
            {mobileOpen && selected && selectedResult && (
              <SubjectDetail
                key={selected.id}
                subject={selected}
                result={selectedResult}
                entry={selectedEntry}
                passMark={passMark}
                statusByCode={statusByCode}
                subjectOf={(c) => byCode.get(c.toUpperCase())}
                softUnlocks={softUnlocks(selected.code, parseScore(selectedEntry?.score ?? ''))}
                onScore={(v) => grades.setEntry(selected.id, { score: v, termNo: selected.termNo })}
                onInProgress={(v) => grades.setEntry(selected.id, { inProgress: v, termNo: selected.termNo })}
                onCriteria={(criteria) => grades.setEntry(selected.id, { criteria, termNo: selected.termNo })}
                onTakenAs={(takenAs) => grades.setEntry(selected.id, { takenAs, termNo: selected.termNo })}
                onPick={pick}
                onClose={() => setMobileOpen(false)}
                startTab={wantScore ? 'score' : 'overview'}
              />
            )}
          </div>
          <div className={cn('kb-scrim', mobileOpen && 'open')} onClick={() => setMobileOpen(false)} />
        </div>
      ) : (
      <div className="container sw-layout">
        {/* ───────────── curriculum ───────────── */}
        <section className="panel sw-list" aria-label="Lộ trình">
          <div className="sw-toolbar">
            <div className="sw-toolrow">
            <ViewSwitch view={view} onChange={setView} />
            <button type="button" className={cn('sw-hide', hideScores && 'is-on')} aria-pressed={hideScores} onClick={() => setHideScores(!hideScores)} title={hideScores ? 'Hiện lại điểm' : 'Ẩn điểm'}>
              {hideScores ? <EyeOff className="ic ic-sm" /> : <Eye className="ic ic-sm" />}
              <span>{hideScores ? 'Hiện điểm' : 'Ẩn điểm'}</span>
            </button>
            </div>
            <div className="sw-searchrow">
              <div className="input-group">
                <Search className="ic ic-sm" />
                <input
                  className="input input-sm"
                  type="search"
                  placeholder="Tìm mã môn hoặc tên môn"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Tìm môn"
                />
                <SearchOpts size="sm" cs={adv.cs} ww={adv.ww} onChange={(o) => setAdv({ ...adv, ...o })} />
              </div>
              <SubjectFilterButton value={adv} onChange={setAdv} status={statusFilter} terms={termOptions} diffCounts={diffCounts} termCounts={termCounts} resultCount={shownCount} />
            </div>
            <SubjectFilterChips value={adv} onChange={setAdv} status={statusFilter} terms={termOptions} />
          </div>

          <div className="sw-scroll">
          {suggestion.length > 0 && filter === 'all' && !query && !advOn && (
            <div className="sw-suggest">
              <p>
                <Lightbulb className="ic ic-sm" />
                <b>Gợi ý kỳ tới</b>
                <span>{suggestion.reduce((n, s) => n + s.credits, 0)} tín chỉ</span>
              </p>
              <div className="sw-suggest-list">
                {suggestion.map((s) => (
                  <button key={s.subjectId} type="button" className={cn('unlock', `st-${s.status}`)} onClick={() => pick(s.code)}>
                    {s.code}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isLoading || !grades.ready ? (
            <div className="sw-terms">
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="sw-term">
                  <Skeleton style={{ height: 14, width: 120, margin: '14px 16px' }} />
                  {Array.from({ length: 5 }, (_, j) => (
                    <Skeleton key={j} style={{ height: 44, margin: '6px 12px' }} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="sw-terms">
              {terms.map(([term, list]) => {
                const visible = list.filter(matches);
                if (!visible.length) return null;
                const credits = list.filter((s) => !s.choiceGroup).reduce((n, s) => n + s.credits, 0) + (list.some((s) => s.choiceGroup) ? Math.max(...list.filter((s) => s.choiceGroup).map((s) => s.credits)) : 0);
                const done = list.filter((s) => resultById.get(s.id)?.status === 'passed').reduce((n, s) => n + s.credits, 0);
                return (
                  <div key={term} className={cn('sw-term', term === -1 && 'is-outside')}>
                    <div className="sw-term-head">
                      <h3>
                        {term === -1 ? 'Ngoài chương trình' : term ? `Kỳ ${term}` : 'Tự chọn'}
                        {term > 0 && studyYear(term, user?.university?.code) ? <small className="sw-year">Năm {studyYear(term, user?.university?.code)}</small> : null}
                      </h3>
                      <span>{term === -1 ? `${list.length} môn - cần qua để tốt nghiệp` : `${list.length} môn - ${credits} TC`}</span>
                      <span className="sw-term-bar">
                        <i style={{ width: `${credits ? Math.min(100, Math.round((done / credits) * 100)) : 0}%` }} />
                      </span>
                    </div>
                    <ul>
                      {visible.map((s) => {
                        const r = resultById.get(s.id)!;
                        const S = STATUS[r.status];
                        const entry = grades.draft[s.id];
                        const invalid = entry ? isInvalidScore(entry.score) : false;
                        const waiting = r.status === 'blocked'
                          ? r.checks.filter((c) => !c.ok).flatMap((c) => (c.codes.length ? c.codes.filter((x) => statusByCode.get(x) !== 'passed').slice(0, 2) : [])).slice(0, 3)
                          : [];
                        const debt = r.status === 'blocked' && r.checks.some((c) => !c.ok && !c.codes.length);
                        return (
                          <li key={s.id} className={cn('sw-row', `st-${r.status}`, selected?.id === s.id && 'on')}>
                            <button type="button" className="sw-row-main" onClick={() => pick(s.code)} aria-current={selected?.id === s.id ? 'true' : undefined}>
                              <span className="sw-dot" title={S.label}>
                                <S.icon className="ic ic-xs" />
                              </span>
                              <span className="sw-row-text">
                                <span className="sw-row-top">
                                  <b>{s.code}</b>
                                  <span className="sw-cr">{s.credits} TC</span>
                                  <Difficulty level={s.difficulty} compact />
                                  {r.late && <LateChip />}
                                  {s.coursera && <span className={cn('st-chip', s.coursera === 'bonus' ? 'is-bonus' : 'is-cert')} title={s.coursera === 'bonus' ? 'Cần chứng chỉ Coursera, có +1 điểm' : 'Cần chứng chỉ Coursera để thi'}>{s.coursera === 'bonus' ? 'Coursera +1' : 'Coursera'}</span>}
                                  {s.alternatives?.length > 0 && <span className="sw-tag" title={`Môn thay thế: ${s.alternatives.join(', ')}`}>+{s.alternatives.length} thay thế</span>}
                                  {s.choiceGroup && <span className="sw-tag">chọn 1</span>}
                                  {decksBySubject.has(s.id) && (
                                    <span className="sw-fc" title={`Có ${decksBySubject.get(s.id)!.length > 1 ? `${decksBySubject.get(s.id)!.length} bộ ` : ''}luyện đề - ${decksBySubject.get(s.id)!.reduce((n, d) => n + d.questionCount, 0)} câu`}>
                                      <Layers className="ic ic-xs" />
                                      {decksBySubject.get(s.id)!.reduce((n, d) => n + d.questionCount, 0)} câu
                                    </span>
                                  )}
                                </span>
                                <span className="sw-name">{s.nameVi}</span>
                                {(waiting.length > 0 || debt) && (
                                  <span className="sw-wait">
                                    Chờ {[...new Set(waiting)].join(', ')}
                                    {debt && (waiting.length ? ' + điều kiện nợ môn' : 'điều kiện nợ môn')}
                                  </span>
                                )}
                              </span>
                            </button>
                            <input
                              className={cn('sw-score', invalid && 'invalid', entry?.inProgress && 'is-progress')}
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder={entry?.inProgress ? 'học' : '—'}
                              disabled={entry?.inProgress}
                              value={entry?.inProgress ? '' : (entry?.score ?? '')}
                              onChange={(e) => grades.setEntry(s.id, { score: e.target.value, termNo: s.termNo })}
                              onFocus={(e) => {
                                e.currentTarget.select();
                                if (selected?.id !== s.id) navigate(`/app/subjects/${s.code}`, { replace: true });
                              }}
                              aria-label={`Điểm ${s.code}`}
                              aria-invalid={invalid || undefined}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              {terms.every(([, list]) => !list.some(matches)) && (
                <EmptyState
                  compact
                  title="Không có môn nào khớp"
                  description="Thử từ khoá khác, đổi kiểu tìm hoặc bỏ bớt bộ lọc."
                  action={
                    <button type="button" className="btn btn-secondary btn-sm" onClick={resetAll}>
                      <RotateCcw className="ic ic-sm" />
                      Đặt lại bộ lọc
                    </button>
                  }
                />
              )}
            </div>
          )}

          <p className="sw-note">
            <Info className="ic ic-xs" />
            Điểm đạt của chương trình là {passMark.toFixed(1)}. Kết quả chỉ để tham khảo — hãy đối chiếu với phòng đào tạo trước khi đăng ký.
          </p>
          </div>
        </section>

        {/* ───────────── detail ───────────── */}
        <div className={cn('sw-detail', mobileOpen && 'open')} ref={detailRef}>
          {selected && selectedResult ? (
            <SubjectDetail
              key={selected.id}
              subject={selected}
              result={selectedResult}
              entry={selectedEntry}
              passMark={passMark}
              statusByCode={statusByCode}
              subjectOf={(c) => byCode.get(c.toUpperCase())}
              softUnlocks={softUnlocks(selected.code, parseScore(selectedEntry?.score ?? ''))}
              onScore={(v) => grades.setEntry(selected.id, { score: v, termNo: selected.termNo })}
              onInProgress={(v) => grades.setEntry(selected.id, { inProgress: v, termNo: selected.termNo })}
              onCriteria={(criteria) => grades.setEntry(selected.id, { criteria, termNo: selected.termNo })}
              onTakenAs={(takenAs) => grades.setEntry(selected.id, { takenAs, termNo: selected.termNo })}
              onPick={pick}
              onClose={() => setMobileOpen(false)}
            />
          ) : (
            <div className="panel panel-pad">
              <Skeleton style={{ height: 24, width: '40%' }} />
              <Skeleton style={{ height: 32, width: '80%', marginTop: 14 }} />
              <Skeleton style={{ height: 120, marginTop: 20 }} />
            </div>
          )}
        </div>
        <div className={cn('sw-scrim', mobileOpen && 'open')} onClick={() => setMobileOpen(false)} />
      </div>
      )}

      {/* Unsaved changes */}
      <div className={cn('sw-savebar', grades.changed > 0 && 'show')} role="status" aria-live="polite">
        <div className="sw-savebar-in">
          <span className={cn('sw-dot-live', grades.invalid.length > 0 && 'is-bad')} />
          <p>
            {grades.invalid.length > 0 ? (
              <>
                <b>{grades.invalid.length} ô điểm không hợp lệ.</b> Điểm phải từ 0 đến 10 — sửa các ô đỏ rồi lưu.
              </>
            ) : (
              <>
                <b>{grades.changed} thay đổi chưa lưu.</b> Kết quả ở trên đã tính theo điểm bạn vừa nhập.
              </>
            )}
          </p>
          <span className="spacer" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={grades.reset}>
            <RotateCcw className="ic ic-sm" />
            Hoàn tác
          </button>
          <button type="button" className={cn('btn btn-primary btn-sm', grades.saving && 'is-loading')} onClick={save} disabled={grades.invalid.length > 0}>
            <Save className="ic ic-sm" />
            Lưu điểm
          </button>
        </div>
      </div>

      {/* Linked from the GPA tool too */}
      <div className="container sw-foot">
        <p className="t-small">
          Muốn xem GPA theo từng kỳ hay đặt mục tiêu điểm? <Link className="link" to="/app/tools/gpa">Mở công cụ Tính GPA</Link>
        </p>
      </div>
    </>
  );
}
