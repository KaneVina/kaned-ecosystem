import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, ChevronRight, Clock, GraduationCap, Layers, Search, TrendingUp, X, Zap } from 'lucide-react';
import { foldSearch, matchScore, mergeHistory, rankMatches } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Feedback';
import { FileIcon } from '@/components/ui/FileBadge';
import { useDocuments } from '@/features/library/queries';
import { useSubjects } from '@/features/catalog/queries';
import { useDecks } from '@/features/decks/api';
import { useLecturers } from '@/features/lecturers/api';
import { subjectTone } from '@/components/paper/profiles';
import { useAuth } from '@/providers/AuthProvider';
import { useSearchHistory } from '@/lib/searchHistory';
import { POPULAR_SEARCHES, QUICK_ACTIONS, searchRegistry, type RegistryEntry } from '@/lib/searchRegistry';
import { cn } from '@/lib/cn';

const MAX = 4;

/** Marks each typed word inside the text, accents ignored. */
function Hl({ text, q }: { text: string; q: string }) {
  const words = foldSearch(q).split(' ').filter((w) => w.length > 0);
  if (!words.length) return <>{text}</>;
  // Fold character by character so indexes line up with the original text.
  const folded = [...text].map((ch) => foldSearch(ch) || ' ').join('');
  const marks = new Array(text.length).fill(false);
  for (const w of words) {
    let i = folded.indexOf(w);
    while (i >= 0) {
      if (i === 0 || folded[i - 1] === ' ') for (let k = i; k < i + w.length; k++) marks[k] = true;
      i = folded.indexOf(w, i + 1);
    }
  }
  const out: ReactNode[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || marks[i] !== marks[start]) {
      const part = text.slice(start, i);
      out.push(marks[start] ? <mark key={start}>{part}</mark> : part);
      start = i;
    }
  }
  return <>{out}</>;
}

type GroupId = 'pages' | 'subjects' | 'decks' | 'docs' | 'people';
const GROUPS: { id: GroupId; label: string; all: (q: string) => string }[] = [
  { id: 'pages', label: 'Trang & tính năng', all: () => '' },
  { id: 'subjects', label: 'Môn học', all: (q) => `/app/subjects?q=${encodeURIComponent(q)}` },
  { id: 'decks', label: 'Bộ đề', all: (q) => `/app/flashcards?q=${encodeURIComponent(q)}` },
  { id: 'docs', label: 'Tài liệu', all: (q) => `/app/library?q=${encodeURIComponent(q)}` },
  { id: 'people', label: 'Giảng viên', all: (q) => `/app/school-info?tab=lecturers&q=${encodeURIComponent(q)}` },
];

interface Row {
  key: string;
  group: GroupId | 'recent' | 'quick' | 'popular' | 'all';
  to: string;
  title: string;
  sub?: string;
  icon: ReactNode;
  /** The search history entry merged into this row. */
  history?: string;
  /** Text added to the search history when opened. */
  remember?: string;
}

const tile = (tone: string, icon: ReactNode) => <span className={`pal-tile tone-${tone}`}>{icon}</span>;

/**
 * The site-wide search (the header, "/", Ctrl/Cmd+K): pages, tools, tabs and actions from one registry, plus
 * subjects, decks, documents and lecturers from the API. Pages match as you type; data waits a beat and each group
 * loads on its own. Rows from an older query that no longer match are dropped, never shown.
 */
export function SearchBox({ open, onClose, initialQuery = '' }: { open: boolean; onClose: () => void; /** Text to start with (the phone tools sheet hands over what was typed there). */ initialQuery?: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const history = useSearchHistory();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [filter, setFilter] = useState<GroupId | 'all'>('all');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const text = q.trim();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 200);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    if (open) {
      setQ(initialQuery);
      setDebounced(initialQuery.trim());
      setFilter('all');
      setActive(0);
      setTimeout(() => input.current?.focus(), 60);
    }
  }, [open]);

  const on = open && debounced.length > 0;
  const want = (g: GroupId) => on && (filter === 'all' || filter === g);
  const docsQ = useDocuments({ q: debounced, pageSize: MAX }, { enabled: want('docs') });
  const subjQ = useSubjects({ q: debounced, pageSize: 8 }, { enabled: want('subjects') });
  const decksQ = useDecks({ q: debounced }, want('decks'));
  const peopleQ = useLecturers({ q: debounced, pageSize: MAX }, want('people'));

  const registry = useMemo(() => searchRegistry(user?.role), [user?.role]);
  const fresh = debounced === text;

  const rows = useMemo<Row[]>(() => {
    const go = (e: RegistryEntry): Row => ({ key: e.id, group: 'pages', to: e.to, title: e.label, sub: e.crumb, icon: tile(e.tone, <e.icon className="ic ic-sm" />) });
    if (!text) {
      const recent = history.items.slice(0, 5).map<Row>((h) => ({ key: `r:${h}`, group: 'recent', to: `/app/library?q=${encodeURIComponent(h)}`, title: h, icon: tile('gray', <Clock className="ic ic-sm" />), history: h }));
      const quick = QUICK_ACTIONS.map((id) => registry.find((e) => e.id === id))
        .filter((e): e is RegistryEntry => Boolean(e))
        .map<Row>((e) => ({ ...go(e), key: `q:${e.id}`, group: 'quick' }));
      const popular = POPULAR_SEARCHES.map<Row>((p) => ({ key: `p:${p}`, group: 'popular', to: `/app/library?q=${encodeURIComponent(p)}`, title: p, icon: tile('gray', <TrendingUp className="ic ic-sm" />), remember: p }));
      return [...recent, ...quick, ...popular];
    }
    // Rows from data are kept while the next answer loads, but only those that still match what is typed.
    const still = (label: string, kw: string[] = []) => matchScore(text, { label, keywords: kw }) > 0;
    const groups: Record<GroupId, Row[]> = { pages: [], subjects: [], decks: [], docs: [], people: [] };
    if (filter === 'all' || filter === 'pages') groups.pages = rankMatches(text, registry).slice(0, MAX).map(go);
    if (want('subjects'))
      groups.subjects = (subjQ.data?.items ?? [])
        .filter((s) => still(s.nameVi, [s.code, s.name]))
        .sort((a, b) => matchScore(text, { label: b.code, keywords: [b.nameVi] }) - matchScore(text, { label: a.code, keywords: [a.nameVi] }))
        .slice(0, MAX)
        .map((s) => {
          const tone = subjectTone(s.code);
          return {
            key: `s:${s.id}`,
            group: 'subjects',
            to: `/app/subjects/${s.code}`,
            title: `${s.code} · ${s.nameVi}`,
            sub: `${s.credits} tín chỉ${s.university?.code ? ` · ${s.university.code}` : ''}`,
            icon: (
              <span className="pal-tile" style={{ background: tone.t, color: tone.c }}>
                <BookOpen className="ic ic-sm" />
              </span>
            ),
            remember: s.code,
          };
        });
    if (want('decks'))
      groups.decks = (decksQ.data ?? [])
        .filter((d) => still(d.title, [d.subject.code, d.subject.nameVi]))
        .slice(0, MAX)
        .map((d) => ({ key: `d:${d.id}`, group: 'decks', to: `/app/flashcards/${d.id}`, title: d.title, sub: `${d.subject.code} · ${d.questionCount} câu`, icon: tile('amber', <Layers className="ic ic-sm" />), remember: d.title }));
    if (want('docs'))
      groups.docs = (docsQ.data?.items ?? [])
        .filter((d) => still(d.title, [d.subject.code]))
        .slice(0, MAX)
        .map((d) => ({ key: `doc:${d.id}`, group: 'docs', to: `/app/library/${d.id}`, title: d.title, sub: `${d.subject.code} · ${d.university.code}`, icon: <span className="pal-tile tone-blue"><FileIcon format={d.format} size="xs" /></span>, remember: d.title }));
    if (want('people'))
      groups.people = (peopleQ.data?.items ?? [])
        .filter((p) => still(p.fullName, [p.code, p.department ?? '']))
        .slice(0, MAX)
        .map((p) => ({ key: `l:${p.id}`, group: 'people', to: `/app/school-info/lecturers/${p.id}`, title: p.fullName, sub: [p.code, p.department, p.university.code].filter(Boolean).join(' · '), icon: tile('teal', <GraduationCap className="ic ic-sm" />), remember: p.fullName }));

    // Search history: an entry that names a result becomes that row's mark and moves it first in its group.
    const out: Row[] = [];
    const used = new Set<string>();
    for (const g of GROUPS) {
      const m = mergeHistory(history.items.filter((h) => !used.has(h)), text, groups[g.id], (r) => [r.title, r.remember ?? '', r.title.split(' · ')[0] ?? ''], 0);
      m.marked.forEach((h) => used.add(h));
      out.push(...m.ordered.map((r) => ({ ...r, history: m.marked.get(r) })));
    }
    const leftover = mergeHistory(history.items.filter((h) => !used.has(h)), text, [], () => [], 2).leftover;
    out.push(...leftover.map<Row>((h) => ({ key: `r:${h}`, group: 'recent', to: `/app/library?q=${encodeURIComponent(h)}`, title: h, icon: tile('gray', <Clock className="ic ic-sm" />), history: h })));
    out.push({ key: 'all', group: 'all', to: `/app/library?q=${encodeURIComponent(text)}`, title: `Tìm “${text}” trong thư viện`, icon: tile('gray', <Search className="ic ic-sm" />), remember: text });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, filter, registry, history.items, subjQ.data, decksQ.data, docsQ.data, peopleQ.data]);

  // The first real result is highlighted; it moves back to the top when the rows change.
  const firstKey = rows[0]?.key;
  useEffect(() => setActive(0), [firstKey, rows.length]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const open_ = (r: Row | undefined) => {
    if (!r) return;
    if (r.remember) history.add(r.remember);
    onClose();
    navigate(r.to);
  };
  const chips: (GroupId | 'all')[] = ['all', ...GROUPS.map((g) => g.id)];
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(rows.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Tab' && text) {
      e.preventDefault();
      const i = chips.indexOf(filter);
      setFilter(chips[(i + (e.shiftKey ? -1 : 1) + chips.length) % chips.length]!);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const r = rows[active];
      // Before data answers, a highlighted page still wins; otherwise search the typed text.
      if (!fresh && text && r?.group !== 'pages') open_({ key: 'typed', group: 'all', to: `/app/library?q=${encodeURIComponent(text)}`, title: text, icon: null, remember: text });
      else open_(r);
    }
  };

  const loading = (g: GroupId) =>
    want(g) && ((g === 'docs' && docsQ.isFetching) || (g === 'subjects' && subjQ.isFetching) || (g === 'decks' && decksQ.isFetching) || (g === 'people' && peopleQ.isFetching));
  const label = (g: Row['group']) =>
    g === 'recent' ? (text ? 'Đã tìm trước đây' : 'Tìm kiếm gần đây') : g === 'quick' ? 'Thao tác nhanh' : g === 'popular' ? 'Mọi người hay tìm' : g === 'all' ? '' : GROUPS.find((x) => x.id === g)!.label;

  let prev: Row['group'] | null = null;
  return (
    <div className="modal-body">
      <div className="pal-input">
        <Search className="ic ic-lg" />
        <input
          ref={input}
          type="search"
          placeholder="Tìm trang, công cụ, môn học, bộ đề, tài liệu, giảng viên…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="pal-suggest"
          aria-activedescendant={rows[active] ? `pal-o-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
        />
        <kbd className="pal-esc">Esc</kbd>
        {/* Touch screens have no Esc: a plain "Huỷ" beside the field, as in phone search bars. */}
        <button type="button" className="pal-cancel" onClick={onClose}>
          Huỷ
        </button>
      </div>
      {text && (
        <div className="pal-chips" role="tablist" aria-label="Lọc kết quả">
          {chips.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={filter === c} className={cn('chip', filter === c && 'is-on')} onClick={() => setFilter(c)} tabIndex={-1}>
              {c === 'all' ? 'Tất cả' : GROUPS.find((g) => g.id === c)!.label}
            </button>
          ))}
        </div>
      )}
      <div className="suggest suggest-static pal-list" id="pal-suggest" role="listbox" aria-label="Kết quả" ref={list}>
        {rows.map((r, i) => {
          const head = r.group !== prev && label(r.group);
          prev = r.group;
          const g = GROUPS.find((x) => x.id === r.group);
          const lastOfGroup = rows[i + 1]?.group !== r.group;
          return (
            <div key={r.key} className="pal-row-wrap">
              {head && <div className="sg-label pal-sticky">{head}</div>}
              <div id={`pal-o-${i}`} role="option" aria-selected={i === active} className={cn('sg-item pal-item', i === active && 'active')} onMouseEnter={() => setActive(i)} onClick={() => open_(r)}>
                {r.icon}
                <span className="sg-text">
                  <b>{text ? <Hl text={r.title} q={text} /> : r.title}</b>
                  {r.sub && <small>{r.sub}</small>}
                </span>
                {r.history && r.group !== 'recent' && <Clock className="ic ic-xs pal-hist" aria-label="Đã tìm trước đây" />}
                {r.history ? (
                  <button
                    type="button"
                    className="sg-remove"
                    aria-label={`Xoá “${r.history}” khỏi lịch sử`}
                    onClick={(e) => {
                      e.stopPropagation();
                      history.remove(r.history!);
                    }}
                  >
                    <X className="ic ic-xs" />
                  </button>
                ) : (
                  i === active && <ChevronRight className="ic ic-sm sg-go" aria-hidden />
                )}
              </div>
              {text && lastOfGroup && g && g.id !== 'pages' && filter === 'all' && (
                <button type="button" className="pal-all" onClick={() => open_({ key: `all:${g.id}`, group: 'all', to: g.all(text), title: '', icon: null, remember: text })}>
                  Xem tất cả {g.label.toLowerCase()}
                </button>
              )}
            </div>
          );
        })}
        {text &&
          (['subjects', 'decks', 'docs', 'people'] as GroupId[])
            .filter((g) => loading(g) && !rows.some((r) => r.group === g))
            .map((g) => (
              <div key={g} className="pal-skel" aria-hidden>
                <div className="sg-label">{GROUPS.find((x) => x.id === g)!.label}</div>
                <Skeleton style={{ height: 36, margin: '4px 10px' }} />
              </div>
            ))}
        {text && fresh && rows.length <= 1 && !(['subjects', 'decks', 'docs', 'people'] as GroupId[]).some(loading) && (
          <div className="sg-empty">Chưa có kết quả cho “{text}”. Nhấn Enter để tìm trong toàn bộ thư viện.</div>
        )}
      </div>
      <div className="pal-foot">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> chọn
        </span>
        <span>
          <kbd>Enter</kbd> mở
        </span>
        {text && (
          <span>
            <kbd>Tab</kbd> đổi nhóm
          </span>
        )}
        <span className="pal-foot-hint">
          <Zap className="ic ic-xs" /> Gõ không dấu cũng được: “tkb”, “gpa”
        </span>
      </div>
    </div>
  );
}

/** The search as a dialog of its own (phones). */
export function SearchPalette(props: { open: boolean; onClose: () => void; initialQuery?: string }) {
  return (
    <Modal open={props.open} onClose={props.onClose} title="Tìm trong Kaned" bare className="modal-palette palette pal2">
      <SearchBox {...props} />
    </Modal>
  );
}
