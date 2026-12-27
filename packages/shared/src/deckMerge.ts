import { emptyDeckProgress, type DeckProgress } from './deck.js';
import { memoryCounts, type MemoryRecord } from './srs.js';

/*
 * Studying without a network, then on another device, leaves two versions of the same progress. The server stores the
 * whole state at once, so sending one would erase the other. Given the last version both sides knew (`base`), this
 * keeps what each side changed since.
 */

const sameRecord = (a?: MemoryRecord, b?: MemoryRecord) => a === b || Boolean(a && b && a.c === b.c && a.w === b.w && a.l === b.l && a.t === b.t && a.g === b.g);

/** Both answered the question: every answer counts, and the later one sets the review schedule. */
function bothAnswered(base: MemoryRecord | undefined, mine: MemoryRecord, theirs: MemoryRecord): MemoryRecord {
  const last = (mine.t ?? 0) >= (theirs.t ?? 0) ? mine : theirs;
  const sum = (k: 'c' | 'w') => Math.max(mine[k], theirs[k], mine[k] + theirs[k] - (base?.[k] ?? 0));
  return { ...last, c: sum('c'), w: sum('w') };
}

/** Key by key: whoever changed it wins; a change beats a deletion; `both` settles two changes. */
function mergeKeys<T>(base: Record<string, T>, mine: Record<string, T>, theirs: Record<string, T>, same: (a?: T, b?: T) => boolean, both: (b: T | undefined, m: T, t: T) => T): Record<string, T> {
  const out: Record<string, T> = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const [b, m, t] = [base[k], mine[k], theirs[k]];
    const v = same(m, b) || same(m, t) ? t : same(t, b) || t === undefined ? m : m === undefined ? t : both(b, m, t);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

const pick = <T>(base: T, mine: T, theirs: T, both: () => T): T => (Object.is(mine, theirs) || Object.is(mine, base) ? theirs : Object.is(theirs, base) ? mine : both());
const lastAnswer = (s: DeckProgress) => Object.values(s.st).reduce((n, r) => Math.max(n, r.t ?? 0), 0);

export function mergeDeckProgress(base: DeckProgress | null, mine: DeckProgress, theirs: DeckProgress | null): DeckProgress {
  const b = base ?? emptyDeckProgress();
  const t = theirs ?? emptyDeckProgress();
  const flag = (x: Record<string, 1>, y: Record<string, 1>, z: Record<string, 1>) => mergeKeys<1>(x, y, z, (p, q) => p === q, () => 1);
  const byDay = (list: DeckProgress['exams']) => Object.fromEntries(list.map((e) => [String(e.d), e]));
  const exams = mergeKeys(byDay(b.exams), byDay(mine.exams), byDay(t.exams), (p, q) => p?.d === q?.d, (_b, m) => m);
  const mineLater = lastAnswer(mine) >= lastAnswer(t);
  const tl = flag(b.tl ?? {}, mine.tl ?? {}, t.tl ?? {});
  return {
    st: mergeKeys(b.st, mine.st, t.st, sameRecord, bothAnswered),
    mk: flag(b.mk, mine.mk, t.mk),
    ...(mine.tl || t.tl ? { tl } : {}),
    streak: pick(b.streak, mine.streak, t.streak, () => (mineLater ? mine : t).streak),
    best: pick(b.best, mine.best, t.best, () => Math.max(mine.best, t.best)),
    exams: Object.values(exams)
      .sort((p, q) => q.d - p.d)
      .slice(0, 30),
    pr: mine.pr?.id === b.pr?.id && mine.pr?.ch === b.pr?.ch ? t.pr : (t.pr?.id === b.pr?.id && t.pr?.ch === b.pr?.ch) || mineLater ? mine.pr : t.pr,
  };
}

/** The counts shown on a deck's card, from its full progress (Vietnam time for days). */
export function summarizeDeckProgress(state: DeckProgress, updatedAt: string) {
  const k = memoryCounts(state.st);
  const since = Date.now() - 60 * 86_400_000;
  const day = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
  const days = new Set<string>();
  for (const r of Object.values(state.st)) if (r.t && r.t >= since) days.add(day(r.t));
  for (const e of state.exams) if (e.d >= since) days.add(day(e.d));
  return {
    seen: Object.keys(state.st).length,
    ok: k.ok,
    bad: k.bad,
    srsOk: k.srsOk,
    srsBad: k.srsBad,
    marked: Object.keys(state.mk).length,
    dueToday: k.dueToday,
    days: [...days].sort(),
    bestScore: state.exams.length ? Math.max(...state.exams.map((e) => e.score)) : null,
    exams: state.exams.length,
    updatedAt,
  };
}
