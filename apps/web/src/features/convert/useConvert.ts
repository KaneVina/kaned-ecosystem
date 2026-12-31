import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TRANSCRIPT_LIMITS } from '@kaned/shared';
import { keepAwake } from '@/lib/awake';
import { filesInfo, logTool } from '@/lib/track';
import { headerJob } from '@/components/layout/pill/line';
import { useAuth } from '@/providers/AuthProvider';
import { saveBlob } from '../tools/DropZone';
import { adviceFor, DEFAULTS, familyOf, FAMILY_ORDER, fmtSize, PRESET, TARGETS, extOf, targetsFor, uniqueNames, type Can, type Family, type Options, type Target, type TargetId } from './formats';
import { discard, keep } from './shelf';
import { clearDesk, keptDesk, newDesk, useCell } from './desk';
import type { Frame } from './engine/image';
import type { Out } from './engine/types';

export interface Result extends Out {
  id: string;
  to: TargetId;
  /** Size of what it was made from. */
  was: number;
  madeAt: number;
}
export interface Item {
  id: string;
  file: File;
  family: Family;
  /** A small picture of the file, for photos. */
  url?: string;
  state: 'idle' | 'busy' | 'done' | 'bad';
  progress: number;
  error?: { text: string; goes?: { to: string; label: string; files?: () => Promise<File[]> } };
  results: Result[];
}

const LIMIT = { files: 60, video: TRANSCRIPT_LIMITS.fileBytes, other: 200 * 1024 ** 2 };
let seq = 0;
const nextId = () => `c${++seq}`;

type Act =
  | { t: 'add'; items: Item[] }
  | { t: 'drop'; ids: string[] }
  | { t: 'set'; id: string; patch: Partial<Item> }
  | { t: 'results'; id: string; list: Result[] }
  | { t: 'forget'; id: string; result: string }
  | { t: 'move'; from: number; to: number };
/** Results that stand for the same choice; the words of a video can be kept as several kinds of file. */
const kindOf = (r: Pick<Result, 'to' | 'name'>) => (r.to === 'speech' ? `speech:${extOf(r.name)}` : r.to);
function reducer(s: Item[], a: Act): Item[] {
  switch (a.t) {
    case 'add':
      return [...s, ...a.items];
    case 'drop':
      return s.filter((i) => !a.ids.includes(i.id));
    case 'set':
      return s.map((i) => (i.id === a.id ? { ...i, ...a.patch } : i));
    case 'results':
      // Converting to the same thing again replaces the earlier result.
      return s.map((i) => (i.id === a.id ? { ...i, state: 'done', progress: 1, error: undefined, results: [...i.results.filter((r) => !a.list.some((n) => kindOf(n) === kindOf(r))), ...a.list] } : i));
    case 'forget':
      return s.map((i) => (i.id === a.id ? { ...i, results: i.results.filter((r) => r.id !== a.result) } : i));
    case 'move': {
      const n = s.slice();
      const [x] = n.splice(a.from, 1);
      if (x) n.splice(a.to, 0, x);
      return n;
    }
  }
}

export interface Job {
  family: Family;
  target: Target;
  /** 0 to 1 over all files. */
  progress: number;
  done: number;
  total: number;
  /** What it is doing, for long work, and the newest words heard. */
  say?: string;
  words?: string;
  /** Asked to end early and keep what there is. */
  ending?: boolean;
}

const SAVE_KEY = 'kaned.convert.autosave';
const readSave = () => {
  try {
    return localStorage.getItem(SAVE_KEY) === '1';
  } catch {
    return false;
  }
};

const warn = (e: BeforeUnloadEvent) => e.preventDefault();

/**
 * The files, what is chosen for each kind, and the work itself. `from`: which tool's log it goes to; `skip`: what not
 * to offer. The tool of its own keeps going while another page is shown; inside the PDF tool it ends with the dialog.
 */
export function useConvert(from: 'convert' | 'pdf' = 'convert', skip?: TargetId[]) {
  const { user } = useAuth();
  const owner = user?.id ?? '';
  const [own] = useState(newDesk);
  const desk = from === 'convert' ? keptDesk(owner) : own;
  const items = useCell(desk.items);
  const tab = useCell(desk.tab);
  const face = useCell(desk.face);
  const picks = useCell(desk.picks);
  const opts = useCell(desk.opts);
  const job = useCell(desk.job);
  const notes = useCell(desk.notes);
  const fresh = useCell(desk.fresh);
  const { setTab, setFace, setPicks, setOpts, setJob, setNotes, setFresh, send } = useMemo(
    () => ({ setTab: desk.tab.set, setFace: desk.face.set, setPicks: desk.picks.set, setOpts: desk.opts.set, setJob: desk.job.set, setNotes: desk.notes.set, setFresh: desk.fresh.set, send: (a: Act) => desk.items.set((s) => reducer(s, a)) }),
    [desk],
  );
  const [can, setCan] = useState<Can | null>(null);
  const [autoSave, setAutoSaveState] = useState(readSave);

  useEffect(() => {
    let dead = false;
    void import('./engine/run').then((r) => r.whatCan()).then((c) => !dead && setCan(c), () => undefined);
    return () => void (dead = true);
  }, []);
  useEffect(() => () => clearDesk(own), [own]);

  const families = useMemo(() => FAMILY_ORDER.filter((f) => items.some((i) => i.family === f)), [items]);
  const family = tab && families.includes(tab) ? tab : (families[0] ?? null);
  const group = useMemo(() => items.filter((i) => i.family === family), [items, family]);
  const NONE: Can = { webp: true, h264: true, vp9: true, aac: true, opus: true, media: true };
  const targets = family ? targetsFor(family, group.map((i) => i.file.name), can ?? NONE).filter((t) => !skip?.includes(t.id)) : [];
  const faces = ([0, 1] as const).filter((f) => targets.some((t) => t.face === f));
  const side = faces.includes(face) ? face : (faces[0] ?? 0);
  // With one thing to do there is nothing to choose.
  const target = targets.find((t) => t.id === (family ? picks[family] : undefined)) ?? (targets.length === 1 ? targets[0] : null);
  const key = `${family}:${target?.id}`;
  const options: Options = { ...DEFAULTS, ...PRESET[key], ...opts[key] };

  const setOption = useCallback(<K extends keyof Options>(k: K, v: Options[K]) => {
    setOpts((o) => ({ ...o, [key]: { ...o[key], [k]: v } }));
    setFresh(null);
  }, [key]);

  const pick = useCallback((f: Family, t: Target | null) => {
    setPicks((p) => ({ ...p, [f]: t?.id }));
    if (t) setFace(t.face);
    setFresh(null);
  }, []);

  /** Shows one kind of file, on the side of the ring where its choice is. */
  const open = (f: Family) => {
    setTab(f);
    setFace(TARGETS[f].find((t) => t.id === desk.picks.value[f])?.face ?? 0);
    setFresh(null);
  };

  /** Takes files in; what cannot be used is explained. Returns the new items. */
  const add = useCallback((files: File[]): Item[] => {
    const bad: string[] = [];
    const room = LIMIT.files - desk.items.value.length;
    if (files.length > room) bad.push(`Tối đa ${LIMIT.files} tệp mỗi lần, ${files.length - Math.max(0, room)} tệp chưa được thêm.`);
    const made = files.slice(0, Math.max(0, room)).flatMap((file): Item[] => {
      const fam = familyOf(file);
      const max = fam === 'video' || fam === 'audio' ? LIMIT.video : LIMIT.other;
      if (!file.size) return bad.push(`“${file.name}” trống, hoặc là một thư mục. Hãy chọn các tệp bên trong.`), [];
      if (file.size > max) return bad.push(`“${file.name}” nặng ${fmtSize(file.size)}, quá ${fmtSize(max)}.`), [];
      const advice = adviceFor(file.name);
      if (advice) bad.push(`“${file.name}”: ${advice}`);
      const seen = fam === 'image' && !/\.(hei[cf]|tiff?)$/i.test(file.name);
      return [{ id: nextId(), file, family: fam, url: seen ? URL.createObjectURL(file) : undefined, state: 'idle', progress: 0, results: [] }];
    });
    setNotes(bad);
    if (made.length) {
      send({ t: 'add', items: made });
      open(made[0]!.family);
    }
    return made;
    // `open` only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remove = useCallback((ids: string[]) => {
    for (const i of desk.items.value) if (ids.includes(i.id) && i.url) URL.revokeObjectURL(i.url);
    send({ t: 'drop', ids });
    setFresh(null);
    setNotes([]);
  }, []);

  const save = useCallback(async (outs: Out[]) => {
    if (!outs.length) return;
    if (outs.length === 1) return saveBlob(outs[0]!.blob, outs[0]!.name);
    const { pack } = await import('./engine/run');
    saveBlob(await pack(outs), `kaned-${outs.length}-tep.zip`);
  }, []);

  /** Does the work, one file after another. `frames`: the part to keep of each picture (crop). */
  const run = useCallback(
    async (fam: Family, t: Target, work: Item[], o: Options, frames?: Record<string, Frame>) => {
      if (desk.abort || !work.length) return [];
      const ac = new AbortController();
      desk.abort = ac;
      setFresh(null);
      setNotes([]);
      desk.early = { can: false, asked: false };
      const rest = keepAwake();
      addEventListener('beforeunload', warn);
      const total = work.length;
      setJob({ family: fam, target: t, progress: 0, done: 0, total });
      const made: Out[] = [];
      let bad = 0;
      let drawn = 0;
      const show = (done: number, p: number) => {
        // At most one update every other frame: big files report far more often.
        const now = performance.now();
        if (now - drawn < 40 && p < 1) return;
        drawn = now;
        // On any page: how far a long conversion has come.
        const pct = Math.round(((done + p) / total) * 100);
        headerJob({ text: t.id === 'speech' ? 'Đang nghe' : 'Đang đổi tệp', strong: `${pct}%`, ring: pct / 100 });
        setJob((j) => ({ ...(j?.done === done ? j : {}), family: fam, target: t, progress: (done + p) / total, done, total }));
      };
      const tell = (text: string, words?: string) => {
        if (words) desk.early.can = true;
        setJob((j) => j && !j.ending ? { ...j, say: text, words: words ?? j.words } : j);
      };
      // What was listened to is nobody else's business: the log gets no name for it, and no words.
      const log = (ok: boolean) => logTool(from, `${fam} → ${t.id}`, { ...(t.id === 'speech' ? {} : filesInfo(work.map((i) => i.file))), made: made.length, ok });
      try {
        const engine = await import('./engine/run');
        const asResults = (outs: Out[], was: number): Result[] => {
          const names = uniqueNames(outs.map((x) => x.name));
          return outs.map((x, i) => ({ ...x, name: names[i]!, id: crypto.randomUUID(), to: t.id, was, madeAt: Date.now() }));
        };
        let warned = false;
        /** Shows results under their file and, in the tool itself, keeps them on this machine for 3 days. */
        const put = (i: Item, list: Result[], source: string) => {
          const same = desk.items.value.find((x) => x.id === i.id)?.results.filter((r) => list.some((n) => kindOf(n) === kindOf(r))) ?? [];
          send({ t: 'results', id: i.id, list });
          if (from !== 'convert') return;
          void discard(same.map((r) => r.id)).catch(() => undefined);
          void keep(owner, list.map((r) => ({ id: r.id, name: r.name, from: source, blob: r.blob, madeAt: r.madeAt }))).then((ok) => {
            if (ok || warned) return;
            warned = true;
            setNotes((n) => [...n, 'Trình duyệt không còn chỗ, hoặc không cho phép, giữ kết quả trong 3 ngày. Hãy tải về trước khi đóng trang.']);
          });
        };
        if (t.together) {
          for (const i of work) send({ t: 'set', id: i.id, patch: { state: 'busy', progress: 0, error: undefined } });
          try {
            const outs = await engine.together(work.map((i) => i.file), fam, t.id, o, { signal: ac.signal, progress: (p) => show(0, p * total) });
            made.push(...outs);
            put(work[0]!, asResults(outs, work.reduce((a, i) => a + i.file.size, 0)), work.length > 1 ? `${work.length} tệp` : work[0]!.file.name);
            for (const i of work.slice(1)) send({ t: 'set', id: i.id, patch: { state: 'done', progress: 1 } });
          } catch (e) {
            if (ac.signal.aborted) throw e;
            bad = work.length;
            for (const i of work) send({ t: 'set', id: i.id, patch: { state: 'idle', progress: 0 } });
            setNotes([say(e, engine.ConvertError).text]);
          }
        } else {
          for (const [n, i] of work.entries()) {
            if (ac.signal.aborted || desk.early.asked) break;
            desk.early.can = false;
            send({ t: 'set', id: i.id, patch: { state: 'busy', progress: 0.02, error: undefined } });
            let seen = 0;
            const progress = (p: number) => {
              if (p - seen > 0.03 || p >= 1) send({ t: 'set', id: i.id, patch: { progress: (seen = p) } });
              show(n, p);
            };
            try {
              const outs = frames ? await (await import('./engine/image')).crop(i.file, frames[i.id] ?? { x: 0, y: 0, w: 1, h: 1 }) : await engine.convert(i.file, fam, t.id, o, { signal: ac.signal, progress, say: tell, enough: () => desk.early.asked });
              made.push(...outs);
              put(i, asResults(outs, i.file.size), i.file.name);
            } catch (e) {
              if (ac.signal.aborted) throw e;
              bad++;
              send({ t: 'set', id: i.id, patch: { state: 'bad', progress: 0, error: say(e, engine.ConvertError) } });
            }
            show(n + 1, 0);
          }
        }
        if (ac.signal.aborted) throw new DOMException('Đã dừng', 'AbortError');
        const names = uniqueNames(made.map((x) => x.name));
        const outs = made.map((x, i) => ({ ...x, name: names[i]! }));
        if (outs.length) setFresh({ family: fam, to: t.id, list: outs, bad });
        if (desk.early.asked && outs.length) setNotes(['Đã dừng giữa chừng. Tệp lời thoại chỉ có phần đã nghe được.']);
        log(!bad);
        if (outs.length && readSave()) await save(outs);
        return outs;
      } catch (e) {
        for (const i of desk.items.value) if (i.state === 'busy') send({ t: 'set', id: i.id, patch: { state: i.results.length ? 'done' : 'idle', progress: 0 } });
        if (!ac.signal.aborted) setNotes([say(e).text]);
        return [];
      } finally {
        rest();
        headerJob(null);
        removeEventListener('beforeunload', warn);
        desk.abort = null;
        setJob(null);
      }
    },
    [from, save, desk, owner],
  );

  return {
    items,
    group,
    families,
    family,
    setTab: open,
    targets,
    faces,
    side,
    setFace,
    target,
    pick,
    options,
    setOption,
    optionsFor: (f: Family, t: TargetId): Options => ({ ...DEFAULTS, ...PRESET[`${f}:${t}`], ...opts[`${f}:${t}`] }),
    can: can ?? NONE,
    add,
    remove,
    move: (a: number, b: number) => send({ t: 'move', from: a, to: b }),
    /** Deletes a result for good, here and where it is kept. */
    forget: (id: string, result: string) => {
      send({ t: 'forget', id, result });
      setFresh(null);
      void discard([result]).catch(() => undefined);
    },
    run,
    /** Ends the work. Words already heard are kept, unless it is asked twice. */
    stop: () => {
      const e = desk.early;
      if (!e.can || e.asked) return desk.abort?.abort();
      e.asked = true;
      setJob((j) => j && { ...j, ending: true, say: 'Đang dừng, giữ lại phần đã nghe…' });
    },
    job,
    notes,
    setNotes,
    fresh,
    save,
    autoSave,
    setAutoSave: (on: boolean) => {
      setAutoSaveState(on);
      try {
        localStorage.setItem(SAVE_KEY, on ? '1' : '0');
      } catch {
        /* not kept for next time */
      }
    },
  };
}
export type Converter = ReturnType<typeof useConvert>;

/** Our own messages are shown as they are; anything else gets words a person can use. */
function say(e: unknown, Known?: typeof import('./engine/types').ConvertError): NonNullable<Item['error']> {
  if (Known && e instanceof Known) return { text: e.message, goes: e.goes };
  if (e instanceof Error && /dynamically imported module|Failed to fetch|Importing a module|NetworkError/i.test(e.message)) return { text: 'Không tải được phần xử lý định dạng này. Kiểm tra mạng rồi thử lại.' };
  if (e instanceof RangeError || (e instanceof Error && /memory|allocation/i.test(e.message))) return { text: 'Tệp quá lớn so với bộ nhớ của máy này.' };
  console.error(e);
  return { text: 'Không đổi được tệp này. Tệp có thể bị hỏng hoặc có phần chưa được hỗ trợ.' };
}
