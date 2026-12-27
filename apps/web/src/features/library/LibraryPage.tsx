import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CardSubjectProvider } from '@/components/library/cardSubjects';
import { useScrollLock } from '@/lib/scrollLock';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Clock, Download, Eye, GraduationCap, Layers, LayoutGrid, List, RotateCcw, Search, SlidersHorizontal, Sparkles, Star, X } from 'lucide-react';
import { useSearchHistory } from '@/lib/searchHistory';
import {
  DOCUMENT_SORTS,
  DOCUMENT_SORT_LABELS,
  DOCUMENT_TYPE_LABELS,
  SEMESTER_LABELS,
  foldVi,
  type DeckSummaryDto,
  type SubjectSummaryDto,
  type DocumentSort,
  type DocumentSummaryDto,
  type DocumentType,
  type Semester,
} from '@kaned/shared';
import { DocCard, DocCardSkeleton, DocRow, DocRowSkeleton } from '@/components/library/DocCard';
import { DeckDocCard, DeckDocRow } from '@/components/library/DeckDocCard';
import { useDecks } from '@/features/decks/api';
import { FLASHCARD, LIB_PAGE, LIB_SIZES, matchDecks, pageCount, pageSlice, splitDeckFilter } from './deckDocs';
import { Pagination } from '@/components/ui/Pagination';
import { mergeHistory, pageAfterResize } from '@kaned/shared';
import { Filters } from '@/components/library/Filters';
import { QuickPreview } from '@/components/library/QuickPreview';
import { Chip } from '@/components/ui/Badge';
import { EmptyState, ErrorState } from '@/components/ui/Feedback';
import { PageHead } from '@/components/ui/Panel';
import { useDocumentFacets, useDocuments, useDownload, useToggleBookmark } from './queries';
import { useLibraryFilters } from './useLibraryFilters';
import { inProgressSubjectIds, resolveTermScope, TERM_SORT, type LibraryFilters, type LibrarySort } from './termScope';
import { useGrades } from '@/features/grades/queries';
import { Pick, type PickOption } from '@/components/ui/Pick';
import { useSubjects, useTerms, useUniversities } from '@/features/catalog/queries';
import { useToast } from '@/providers/ToastProvider';
import { useAuth } from '@/providers/AuthProvider';
import { wipeClear } from '@/lib/wipeClear';
import { toApiError } from '@/lib/api';
import { fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';
import { LibraryScene } from '@/components/scenes/HeadScenes';
import { SearchOpts } from '@/components/ui/SearchOpts';
import { useStuck } from '@/lib/useStuck';
import { Typewriter } from '@/components/ui/Typewriter';

type View = 'grid' | 'list';
const SCHOOL_KEY = 'kaned.library.school';

function readView(): View {
  try {
    return (localStorage.getItem('kaned.library.view') as View) || 'grid';
  } catch {
    return 'grid';
  }
}

const SORT_ICONS: Record<DocumentSort, ReactNode> = {
  relevance: <Sparkles className="ic" />,
  downloads: <Download className="ic" />,
  views: <Eye className="ic" />,
  recent: <Clock className="ic" />,
  rating: <Star className="ic" />,
};

const sameIds = (a: string[] | undefined, b: string[] | undefined) => (a ?? []).join(',') === (b ?? []).join(',');

const SEARCH_HINTS = ['“đề thi MLN122”', '“slide CSD201”', '“giáo trình Java”', '“PRF192 có lời giải”'];

/** Bolds the part of `text` that matches what was typed, ignoring accents and case. */
function Mark({ text, needle }: { text: string; needle: string }) {
  if (!needle) return <>{text}</>;
  const folded = [...text].map((c) => foldVi(c)[0] ?? c).join('').toLowerCase();
  const i = folded.indexOf(foldVi(needle).toLowerCase());
  if (i < 0) return <>{text}</>;
  const chars = [...text];
  const n = [...needle].length;
  return (
    <>
      {chars.slice(0, i).join('')}
      <mark className="sh-mark">{chars.slice(i, i + n).join('')}</mark>
      {chars.slice(i + n).join('')}
    </>
  );
}

export function LibraryPage() {
  const { filters, setFilters: setUrlFilters, clear, activeCount } = useLibraryFilters();
  // Picking a subject while "Tài liệu kỳ này" is chosen leaves the scope, so the choice is what you see.
  const setFilters = (next: LibraryFilters) =>
    setUrlFilters(next.sort === TERM_SORT && next.subjectId?.length && !sameIds(next.subjectId, filters.subjectId) ? { ...next, sort: undefined } : next);
  const toast = useToast();
  const navigate = useNavigate();
  const [panelOpen, setPanelOpen] = useState(false);
  const [view, setView] = useState<View>(readView);
  const [search, setSearch] = useState(filters.q ?? '');
  const [searchFocus, setSearchFocus] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const stick = useStuck<HTMLDivElement>();
  const history = useSearchHistory();
  const [hi, setHi] = useState(-1);
  const needle = search.trim().toLowerCase();
  // Ask the catalogue for matching subjects a beat after typing stops.
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTyped(search.trim()), 160);
    return () => clearTimeout(t);
  }, [search]);
  const { data: subjectHits } = useSubjects({ q: typed, pageSize: 20 }, { enabled: typed.length >= 1 });
  const { data: deckList = [] } = useDecks();

  type Suggestion =
    | { kind: 'history'; key: string; q: string }
    | { kind: 'subject'; key: string; s: SubjectSummaryDto; history?: string }
    | { kind: 'deck'; key: string; d: DeckSummaryDto; history?: string };
  // Real results first. A history entry that names one of them marks that row (clock) and moves it first in its
  // group; only unmatched history stays, below (at most 2). Cached subjects are filtered at once while the next
  // answer loads, so rows never jump or show an older query's matches.
  const resultsReady = typed === search.trim();
  const suggestions = useMemo<Suggestion[]>(() => {
    const fold = (x: string) => foldVi(x).toLowerCase();
    const n = fold(needle);
    if (!needle) return history.items.map((q) => ({ kind: 'history', key: `h${q}`, q }));
    const subjects = (subjectHits?.items ?? [])
      .map((s) => {
        const words = fold(`${s.nameVi} ${s.name}`).split(/[^a-z0-9]+/);
        const rank = fold(s.code).startsWith(n) ? 0 : fold(s.code).includes(n) ? 1 : words.some((w) => w.startsWith(n)) || fold(s.nameVi).includes(n) ? 2 : 3;
        return { s, rank };
      })
      // Drop matches buried inside a word (pr in "Entrepreneurship").
      .filter((x) => x.rank < 3)
      .sort((a, b) => a.rank - b.rank || a.s.code.localeCompare(b.s.code))
      .slice(0, 6)
      .map(({ s }) => ({ kind: 'subject' as const, key: `s${s.id}`, s }));
    const decks = deckList
      .filter((d) => fold(`${d.subject.code} ${d.title} ${d.subject.nameVi}`).includes(n))
      .slice(0, 2)
      .map((d) => ({ kind: 'deck' as const, key: `d${d.id}`, d }));
    const hs = mergeHistory(history.items, needle, subjects, (x) => [x.s.code, x.s.nameVi], 0);
    const used = new Set(hs.marked.values());
    const hd = mergeHistory(history.items.filter((h) => !used.has(h)), needle, decks, (x) => [x.d.title], 0);
    hd.marked.forEach((h) => used.add(h));
    const rest = mergeHistory(history.items.filter((h) => !used.has(h)), needle, [], () => [], 2).leftover;
    return [
      ...hs.ordered.map((x) => ({ ...x, history: hs.marked.get(x) })),
      ...hd.ordered.map((x) => ({ ...x, history: hd.marked.get(x) })),
      ...rest.map((q) => ({ kind: 'history' as const, key: `h${q}`, q })),
    ];
  }, [needle, subjectHits, deckList, history.items]);
  // The first real result is preselected once the answer for what is typed is in; before that, Enter searches the text.
  useEffect(() => {
    setHi(needle && resultsReady && suggestions[0] && suggestions[0].kind !== 'history' ? 0 : -1);
  }, [needle, resultsReady, suggestions]);
  const showHistory = searchFocus && suggestions.length > 0;
  const pick = (q: string) => {
    setSearch(q);
    history.add(q);
    setHi(-1);
    setFilters({ ...filters, q, page: 1 });
  };
  const choose = (x: Suggestion) => {
    if (x.kind === 'history') return pick(x.q);
    if (x.kind === 'deck') return navigate(`/app/flashcards/${x.d.id}`);
    // A subject: filter by it instead of matching text.
    history.add(x.s.code);
    setSearch('');
    setHi(-1);
    (document.activeElement as HTMLElement | null)?.blur();
    setFilters({ ...filters, q: undefined, subjectId: [x.s.id], page: 1 });
  };
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (showHistory && hi >= 0) {
        e.preventDefault();
        choose(suggestions[hi]);
      } else history.add(search);
    } else if (showHistory && e.key === 'ArrowDown') {
      e.preventDefault();
      setHi((i) => (i + 1) % suggestions.length);
    } else if (showHistory && e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Escape') {
      setHi(-1);
      (e.target as HTMLInputElement).blur();
    }
  };
  const [preview, setPreview] = useState<DocumentSummaryDto | null>(null);

  // The signed-in person's own school is ticked once per session when the library opens bare, so
  // results, counts, badge and chips all come from the one URL state.
  const { user } = useAuth();
  const { data: universities = [], isSuccess: uniReady } = useUniversities();
  const mySchool = user?.university?.id;
  const schoolPlan = useRef<'pending' | 'done' | null>(null);
  if (schoolPlan.current === null) {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SCHOOL_KEY) === '1';
    } catch {
      /* storage unavailable: once per page load */
    }
    schoolPlan.current = mySchool && !seen && !window.location.search ? 'pending' : 'done';
  }
  const schoolGate = schoolPlan.current === 'pending' && !uniReady;
  useEffect(() => {
    if (schoolPlan.current !== 'pending' || !uniReady) return;
    schoolPlan.current = 'done';
    try {
      sessionStorage.setItem(SCHOOL_KEY, '1');
    } catch {
      /* storage unavailable */
    }
    if (mySchool && !window.location.search && universities.some((u) => u.id === mySchool)) setFilters({ universityId: [mySchool], page: 1 });
  }, [uniReady, universities, mySchool, setFilters]);

  // "Tài liệu kỳ này": resolved once into the effective filters that the documents query, the deck
  // matching, the facets, the count, the pager and the panel's "Xem N kết quả" all use.
  const grades = useGrades({ enabled: Boolean(user) });
  const termIds = useMemo(() => inProgressSubjectIds(grades.data), [grades.data]);
  const gradesLoading = Boolean(user) && grades.isLoading;
  const scope = useMemo(
    () => resolveTermScope(filters, { signedIn: Boolean(user), gradesLoading, subjectIds: termIds }),
    [filters, user, gradesLoading, termIds],
  );
  const effective = scope.effective;
  const sort = scope.sort;
  const split = splitDeckFilter(effective);
  const { data: allDecks = [], isLoading: decksLoading } = useDecks();
  // Decks matching school, subject and search, whichever types are ticked (for the filter's count).
  const deckPool = useMemo(() => (split.docOnly ? [] : matchDecks(allDecks, effective)), [allDecks, effective, split.docOnly]);
  const deckN = split.wantDecks ? deckPool.length : 0;
  // Decks and documents are paged as one list (decks first), so every page but the last is full.
  const wanted = filters.page ?? 1;
  const size = filters.pageSize ?? LIB_PAGE;
  const win = pageSlice(wanted, deckN, size);
  const docFilters = { ...split.docFilters, pageSize: size };
  const gate = schoolGate || scope.waiting;
  const docs = useDocuments({ ...docFilters, page: win.docCount > 0 ? win.firstPage : 1 }, { enabled: !split.onlyDecks && !gate });
  const spill = win.docCount > 0 && win.skip + win.docCount > size;
  const docsB = useDocuments({ ...docFilters, page: win.firstPage + 1 }, { enabled: !split.onlyDecks && !gate && spill });
  const { data: facets } = useDocumentFacets(split.docFilters);
  const docTotal = split.onlyDecks ? 0 : (docs.data?.total ?? 0);
  const totalPages = pageCount(deckN, docTotal, size);
  const page = Math.min(wanted, totalPages);
  const decks = deckPool.slice(...win.decks).filter(() => split.wantDecks);
  const docItems = useMemo(
    () => (win.docCount > 0 ? [...(docs.data?.items ?? []), ...(spill ? (docsB.data?.items ?? []) : [])].slice(win.skip, win.skip + win.docCount) : []),
    [docs.data, docsB.data, win.docCount, win.skip, spill],
  );
  const isLoading = gate || (split.onlyDecks ? decksLoading : docs.isLoading || (spill && docsB.isLoading));
  // A page past the end (the list shrank) falls back to the last one.
  useEffect(() => {
    if (!isLoading && wanted > totalPages) setFilters({ ...filters, page: totalPages });
  }, [isLoading, wanted, totalPages]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new page starts at the top of the results, not wherever the pager left the scroll.
  // The pager scrolls back to the top of the results itself.
  const goPage = (p: number) => setFilters({ ...filters, page: p });
  const setSize = (s: number) => setFilters({ ...filters, pageSize: s, page: pageAfterResize(page, size, s) });
  const { isError, refetch, isFetching } = docs;
  const { data: subjectPage } = useSubjects({ pageSize: 200 });
  const toggleBookmark = useToggleBookmark();
  const download = useDownload();

  useEffect(() => {
    try {
      localStorage.setItem('kaned.library.view', view);
    } catch {
      /* storage unavailable */
    }
  }, [view]);

  useEffect(() => setSearch(filters.q ?? ''), [filters.q]);

  // Results follow the search box as you type, a beat after the last key.
  useEffect(() => {
    if (search === (filters.q ?? '')) return;
    const t = setTimeout(() => setFilters({ ...filters, q: search || undefined, page: 1 }), 300);
    return () => clearTimeout(t);
  }, [search, filters, setFilters]);

  useScrollLock(panelOpen);

  const subjects = subjectPage?.items ?? [];
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const uniById = useMemo(() => new Map(universities.map((u) => [u.id, u])), [universities]);
  const { data: schoolTerms = [] } = useTerms(filters.universityId?.length === 1 ? filters.universityId[0] : undefined);
  const termById = useMemo(() => new Map(schoolTerms.map((t) => [t.id, t.name])), [schoolTerms]);

  // Keep an open preview in step with bookmark changes.
  const previewDoc = preview ? (docItems.find((d) => d.id === preview.id) ?? preview) : null;

  const total = docTotal + deckN;

  const startDownload = (doc: DocumentSummaryDto) =>
    download.mutate(doc.id, {
      onSuccess: ({ fileUrl }) => {
        window.open(fileUrl, '_blank', 'noopener');
        toast.success('Đang tải xuống', doc.title);
      },
      onError: (e) => toast.error('Không tải được', toApiError(e).message),
    });

  const without = <T,>(list: T[] | undefined, v: T) => {
    const next = (list ?? []).filter((x) => x !== v);
    return next.length ? next : undefined;
  };
  const chips: Array<{ key: string; k: string; label: string; remove: () => void }> = [];
  if (filters.q)
    chips.push({
      key: 'q',
      k: 'Tìm',
      label: `“${filters.q}”`,
      remove: () => {
        setSearch('');
        setFilters({ ...filters, q: undefined, page: 1 });
      },
    });
  for (const id of filters.universityId ?? [])
    chips.push({ key: `u${id}`, k: 'Trường', label: uniById.get(id)?.code ?? '…', remove: () => setFilters({ ...filters, universityId: without(filters.universityId, id), termId: undefined, period: undefined, page: 1 }) });
  for (const y of filters.year ?? [])
    chips.push({ key: `y${y}`, k: 'Năm', label: String(y), remove: () => setFilters({ ...filters, year: without(filters.year, y), page: 1 }) });
  for (const id of filters.termId ?? [])
    chips.push({ key: `t${id}`, k: 'Kỳ học', label: termById.get(id) ?? '…', remove: () => setFilters({ ...filters, termId: without(filters.termId, id), page: 1 }) });
  for (const p of filters.period ?? [])
    chips.push({ key: `p${p}`, k: 'Block', label: p, remove: () => setFilters({ ...filters, period: without(filters.period, p), page: 1 }) });
  for (const s of filters.semester ?? [])
    chips.push({ key: `s${s}`, k: 'Học kỳ', label: SEMESTER_LABELS[s as Semester].vi, remove: () => setFilters({ ...filters, semester: without(filters.semester, s), page: 1 }) });
  for (const id of filters.subjectId ?? [])
    chips.push({ key: `m${id}`, k: 'Môn', label: subjectById.get(id)?.code ?? '…', remove: () => setFilters({ ...filters, subjectId: without(filters.subjectId, id), page: 1 }) });
  for (const t of filters.type ?? [])
    chips.push({ key: `t${t}`, k: 'Loại', label: t === FLASHCARD ? 'Luyện đề' : DOCUMENT_TYPE_LABELS[t as DocumentType].vi, remove: () => setFilters({ ...filters, type: without(filters.type, t), page: 1 }) });
  for (const f of filters.format ?? [])
    chips.push({ key: `f${f}`, k: 'Định dạng', label: f === 'LINK' ? 'Liên kết' : f === 'GITHUB' ? 'GitHub' : f === 'VIDEO' ? 'Video' : f, remove: () => setFilters({ ...filters, format: without(filters.format, f), page: 1 }) });
  if (filters.minRating)
    chips.push({ key: 'r', k: 'Đánh giá', label: `${filters.minRating}+`, remove: () => setFilters({ ...filters, minRating: undefined, page: 1 }) });

  const clearAll = () => {
    setSearch('');
    clear();
  };
  /** Leaves "Tài liệu kỳ này" for the whole library, most downloaded first. */
  const showAll = () => setFilters({ ...filters, sort: 'downloads', page: 1 });

  const sortOptions: PickOption[] = [
    ...(scope.available || scope.waiting
      ? [{ value: TERM_SORT, label: 'Tài liệu kỳ này', icon: <GraduationCap className="ic" />, hint: scope.subjects ? `${scope.subjects} môn` : undefined, group: 'Theo môn đang học' }]
      : []),
    ...DOCUMENT_SORTS.filter((s) => s !== 'relevance' || filters.q).map((s, i) => ({
      value: s,
      label: DOCUMENT_SORT_LABELS[s],
      icon: SORT_ICONS[s],
      group: (scope.available || scope.waiting) && i === 0 ? 'Sắp xếp' : undefined,
    })),
  ];


  return (
    <>
      <PageHead
        scene={<LibraryScene />}
        crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Thư viện' }]}
        title="Thư viện học liệu"
        description={`Ghi chép, slide, đề thi và báo cáo từ ${universities.length || 'nhiều'} trường.`}
      >
        <div className="ex-search-slot" ref={stick.slot} style={stick.stuck ? { minHeight: stick.stuck.height } : undefined}>
        <div
          className={cn('ex-search', stick.stuck && 'is-stuck')}
          style={stick.stuck ? { top: stick.stuck.top, left: stick.stuck.left, width: stick.stuck.width } : undefined}
        >
          <div className="input-group ex-search-box">
            <Search className="ic" />
            <label htmlFor="lib-q" className="sr-only">
              Tìm tài liệu
            </label>
            <input
              ref={searchInput}
              id="lib-q"
              type="search"
              placeholder="Tìm theo tên tài liệu, mã môn, tên môn, trường hoặc người đăng"
              className={cn('input input-lg', !search && !searchFocus && 'has-tw', search && 'has-clear')}
              value={search}
              onFocus={() => setSearchFocus(true)}
              onBlur={() => {
                setSearchFocus(false);
                setHi(-1);
                history.add(search);
              }}
              onChange={(e) => {
                setSearch(e.target.value);
                setHi(-1);
              }}
              onKeyDown={onSearchKey}
              autoComplete="off"
              role="combobox"
              aria-expanded={showHistory}
              aria-controls="lib-q-history"
              aria-autocomplete="list"
            />
            {!search && !searchFocus && (
              <span className="ex-tw" aria-hidden>
                Thử tìm <Typewriter phrases={SEARCH_HINTS} typeMs={45} holdMs={1800} />
              </span>
            )}
            <kbd className="ex-kbd">/</kbd>
            {search && (
              // Our own clear button: the browser's own "x" is a few pixels wide and sits against "Aa".
              <button
                type="button"
                className="ex-clear"
                aria-label="Xoá nội dung tìm kiếm"
                data-tip="Xoá"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setSearch('');
                  setHi(-1);
                  if (filters.q) setFilters({ ...filters, q: undefined, page: 1 });
                  searchInput.current?.focus();
                }}
              >
                <X className="ic ic-sm" />
              </button>
            )}
            <SearchOpts
              cs={Boolean(filters.cs)}
              ww={Boolean(filters.ww)}
              onChange={(o) => setFilters({ ...filters, q: search.trim() || filters.q, cs: o.cs ? '1' : undefined, ww: o.ww ? '1' : undefined, page: 1 })}
            />
          </div>
          {showHistory && (
            // Keep focus in the input while clicking inside the panel.
            <div className="sh-panel" id="lib-q-history" onMouseDown={(e) => e.preventDefault()}>
              {!needle && (
                <div className="sh-head">
                  <span>Tìm kiếm gần đây</span>
                  <button type="button" onClick={history.clear}>
                    Xóa tất cả
                  </button>
                </div>
              )}
              <ul role="listbox" aria-label={needle ? 'Gợi ý' : 'Lịch sử tìm kiếm'}>
                {suggestions.map((x, i) => (
                  <li key={x.key} role="option" aria-selected={i === hi} className={cn(i === hi && 'is-hi', `sh-${x.kind}`)}>
                    <button type="button" className="sh-item" onClick={() => choose(x)} onMouseEnter={() => setHi(i)}>
                      {x.kind === 'history' ? (
                        <>
                          <Clock className="ic ic-sm" aria-hidden />
                          <span>
                            <Mark text={x.q} needle={needle} />
                          </span>
                        </>
                      ) : x.kind === 'subject' ? (
                        <>
                          {x.history ? <Clock className="ic ic-sm" aria-label="Đã tìm trước đây" /> : <BookOpen className="ic ic-sm" aria-hidden />}
                          <b className="sh-code">
                            <Mark text={x.s.code} needle={needle} />
                          </b>
                          <span className="sh-name">
                            <Mark text={x.s.nameVi} needle={needle} />
                          </span>
                          <em className="sh-hint">
                            {x.s.university?.code ? `${x.s.university.code} · ` : ''}
                            {x.s.documentCount ? `${fmtInt(x.s.documentCount)} tài liệu` : 'chưa có tài liệu'}
                          </em>
                        </>
                      ) : (
                        <>
                          {x.history ? <Clock className="ic ic-sm" aria-label="Đã tìm trước đây" /> : <Layers className="ic ic-sm sh-deck-ic" aria-hidden />}
                          <span className="sh-name">
                            <Mark text={x.d.title} needle={needle} />
                          </span>
                          <em className="sh-hint">Luyện đề · {fmtInt(x.d.questionCount)} câu</em>
                        </>
                      )}
                    </button>
                    {(x.kind === 'history' || x.history) && (
                      <button type="button" className="sh-del" aria-label={`Xóa “${x.kind === 'history' ? x.q : x.history}” khỏi lịch sử`} onClick={() => history.remove(x.kind === 'history' ? x.q : x.history!)}>
                        <X className="ic ic-sm" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        </div>
      </PageHead>

      <div className="container explore-layout">
        <Filters
          filters={filters}
          onChange={setFilters}
          onClear={clearAll}
          universities={universities}
          subjects={subjects}
          facets={facets}
          flashcardCount={deckPool.length}
          resultCount={total}
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          activeCount={activeCount}
        />

        <CardSubjectProvider value={{ subjectIds: filters.subjectId ?? null, q: filters.q ?? null }}>
        <section className="results" aria-label="Kết quả">
          <div className="results-bar">
            <button type="button" className="btn btn-secondary btn-sm filters-toggle" onClick={() => setPanelOpen(true)}>
              <SlidersHorizontal className="ic ic-sm" />
              Bộ lọc
              <span className="filters-n">{activeCount || ''}</span>
            </button>
            <p className="results-count" aria-live="polite">
              {isLoading ? (
                <span className="rc-note">Đang tải…</span>
              ) : total ? (
                <>
                  <b>{fmtInt(total)}</b>
                  <span className="rc-unit">tài liệu{filters.q ? ` cho “${filters.q}”` : ''}</span>
                </>
              ) : (
                <span className="rc-note">{`Không có tài liệu${filters.q ? ` cho “${filters.q}”` : ''}`}</span>
              )}
              {isFetching && !isLoading && <span className="kbd-hint"> · đang cập nhật</span>}
              {scope.active && !isLoading && total > 0 && (
                <span className="rc-scope">
                  Tài liệu của {scope.subjects} môn bạn đang học
                  <button type="button" className="link" onClick={showAll}>
                    Xem tất cả
                  </button>
                </span>
              )}
            </p>
            <span className="spacer" />
            <div className="sort">
              <span aria-hidden>Sắp xếp</span>
              <Pick
                className="sort-pick"
                label="Sắp xếp"
                value={sort}
                options={sortOptions}
                fit
                onChange={(v) =>
                  setFilters({ ...filters, sort: v as LibrarySort, ...(v === TERM_SORT ? { subjectId: undefined } : {}), page: 1 })
                }
              />
            </div>
            <div className="seg seg-sm" role="group" aria-label="Kiểu hiển thị">
              <button type="button" aria-pressed={view === 'grid'} aria-label="Dạng lưới" data-tip="Dạng lưới" onClick={() => setView('grid')}>
                <LayoutGrid className="ic ic-sm" />
              </button>
              <button type="button" aria-pressed={view === 'list'} aria-label="Dạng danh sách" data-tip="Dạng danh sách" onClick={() => setView('list')}>
                <List className="ic ic-sm" />
              </button>
            </div>
          </div>

          <div className={chips.length ? 'active-chips has' : 'active-chips'}>
            {chips.map((c) => (
              <Chip key={c.key} k={c.k} onRemove={c.remove}>
                {c.label}
              </Chip>
            ))}
            {chips.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm chip-clear wipe-btn" onClick={(e) => wipeClear(e.currentTarget, clearAll)}>
                Đặt lại bộ lọc
                <RotateCcw className="ic ic-xs" aria-hidden />
              </button>
            )}
          </div>

          {isError ? (
            <ErrorState title="Không tải được thư viện" onRetry={() => refetch()} />
          ) : isLoading ? (
            <div className={view === 'grid' ? 'grid-docs grid-3' : 'list-docs'} aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (view === 'grid' ? <DocCardSkeleton key={i} /> : <DocRowSkeleton key={i} />))}
            </div>
          ) : !docItems.length && !decks.length && !total && scope.active ? (
            <EmptyState
              title="Chưa có tài liệu cho các môn bạn đang học"
              description={`Kaned chưa có tài liệu cho ${scope.subjects} môn bạn đánh dấu “Đang học”.`}
              action={
                <button type="button" className="btn btn-primary" onClick={showAll}>
                  Xem tất cả
                </button>
              }
            />
          ) : !docItems.length && !decks.length && !total ? (
            <EmptyState
              title={filters.q ? `Không có gì khớp “${filters.q}” với bộ lọc này` : 'Không có tài liệu nào khớp bộ lọc'}
              description={
                activeCount
                  ? 'Thử bỏ bớt bộ lọc, nhất là năm học và học kỳ.'
                  : 'Kiểm tra chính tả hoặc tìm theo mã môn, vd. CSD201.'
              }
              action={
                <>
                  {(activeCount > 0 || filters.q) && (
                    <button type="button" className="btn btn-primary" onClick={clearAll}>
                      Xoá tìm kiếm và bộ lọc
                    </button>
                  )}
                  <Link
                    to={filters.subjectId?.length === 1 ? `/app/upload?subject=${filters.subjectId[0]}${filters.universityId?.length === 1 ? `&university=${filters.universityId[0]}` : ""}` : "/app/upload"}
                    className="btn btn-secondary"
                  >
                    Chia sẻ tài liệu đầu tiên
                  </Link>
                </>
              }
            />
          ) : (
            <div className={view === 'grid' ? 'grid-docs grid-3' : 'list-docs'}>
              {decks.map((d) => (view === 'grid' ? <DeckDocCard key={`deck-${d.id}`} d={d} /> : <DeckDocRow key={`deck-${d.id}`} d={d} />))}
              {docItems.map((doc) =>
                view === 'grid' ? (
                  <DocCard key={doc.id} doc={doc} onToggleBookmark={(id) => toggleBookmark.mutate(id)} onPreview={setPreview} />
                ) : (
                  <DocRow
                    key={doc.id}
                    doc={doc}
                    onToggleBookmark={(id) => toggleBookmark.mutate(id)}
                    onPreview={setPreview}
                    onDownload={startDownload}
                  />
                ),
              )}
            </div>
          )}

          {!isLoading && (
            <Pagination
              page={page}
              total={deckN + docTotal}
              size={size}
              sizes={LIB_SIZES}
              unit="tài liệu"
              onPage={goPage}
              onSize={setSize}
              scrollTarget="section.results"
            />
          )}
        </section>
        </CardSubjectProvider>
      </div>

      <QuickPreview
        doc={previewDoc}
        onClose={() => setPreview(null)}
        onToggleBookmark={(id) => toggleBookmark.mutate(id)}
        onDownload={startDownload}
        downloading={download.isPending}
      />
    </>
  );
}
