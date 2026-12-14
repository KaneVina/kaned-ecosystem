import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  KeyRound,
  Lock,
  Check,
  Search,
  SlidersHorizontal,
  Star,
  CalendarCheck,
  CircleCheckBig,
  Clock,
  Flame,
  LayoutGrid,
  Layers,
  Lightbulb,
  List,
  ListTree,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  Trophy,
} from 'lucide-react';
import { foldVi, STAFF_ROLES, type DeckSummaryDto } from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { TextScramble } from '@/components/ui/TextScramble';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { CountUp } from '@/components/ui/CountUp';
import { useAuth } from '@/providers/AuthProvider';
import { cn } from '@/lib/cn';
import { fmtDateTime, fmtInt, fmtRelative, timeAgo } from '@/lib/format';
import { ShareButton } from '@/components/ui/ShareButton';
import { buildShareUrl } from '@/lib/share';
import { useDecks, useStarDeck } from './api';
import { useUniversities } from '@/features/catalog/queries';
import { useSubjectColor } from './colors';
import { exactPattern, exactTerms, fmtScore, highlight, summaryCounts, useStudySettings, type Terms } from './model';
import { SearchOpts } from '@/components/ui/SearchOpts';
import { Typewriter } from '@/components/ui/Typewriter';
import { UnlockDialog, isLocked } from './UnlockDeck';
import { LatestTerm } from './LatestTerm';
import './decks.css';

type Show = 'all' | 'studying' | 'new' | 'due' | 'done';
type Sort = 'recent' | 'progress' | 'due' | 'size' | 'updated' | 'name';
type View = 'grid' | 'list';

const SORTS: Array<{ v: Sort; label: string }> = [
  { v: 'recent', label: 'Học gần đây' },
  { v: 'due', label: 'Cần ôn nhiều nhất' },
  { v: 'progress', label: 'Tiến độ thấp nhất' },
  { v: 'size', label: 'Nhiều câu nhất' },
  { v: 'updated', label: 'Mới cập nhật' },
  { v: 'name', label: 'Mã môn A–Z' },
];

const PREFS_KEY = 'kaned.decks.list';
function usePrefs() {
  const [prefs, setPrefs] = useState<{ sort: Sort; view: View }>(() => {
    try {
      return { sort: 'recent', view: 'grid', ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
    } catch {
      return { sort: 'recent', view: 'grid' };
    }
  });
  const set = (p: Partial<typeof prefs>) =>
    setPrefs((cur) => {
      const next = { ...cur, ...p };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* private mode */
      }
      return next;
    });
  return [prefs, set] as const;
}

const DAY = 86_400_000;
const vnDay = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
const studied = (d: DeckSummaryDto) => Boolean(d.progress && d.progress.seen > 0);
/** Started, or starred to study: the "Đang học" list. */
const inProgress = (d: DeckSummaryDto) => studied(d) || Boolean(d.starred);
const notStarted = (d: DeckSummaryDto) => !studied(d) && !d.starred && !d.certificate;
/** Questions to go over again: wrong, guessed or forgotten, plus reviews falling due today. */
const dueOf = (d: DeckSummaryDto, srs: boolean) => (d.progress ? summaryCounts(d.progress, srs).bad + (srs ? (d.progress.dueToday ?? 0) : 0) : 0);
const knownPct = (d: DeckSummaryDto, srs: boolean) => (d.progress && d.questionCount ? (summaryCounts(d.progress, srs).ok / d.questionCount) * 100 : 0);
/** Every question known: the "Hoàn thành" tab. */
/** Finished: every question known, or a certificate for it (which stays when progress is cleared). */
const isDone = (d: DeckSummaryDto, srs: boolean) => Boolean(d.certificate) || (d.questionCount > 0 && knownPct(d, srs) >= 100);
/** Changed since the learner last studied it, or published in the last week and not opened yet. */
const isFresh = (d: DeckSummaryDto) => {
  const upd = new Date(d.updatedAt).getTime();
  if (Date.now() - upd > 7 * DAY) return false;
  return !d.progress || new Date(d.progress.updatedAt).getTime() < upd;
};

/** Days in a row with study, ending today (or yesterday, so the streak survives until tonight). */
function streakOf(days: Set<string>) {
  let n = 0;
  let t = Date.now();
  if (!days.has(vnDay(t))) t -= DAY;
  while (days.has(vnDay(t))) {
    n++;
    t -= DAY;
  }
  return n;
}

/** Wraps the parts of `text` that match the search in <mark>: without accents, or exactly with Aa/ab. */
function Hl({ text, terms }: { text: string; terms: Terms }) {
  if (!terms.length) return <>{text}</>;
  return (
    <>
      {highlight(text, terms).map((x, i) => (x.hit ? <mark key={i}>{x.t}</mark> : <span key={i}>{x.t}</span>))}
    </>
  );
}

type SubjectHit = { code: string; name: string; uni: string; decks: number };


const DECK_TITLES = ['Luyện đề', 'Ôn tập trắc nghiệm', 'Lật thẻ', 'Ôn tập thực hành', 'Thi thử', 'Mẹo nhớ'];
export function DecksPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data = [], isLoading, isError, refetch } = useDecks();
  const [settings] = useStudySettings();
  const srs = settings.srs;
  // The search palette's "Xem tất cả" opens this page with ?q=.
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [opt, setOpt] = useState({ cs: false, ww: false });
  const [unis, setUnis] = useState<string[]>([]);
  const [peOnly, setPeOnly] = useState(false);
  const [show, setShow] = useState<Show>('all');
  const [prefs, setPrefs] = usePrefs();
  const staff = user && STAFF_ROLES.includes(user.role);
  const hints = useMemo(() => [...new Set(data.map((d) => `“${d.subject.code}”`))].slice(0, 4).concat('“ôn thi cuối kỳ”'), [data]);
  const exact = useMemo(() => (opt.cs || opt.ww ? exactPattern(q, opt.cs, opt.ww) : null), [q, opt]);
  const terms = useMemo<Terms>(() => (exact ? exactTerms(exact) : foldVi(q.trim()).split(/\s+/).filter(Boolean)), [q, exact]);

  const universities = useMemo(() => {
    const map = new Map<string, DeckSummaryDto['subject']['university'] & { n: number }>();
    for (const d of data) {
      const u = d.subject.university;
      map.set(u.id, { ...u, n: (map.get(u.id)?.n ?? 0) + 1 });
    }
    return [...map.values()];
  }, [data]);

  const matched = useMemo(
    () =>
      data.filter((d) => {
        if (unis.length && !unis.includes(d.subject.university.id)) return false;
        if (peOnly && !(d.peCount ?? 0)) return false;
        const text = `${d.title} ${d.subject.code} ${d.subject.nameVi} ${d.description ?? ''}`;
        if (exact) return new RegExp(exact.source, exact.flags.replace('g', '')).test(text);
        const hay = foldVi(text);
        return terms.every((t) => hay.includes(t));
      }),
    [data, terms, exact, unis, peOnly],
  );

  const counts = useMemo(
    () => ({
      all: matched.length,
      studying: matched.filter((d) => inProgress(d) && !isDone(d, srs)).length,
      due: matched.filter((d) => dueOf(d, srs) > 0).length,
      new: matched.filter(notStarted).length,
      done: matched.filter((d) => isDone(d, srs)).length,
    }),
    [matched, srs],
  );

  const list = useMemo(() => {
    const keep = matched.filter((d) =>
      show === 'studying'
        ? inProgress(d) && !isDone(d, srs)
        : show === 'new'
          ? notStarted(d)
          : show === 'due'
            ? dueOf(d, srs) > 0
            : show === 'done'
              ? isDone(d, srs)
              : true,
    );
    const by: Record<Sort, (a: DeckSummaryDto, b: DeckSummaryDto) => number> = {
      recent: (a, b) => (b.progress?.updatedAt ?? '').localeCompare(a.progress?.updatedAt ?? '') || a.subject.code.localeCompare(b.subject.code),
      due: (a, b) => dueOf(b, srs) - dueOf(a, srs),
      progress: (a, b) => Number(studied(b)) - Number(studied(a)) || knownPct(a, srs) - knownPct(b, srs),
      size: (a, b) => b.questionCount - a.questionCount,
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      name: (a, b) => a.subject.code.localeCompare(b.subject.code) || a.title.localeCompare(b.title),
    };
    return [...keep].sort(by[prefs.sort]);
  }, [matched, show, prefs.sort, srs]);

  const grouped = show === 'all' && !q && prefs.sort === 'recent';
  const studying = grouped ? list.filter((d) => inProgress(d) && !isDone(d, srs)) : [];
  const done = grouped ? list.filter((d) => isDone(d, srs)) : [];
  const others = grouped ? list.filter((d) => !(inProgress(d) || isDone(d, srs))) : list;

  const filterChips: Array<{ v: Show; label: string }> = [
    { v: 'all', label: 'Tất cả' },
    { v: 'studying', label: 'Đang học' },
    { v: 'due', label: 'Cần ôn' },
    { v: 'new', label: 'Chưa học' },
    { v: 'done', label: 'Hoàn thành' },
  ];

  // Subjects for the search suggestions, from the decks themselves.
  const subjects = useMemo(() => {
    const m = new Map<string, SubjectHit>();
    for (const d of data) {
      const k = d.subject.code;
      m.set(k, { code: k, name: d.subject.nameVi, uni: d.subject.university.code, decks: (m.get(k)?.decks ?? 0) + 1 });
    }
    return [...m.values()];
  }, [data]);

  const grid = (items: DeckSummaryDto[], offset = 0) => (
    <div className={prefs.view === 'grid' ? 'dk-deck-grid' : 'dk-deck-rows'}>
      {items.map((d, i) =>
        prefs.view === 'grid' ? (
          <DeckCard key={d.id} d={d} srs={srs} terms={terms} i={offset + i} />
        ) : (
          <DeckRow key={d.id} d={d} srs={srs} terms={terms} i={offset + i} />
        ),
      )}
    </div>
  );
  const filterCount = unis.length + (peOnly ? 1 : 0);
  const clearAll = () => {
    setQ('');
    setShow('all');
    setUnis([]);
    setPeOnly(false);
  };

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Luyện đề' }]}
        title={<TextScramble words={DECK_TITLES} />}
        description={`Bộ đề ôn thi theo môn: luyện trắc nghiệm, lật thẻ, thi thử có tính giờ.${
          data.length
            ? ` Kaned gồm ${fmtInt(data.length)} bộ đề với ${fmtInt(data.reduce((n, d) => n + d.questionCount, 0))} câu hỏi và ${fmtInt(data.reduce((n, d) => n + d.tipCount, 0))} mẹo.`
            : ''
        }`}
        actions={
          staff ? (
            <Link className="btn btn-secondary btn-sm" to="/admin/decks">
              Quản lý bộ đề
            </Link>
          ) : undefined
        }
      />
      <div className="container dk-body">
        {isLoading ? (
          <>
            <Skeleton style={{ height: 150, borderRadius: 16, marginBottom: 30 }} />
            <div className="dk-deck-grid">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} style={{ height: 250, borderRadius: 14 }} />
              ))}
            </div>
          </>
        ) : isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : !data.length ? (
          <EmptyState
            title="Chưa có bộ đề nào"
            description={staff ? 'Nhập bộ đề đầu tiên ở trang quản trị bằng file .md theo định dạng của Kaned.' : 'Chưa có bộ đề nào.'}
            action={
              staff ? (
                <Link className="btn btn-primary" to="/admin/decks">
                  Nhập bộ đề
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="dk-top">
              <Today decks={data} srs={srs} name={user?.name ?? ''} onShowDue={() => setShow('due')} />

              <div className="dk-searchrow">
                <DeckSearch
                  value={q}
                  onChange={setQ}
                  opt={opt}
                  onOpt={setOpt}
                  hints={hints}
                  subjects={subjects}
                  decks={data}
                  onDeck={(d) => navigate(`/app/flashcards/${d.id}`)}
                />
                <DeckFilter
                  universities={universities}
                  unis={unis}
                  onUnis={setUnis}
                  peOnly={peOnly}
                  onPeOnly={setPeOnly}
                  count={filterCount}
                  peTotal={data.filter((d) => (d.peCount ?? 0) > 0).length}
                />
              </div>
            </div>

            <div className="dk-toolbar" role="toolbar" aria-label="Lọc và sắp xếp bộ đề">
              <div className="dk-chips" role="radiogroup" aria-label="Hiện">
                {filterChips.map((c) => (
                  <button
                    key={c.v}
                    type="button"
                    role="radio"
                    aria-checked={show === c.v}
                    className={cn('dk-chip', show === c.v && 'is-on', c.v === 'due' && counts.due > 0 && 'is-due', c.v === 'done' && counts.done > 0 && 'is-done')}
                    onClick={() => setShow(c.v)}
                  >
                    {c.label}
                    <span>{fmtInt(counts[c.v])}</span>
                  </button>
                ))}
              </div>
              <span className="spacer" />
              <select className="select select-sm" value={prefs.sort} onChange={(e) => setPrefs({ sort: e.target.value as Sort })} aria-label="Sắp xếp">
                {SORTS.map((x) => (
                  <option key={x.v} value={x.v}>
                    {x.label}
                  </option>
                ))}
              </select>
              <div className="seg dk-view" role="radiogroup" aria-label="Kiểu xem">
                <button type="button" role="radio" aria-checked={prefs.view === 'grid'} className={cn(prefs.view === 'grid' && 'is-on')} onClick={() => setPrefs({ view: 'grid' })} title="Dạng thẻ">
                  <LayoutGrid className="ic ic-sm" />
                </button>
                <button type="button" role="radio" aria-checked={prefs.view === 'list'} className={cn(prefs.view === 'list' && 'is-on')} onClick={() => setPrefs({ view: 'list' })} title="Dạng danh sách">
                  <List className="ic ic-sm" />
                </button>
              </div>
            </div>

            {!list.length ? (
              <div className="dk-none">
                <p>
                  {q
                    ? `Không có bộ đề nào khớp “${q.trim()}”${show !== 'all' ? ' trong mục này' : ''}.`
                    : show === 'due'
                      ? 'Không còn câu nào cần ôn.'
                      : show === 'studying'
                        ? 'Bạn chưa bắt đầu bộ đề nào. Bấm ngôi sao trên một bộ đề để đưa vào mục Đang học.'
                        : show === 'done'
                          ? 'Chưa có bộ đề nào thuộc hết 100%.'
                          : 'Bạn đã mở hết các bộ đề.'}
                </p>
                {(q || show !== 'all' || filterCount > 0) && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={clearAll}>
                    Bỏ lọc
                  </button>
                )}
              </div>
            ) : grouped ? (
              <>
                {studying.length > 0 && (
                  <section className="dk-section dk-section-first">
                    <h2 className="t-h3 dk-list-h">Đang học</h2>
                    {grid(studying)}
                  </section>
                )}
                {done.length > 0 && (
                  <section className={cn('dk-section', !studying.length && 'dk-section-first')}>
                    <h2 className="t-h3 dk-list-h">Đã hoàn thành</h2>
                    {grid(done, studying.length)}
                  </section>
                )}
                {others.length > 0 && (
                  <section className={cn('dk-section', !studying.length && !done.length && 'dk-section-first')}>
                    <h2 className="t-h3 dk-list-h">{studying.length || done.length ? 'Bộ đề khác' : 'Tất cả bộ đề'}</h2>
                    {grid(others, studying.length + done.length)}
                  </section>
                )}
              </>
            ) : (
              <section className="dk-section dk-section-first">
                <h2 className="t-h3 dk-list-h">{q ? `${fmtInt(list.length)} bộ đề khớp “${q.trim()}”` : `${fmtInt(list.length)} bộ đề`}</h2>
                {grid(list)}
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}

/* ─────────────────────────────── search & filter ─────────────────────────────── */

function MarkHit({ text, needle }: { text: string; needle: string }) {
  if (!needle) return <>{text}</>;
  const folded = [...text].map((c) => foldVi(c)[0] ?? c).join('').toLowerCase();
  const i = folded.indexOf(foldVi(needle).toLowerCase());
  if (i < 0) return <>{text}</>;
  const chars = [...text];
  const n = [...foldVi(needle)].length;
  return (
    <>
      {chars.slice(0, i).join('')}
      <mark className="sh-mark">{chars.slice(i, i + n).join('')}</mark>
      {chars.slice(i + n).join('')}
    </>
  );
}

/** The deck search: subject suggestions while typing (like the library), Aa and ab. */
function DeckSearch({
  value,
  onChange,
  opt,
  onOpt,
  hints,
  subjects,
  decks,
  onDeck,
}: {
  value: string;
  onChange: (v: string) => void;
  opt: { cs: boolean; ww: boolean };
  onOpt: (o: { cs: boolean; ww: boolean }) => void;
  hints: string[];
  subjects: SubjectHit[];
  decks: DeckSummaryDto[];
  onDeck: (d: DeckSummaryDto) => void;
}) {
  const [focus, setFocus] = useState(false);
  const [hi, setHi] = useState(-1);
  const needle = value.trim();
  type Sug = { kind: 'subject'; key: string; s: SubjectHit } | { kind: 'deck'; key: string; d: DeckSummaryDto };
  const sugs = useMemo<Sug[]>(() => {
    if (!needle) return [];
    const n = foldVi(needle).toLowerCase();
    const subj = subjects
      .map((s) => {
        const code = foldVi(s.code).toLowerCase();
        const words = foldVi(s.name).toLowerCase().split(/[^a-z0-9]+/);
        const rank = code.startsWith(n) ? 0 : code.includes(n) ? 1 : words.some((w) => w.startsWith(n)) || foldVi(s.name).toLowerCase().includes(n) ? 2 : 3;
        return { s, rank };
      })
      .filter((x) => x.rank < 3 && x.s.code.toLowerCase() !== needle.toLowerCase())
      .sort((a, b) => a.rank - b.rank || a.s.code.localeCompare(b.s.code))
      .slice(0, 6)
      .map(({ s }) => ({ kind: 'subject' as const, key: `s${s.code}`, s }));
    const dk = decks
      .filter((d) => foldVi(d.title).toLowerCase().includes(n))
      .slice(0, 3)
      .map((d) => ({ kind: 'deck' as const, key: `d${d.id}`, d }));
    return [...subj, ...dk];
  }, [needle, subjects, decks]);
  const open = focus && sugs.length > 0;
  const choose = (x: Sug) => {
    setHi(-1);
    if (x.kind === 'deck') return onDeck(x.d);
    onChange(x.s.code);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const typing = !value && !focus && hints.length > 0;
  return (
    <div className="ex-search dk-bigsearch dk-search">
      <div className="input-group ex-search-box">
        <Search className="ic" />
        <label htmlFor="dk-q" className="sr-only">
          Tìm bộ đề
        </label>
        <input
          id="dk-q"
          type="search"
          className={cn('input input-lg', typing && 'has-tw')}
          placeholder="Tìm theo mã môn, tên môn hoặc tên bộ đề"
          value={value}
          onFocus={() => setFocus(true)}
          onBlur={() => {
            setFocus(false);
            setHi(-1);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setHi(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && open && hi >= 0) {
              e.preventDefault();
              choose(sugs[hi]);
            } else if (open && e.key === 'ArrowDown') {
              e.preventDefault();
              setHi((i) => (i + 1) % sugs.length);
            } else if (open && e.key === 'ArrowUp') {
              e.preventDefault();
              setHi((i) => (i <= 0 ? sugs.length - 1 : i - 1));
            } else if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
          }}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls="dk-q-sug"
          aria-autocomplete="list"
        />
        {typing && (
          <span className="ex-tw" aria-hidden>
            Thử tìm <Typewriter phrases={hints} typeMs={45} holdMs={1800} />
          </span>
        )}
        <SearchOpts cs={opt.cs} ww={opt.ww} onChange={onOpt} />
      </div>
      {open && (
        <div className="sh-panel" id="dk-q-sug" onMouseDown={(e) => e.preventDefault()}>
          <ul role="listbox" aria-label="Gợi ý">
            {sugs.map((x, i) => (
              <li key={x.key} role="option" aria-selected={i === hi} className={cn(i === hi && 'is-hi', `sh-${x.kind}`)}>
                <button type="button" className="sh-item" onClick={() => choose(x)} onMouseEnter={() => setHi(i)}>
                  {x.kind === 'subject' ? (
                    <>
                      <BookOpen className="ic ic-sm" aria-hidden />
                      <b className="sh-code">
                        <MarkHit text={x.s.code} needle={needle} />
                      </b>
                      <span className="sh-name">
                        <MarkHit text={x.s.name} needle={needle} />
                      </span>
                      <em className="sh-hint">
                        {x.s.uni} · {fmtInt(x.s.decks)} bộ đề
                      </em>
                    </>
                  ) : (
                    <>
                      <Layers className="ic ic-sm sh-deck-ic" aria-hidden />
                      <span className="sh-name">
                        <MarkHit text={x.d.title} needle={needle} />
                      </span>
                      <em className="sh-hint">{fmtInt(x.d.questionCount)} câu</em>
                    </>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Filter button beside the search: school and practical exam (PE). */
function DeckFilter({
  universities,
  unis,
  onUnis,
  peOnly,
  onPeOnly,
  count,
  peTotal,
}: {
  universities: Array<{ id: string; code: string; n: number }>;
  unis: string[];
  onUnis: (v: string[]) => void;
  peOnly: boolean;
  onPeOnly: (v: boolean) => void;
  count: number;
  peTotal: number;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data: allUnis } = useUniversities();
  const nameOf = (id: string) => allUnis?.find((u) => u.id === id)?.name ?? '';
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="dk-filter" ref={ref}>
      <button type="button" className={cn('dk-filter-btn', (open || count > 0) && 'is-on')} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)}>
        <SlidersHorizontal className="ic ic-sm" />
        <span>Bộ lọc</span>
        {count > 0 && <b>{count}</b>}
      </button>
      {open && (
        <div className="dk-filter-pop" role="dialog" aria-label="Bộ lọc bộ đề">
          <div className="dk-filter-head">
            <b>Bộ lọc</b>
            {count > 0 && (
              <button
                type="button"
                onClick={() => {
                  onUnis([]);
                  onPeOnly(false);
                }}
              >
                Xoá lọc
              </button>
            )}
          </div>
          <p className="dk-filter-label">Trường</p>
          <ul className="dk-filter-list">
            {universities.map((u) => {
              const on = unis.includes(u.id);
              return (
                <li key={u.id}>
                  <label className={cn('dk-filter-opt', on && 'is-on')}>
                    <input type="checkbox" checked={on} onChange={() => onUnis(on ? unis.filter((x) => x !== u.id) : [...unis, u.id])} />
                    <span className="dk-filter-box" aria-hidden>
                      <Check className="ic" />
                    </span>
                    <span className="dk-filter-name">
                      <b>{u.code}</b>
                      {nameOf(u.id) && <small>{nameOf(u.id)}</small>}
                    </span>
                    <em>{fmtInt(u.n)}</em>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="dk-filter-label">Kỳ thi</p>
          <label className={cn('dk-filter-opt', peOnly && 'is-on')}>
            <input type="checkbox" checked={peOnly} onChange={() => onPeOnly(!peOnly)} />
            <span className="dk-filter-box" aria-hidden>
              <Check className="ic" />
            </span>
            <span className="dk-filter-name">
              <b>Có đề thực hành (PE)</b>
              <small>Có câu thi thực hành ngoài trắc nghiệm</small>
            </span>
            <em>{fmtInt(peTotal)}</em>
          </label>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────── today ─────────────────────────────── */

function Today({ decks, srs, name, onShowDue }: { decks: DeckSummaryDto[]; srs: boolean; name: string; onShowDue: () => void }) {
  const mine = decks.filter(studied);
  const s = useMemo(() => {
    const days = new Set(mine.flatMap((d) => d.progress?.days ?? []));
    const total = mine.reduce((n, d) => n + d.questionCount, 0);
    const known = mine.reduce((n, d) => n + summaryCounts(d.progress!, srs).ok, 0);
    const due = mine.reduce((n, d) => n + dueOf(d, srs), 0);
    const scores = mine.map((d) => d.progress?.bestScore).filter((x): x is number => x != null);
    const last = [...mine].sort((a, b) => b.progress!.updatedAt.localeCompare(a.progress!.updatedAt))[0];
    const mostDue = [...mine].sort((a, b) => dueOf(b, srs) - dueOf(a, srs))[0];
    const week = Array.from({ length: 14 }, (_, i) => {
      const t = Date.now() - (13 - i) * DAY;
      const key = vnDay(t);
      return { key, on: days.has(key), today: i === 13, dow: new Date(t + 7 * 3600_000).getUTCDay() };
    });
    return { streak: streakOf(days), total, known, due, best: scores.length ? Math.max(...scores) : null, last, mostDue, week, todayDone: days.has(vnDay(Date.now())) };
  }, [mine, srs]);

  const first = name.trim().split(/\s+/).slice(-1)[0] || 'bạn';
  if (!mine.length) {
    return (
      <section className="dk-today is-empty">
        <div className="dk-today-main">
          <span className="dk-today-kicker">
            <Sparkles className="ic ic-xs" />
            Bắt đầu
          </span>
          <h2>Chào {first}, chọn một môn để bắt đầu ôn</h2>
          <p>Kết quả từng câu được lưu lại. Câu sai sẽ quay lại khi đến hạn ôn.</p>
        </div>
      </section>
    );
  }

  const pct = s.total ? Math.round((s.known / s.total) * 100) : 0;
  const dow = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  return (
    <section className="dk-today" aria-label="Hôm nay">
      <div className="dk-today-main">
        <span className="dk-today-kicker">
          <CalendarCheck className="ic ic-xs" />
          {s.todayDone ? 'Hôm nay bạn đã học' : 'Hôm nay'}
        </span>
        <h2>
          {s.due > 0
            ? `${first} ơi, có ${fmtInt(s.due)} câu đang chờ bạn ôn`
            : s.todayDone
              ? `${first}, hôm nay không còn câu nào cần ôn`
              : `${first}, học tiếp từ chỗ bạn dừng nhé`}
        </h2>
        <div className="dk-today-actions">
          {s.last && (
            <Link className="btn btn-primary" to={`/app/flashcards/${s.last.id}/practice`}>
              <Play className="ic ic-sm" />
              Học tiếp {s.last.subject.code}
            </Link>
          )}
          {s.due > 0 && s.mostDue && (
            <button type="button" className="btn btn-secondary" onClick={onShowDue}>
              <RotateCcw className="ic ic-sm" />
              Xem bộ đề cần ôn
            </button>
          )}
        </div>
        <div className="dk-week" aria-label={`Ngày học trong 14 ngày qua: ${s.week.filter((w) => w.on).length} ngày`}>
          {s.week.map((w, i) => (
            <span
              key={w.key}
              className={cn('dk-week-d', w.on && 'is-on', w.today && 'is-today')}
              style={{ '--i': i } as CSSProperties}
              title={`${w.key.split('-').reverse().join('/')}${w.on ? ' · có học' : ''}`}
            >
              <i />
              <small>{w.today ? 'Nay' : dow[w.dow]}</small>
            </span>
          ))}
        </div>
      </div>
      <div className="dk-today-stats">
        <Stat icon={<Flame className="ic" />} tone="flame" value={s.streak} label="ngày liên tiếp" hint={s.streak ? 'Học mỗi ngày để giữ chuỗi' : 'Học hôm nay để bắt đầu chuỗi'} />
        <Stat icon={<CircleCheckBig className="ic" />} tone="good" value={s.known} label={`câu đã thuộc · ${pct}%`} hint={`Trên ${fmtInt(s.total)} câu của ${mine.length} bộ đề đang học`} />
        <Stat icon={<RotateCcw className="ic" />} tone={s.due ? 'bad' : 'muted'} value={s.due} label="câu cần ôn" hint="Câu sai, câu đoán và câu đến hạn ôn hôm nay" />
        <Stat
          icon={<Trophy className="ic" />}
          tone="gold"
          value={0}
          text={s.best != null ? fmtScore(s.best) : '–'}
          label={s.best != null ? 'điểm thi thử cao nhất' : 'chưa thi thử'}
          hint="Điểm cao nhất trên thang 10 ở các bộ đề"
        />
      </div>
    </section>
  );
}

function Stat({ icon, tone, value, label, hint, text }: { icon: ReactNode; tone: string; value: number; label: string; hint: string; text?: string }) {
  return (
    <div className={cn('dk-tstat', `is-${tone}`)} title={hint}>
      <span className="dk-tstat-ic">{icon}</span>
      <b>
        {text ?? <CountUp value={value} />}
      </b>
      <small>{label}</small>
    </div>
  );
}

/* ─────────────────────────────── cards ─────────────────────────────── */

/** Bar that grows from empty once it is on screen. */
function GrowBar({ ok, bad }: { ok: number; bad: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <div className="dk-bar" role="img" aria-label={`${Math.round(ok)}% đã thuộc, ${Math.round(bad)}% cần ôn`}>
      <i className="is-ok" style={{ width: on ? `${ok}%` : 0 }} />
      <i className="is-bad" style={{ width: on ? `${bad}%` : 0 }} />
    </div>
  );
}

function useCardFacts(d: DeckSummaryDto, srs: boolean) {
  const p = d.progress;
  const k = p ? summaryCounts(p, srs) : { ok: 0, bad: 0 };
  // A certificate without progress (cleared since) still shows the deck as finished.
  const certOnly = Boolean(d.certificate) && !k.ok && !k.bad;
  return {
    p,
    okp: certOnly ? 100 : d.questionCount ? (k.ok / d.questionCount) * 100 : 0,
    badp: d.questionCount ? (k.bad / d.questionCount) * 100 : 0,
    due: dueOf(d, srs),
    bad: k.bad,
    fresh: isFresh(d),
    started: studied(d) || Boolean(d.certificate),
    done: isDone(d, srs),
    certOnly,
  };
}

function ShareBtn({ d }: { d: DeckSummaryDto }) {
  return <ShareButton size="sm" url={buildShareUrl('deck', d.id)} title={d.title} />;
}

/** Star: keeps the deck under "Đang học" before you start. */
function StarBtn({ d }: { d: DeckSummaryDto }) {
  const star = useStarDeck();
  const on = Boolean(d.starred);
  return (
    <button
      type="button"
      className={cn('dk-star', on && 'is-on')}
      aria-pressed={on}
      aria-label={on ? `Bỏ ${d.subject.code} khỏi Đang học` : `Đưa ${d.subject.code} vào Đang học`}
      title={on ? 'Bỏ khỏi Đang học' : 'Đánh dấu Đang học'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        star.mutate({ id: d.id, on: !on });
      }}
    >
      <Star className="ic ic-sm" />
    </button>
  );
}

/** The three ways to study a subject, always side by side on the card. */
const QUICK = [
  { mode: 'practice', label: 'Trắc nghiệm', hint: 'Luyện trắc nghiệm từng câu, có giải thích', Icon: CircleCheckBig },
  { mode: 'flip', label: 'Lật thẻ', hint: 'Flashcard: lật thẻ, tự chấm nhớ hay chưa', Icon: Layers },
  { mode: 'exam', label: 'Thi thử', hint: 'Thi thử tính giờ như đề thật, chấm điểm', Icon: Timer },
] as const;

/**
 * What the deck covers, as an exam ticket: an FE stub for multiple choice and
 * a PE stub for the practical exam, joined by a perforation when both exist.
 * Counted from the deck's own questions.
 */
function ExamTags({ d }: { d: DeckSummaryDto }) {
  const pe = d.peCount ?? 0;
  const fe = Math.max(0, d.questionCount - pe);
  if (!fe && !pe) return null;
  const label = `${fe ? `${fmtInt(fe)} câu trắc nghiệm FE` : 'Chưa có câu FE'}, ${pe ? `${fmtInt(pe)} câu thi thực hành PE` : 'chưa có câu PE'}`;
  // One quiet capsule, two halves; a kind with no questions stays as a faded half so every card lines up.
  return (
    <span className="dk-exams" title={label} aria-label={label}>
      <span className={cn('dk-exam is-fe', !fe && 'is-none')}>
        <i aria-hidden />
        FE<b>{fe ? fmtInt(fe) : '–'}</b>
      </span>
      <span className={cn('dk-exam is-pe', !pe && 'is-none')}>
        <i aria-hidden />
        PE<b>{pe ? fmtInt(pe) : '–'}</b>
      </span>
    </span>
  );
}

/**
 * A card that leans toward the pointer: tilt, a light that follows the
 * cursor, and the sheets behind sliding the other way. Mouse and pen only,
 * and never when the system asks for less motion.
 */
function useTilt<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const set = (x: number, y: number) => {
      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      el.style.setProperty('--px', (x - 0.5).toFixed(3));
      el.style.setProperty('--py', (y - 0.5).toFixed(3));
      el.style.setProperty('--rx', `${((0.5 - y) * 9).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${((x - 0.5) * 11).toFixed(2)}deg`);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
        el.classList.add('is-tilt');
        set(x, y);
      });
    };
    const leave = () => {
      cancelAnimationFrame(raf);
      el.classList.remove('is-tilt');
      for (const k of ['--mx', '--my', '--px', '--py', '--rx', '--ry']) el.style.removeProperty(k);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, []);
  return ref;
}

/** For a locked deck: every way in opens the unlock dialog instead, then goes on to where the learner was heading. */
function useLockGate(d: DeckSummaryDto) {
  const [to, setTo] = useState<string | null>(null);
  const locked = isLocked(d);
  const gate = (path: string) => (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!locked) return;
    e.preventDefault();
    e.stopPropagation();
    setTo(path);
  };
  // Stays mounted after the deck opens, so the dialog can show it and go on.
  const dialog = locked || to ? <UnlockDialog d={to ? (d as Parameters<typeof UnlockDialog>[0]['d']) : null} to={to ?? undefined} onClose={() => setTo(null)} /> : null;
  return { locked, gate, dialog };
}

/** "Mở khoá: chứng chỉ PRF192 hoặc nhập K-Key", in place of the three study modes. */
function LockRow({ d, onOpen, compact }: { d: DeckSummaryDto; onOpen: (e: { preventDefault: () => void; stopPropagation: () => void }) => void; compact?: boolean }) {
  const lock = d.lock!;
  const first = lock.subjects[0];
  const more = lock.subjects.length - 1;
  const label = `Mở khoá ${d.subject.code}: ${[lock.subjects.length ? `chứng chỉ ${lock.subjects.map((s) => s.code).join(', ')}` : '', lock.key ? 'nhập K-Key' : ''].filter(Boolean).join(' hoặc ')}`;
  if (compact)
    return (
      <nav className="dk-drow-quick" aria-label={label}>
        <button type="button" className="dk-drow-lock" onClick={onOpen} title={label}>
          <Lock className="ic ic-sm" />
          <span>Mở khoá</span>
        </button>
      </nav>
    );
  return (
    <nav className="dk-quick dk-lockrow" aria-label={label}>
      {first && (
        <button type="button" className="is-cert" onClick={onOpen} title={lock.subjects.map((s) => `Chứng chỉ ${s.code}: ${s.nameVi}`).join('\n')}>
          <Award className="ic ic-xs" />
          <span>
            <i className="dk-lock-pre">Chứng chỉ </i>
            {first.code}
            {more > 0 && <em>+{more}</em>}
          </span>
        </button>
      )}
      {first && lock.key && <span className="dk-lock-or">hoặc</span>}
      {lock.key && (
        <button type="button" className="is-key" onClick={onOpen} title="Nhập K-Key do admin cấp">
          <KeyRound className="ic ic-xs" />
          <span>
            <i className="dk-lock-pre">Nhập </i>K-Key
          </span>
        </button>
      )}
    </nav>
  );
}

function DeckCard({ d, srs, terms, i }: { d: DeckSummaryDto; srs: boolean; terms: string[]; i: number }) {
  const f = useCardFacts(d, srs);
  const tilt = useTilt<HTMLElement>();
  const color = useSubjectColor(d.subject.code);
  const { locked, gate, dialog } = useLockGate(d);
  return (
    <article ref={tilt} className={cn('dk-deck', locked && 'is-locked')} style={{ ['--uni' as string]: color, '--i': Math.min(i, 12) } as CSSProperties}>
      {dialog}
      <div className="dk-deck-top">
        <span className="dk-code">
          <Hl text={d.subject.code} terms={terms} />
        </span>
        <span className="dk-uni">{d.subject.university.code}</span>
        {d.status === 'DRAFT' && <span className="badge badge-amber">Bản nháp</span>}
        <ExamTags d={d} />
        <ShareBtn d={d} />
        <StarBtn d={d} />
      </div>
      <h3 className="dk-deck-title" title={d.title}>
        <Link to={`/app/flashcards/${d.id}`} className="dk-deck-link" onClick={gate(`/app/flashcards/${d.id}`)}>
          <Hl text={d.title} terms={terms} />
        </Link>
      </h3>
      <p className="dk-deck-subj">
        <Hl text={d.subject.nameVi} terms={terms} />
      </p>
      <div className="dk-deck-facts">
        <span>
          <Layers className="ic ic-xs" />
          <b>{fmtInt(d.questionCount)}</b> câu
        </span>
        {d.chapterCount > 0 && (
          <span>
            <ListTree className="ic ic-xs" />
            <b>{fmtInt(d.chapterCount)}</b> chương
          </span>
        )}
        {d.tipCount > 0 && (
          <span>
            <Lightbulb className="ic ic-xs" />
            <b>{fmtInt(d.tipCount)}</b> mẹo
          </span>
        )}
        {f.p?.bestScore != null && (
          <span className="dk-best" title={`Thi thử ${f.p.exams} lần`}>
            <Trophy className="ic ic-xs" />
            {fmtScore(f.p.bestScore)}/10
          </span>
        )}
      </div>
      {/* One line: last update, then the newest exam term; neither wraps, the update shortens first. */}
      <p className="dk-deck-upd">
        <span className="dk-deck-upd-t" title={fmtDateTime(d.updatedAt)}>
          <Clock className="ic ic-xs" />
          <span>Cập nhật {fmtRelative(d.updatedAt)}</span>
        </span>
        {d.latestTerm && (
          <>
            <i className="dk-deck-sep" aria-hidden />
            <LatestTerm term={d.latestTerm} className="dk-deck-term" />
          </>
        )}
      </p>

      <div className="dk-deck-prog">
        {f.due > 0 && (
          <span className="dk-due">
            <RotateCcw className="ic ic-xs" />
            {fmtInt(f.due)} câu cần ôn
          </span>
        )}
        <GrowBar ok={f.okp} bad={f.badp} />
        <div className="dk-deck-foot">
          <span>{f.certOnly ? 'Đã có chứng chỉ' : f.started ? `${Math.round(f.okp)}% đã thuộc${f.bad ? ` · ${fmtInt(f.bad)} sai` : ''}` : d.starred ? 'Đã đánh dấu, chưa học' : 'Chưa học'}</span>
          <Link to={`/app/flashcards/${d.id}`} className={cn('dk-deck-go', f.done && 'is-done', locked && 'is-locked')} tabIndex={-1} onClick={gate(`/app/flashcards/${d.id}`)}>
            {locked ? (
              <>
                <Lock className="ic ic-xs" />
                Mở khoá
              </>
            ) : f.done ? (
              <>
                <CircleCheckBig className="ic ic-xs" />
                Đã hoàn thành – Ôn lại
              </>
            ) : (
              <>
                {f.started ? 'Học tiếp' : 'Bắt đầu'}
                <ArrowRight className="ic ic-xs dk-go" />
              </>
            )}
          </Link>
        </div>
        {f.p && f.started && <small className="dk-deck-when">Học lần cuối {timeAgo(f.p.updatedAt)}</small>}
      </div>

      {locked ? (
        <LockRow d={d} onOpen={gate(`/app/flashcards/${d.id}`)} />
      ) : (
        <nav className="dk-quick" aria-label={`Chế độ học ${d.subject.code}`}>
          {QUICK.map((m) => (
            <Link key={m.mode} to={`/app/flashcards/${d.id}/${m.mode}`} className={`is-${m.mode}`} title={m.hint}>
              <m.Icon className="ic ic-xs" />
              {m.label}
            </Link>
          ))}
        </nav>
      )}
    </article>
  );
}

function DeckRow({ d, srs, terms, i }: { d: DeckSummaryDto; srs: boolean; terms: string[]; i: number }) {
  const f = useCardFacts(d, srs);
  const color = useSubjectColor(d.subject.code);
  const { locked, gate, dialog } = useLockGate(d);
  return (
    <article className={cn('dk-drow', locked && 'is-locked')} style={{ ['--uni' as string]: color, '--i': Math.min(i, 12) } as CSSProperties}>
      {dialog}
      <span className="dk-code">
        <Hl text={d.subject.code} terms={terms} />
      </span>
      <div className="dk-drow-main">
        <Link to={`/app/flashcards/${d.id}`} className="dk-deck-link" onClick={gate(`/app/flashcards/${d.id}`)}>
          <b className="clamp-1">
            <Hl text={d.title} terms={terms} />
          </b>
        </Link>
        <small className="clamp-1">
          {locked && (
            <span className="dk-drow-why">
              <Lock className="ic ic-xs" />
              {[d.lock!.subjects.length ? `Chứng chỉ ${d.lock!.subjects.map((s) => s.code).join(', ')}` : '', d.lock!.key ? 'K-Key' : ''].filter(Boolean).join(' hoặc ')}
            </span>
          )}
          {fmtInt(d.questionCount)} câu · cập nhật {fmtRelative(d.updatedAt)}
          {d.latestTerm ? ` · Bộ đề mới nhất: ${d.latestTerm}` : ''}
          {f.p && f.started ? ` · học ${timeAgo(f.p.updatedAt)}` : ''}
        </small>
      </div>
      <div className="dk-drow-tags">
        <ShareBtn d={d} />
        <StarBtn d={d} />
        <ExamTags d={d} />
        {f.due > 0 && <span className="dk-due">{fmtInt(f.due)} cần ôn</span>}
      </div>
      <div className="dk-drow-prog">
        <GrowBar ok={f.okp} bad={f.badp} />
        <small>{locked ? 'Đang khoá' : f.done ? 'Hoàn thành' : f.started ? `${Math.round(f.okp)}%` : 'Chưa học'}</small>
      </div>
      {locked ? (
        <LockRow d={d} onOpen={gate(`/app/flashcards/${d.id}`)} compact />
      ) : (
        <nav className="dk-drow-quick" aria-label={`Mở nhanh ${d.subject.code}`}>
          {QUICK.map((m) => (
            <Link key={m.mode} to={`/app/flashcards/${d.id}/${m.mode}`} title={m.label} aria-label={m.label}>
              <m.Icon className="ic ic-sm" />
            </Link>
          ))}
        </nav>
      )}
    </article>
  );
}
