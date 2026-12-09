/**
 * An FE file and a PE file are numbered on their own, so both often start at "Câu 1" and "Mẹo 1".
 * In one deck those numbers must not repeat: these helpers find the clash and renumber the PE file
 * past the FE numbers, keeping its own references ("Mẹo: 2", "Dễ nhầm: 5") pointing at the same items.
 */
const Q_HEAD = /^(##\s+c[âa]u\s*)(\d+)((?:\.\d+)?)/i;
const T_HEAD = /^(##\s+m[ẹeé]o\s*)(\d+)/i;
const T_REF = /^(\s*m[ẹeé]o\s*:\s*)(.+)$/i;
const Q_REF = /^(\s*d[ễe]\s*nh[ầa]m\s*:\s*)(.+)$/i;
const FENCE = /^\s*(```|~~~)/;

function scan(text: string) {
  const qs = new Set<number>();
  const ts = new Set<number>();
  let fenced = false;
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) fenced = !fenced;
    if (fenced) continue;
    const q = Q_HEAD.exec(line.trim());
    if (q) qs.add(Number(q[2]));
    const t = T_HEAD.exec(line.trim());
    if (t) ts.add(Number(t[2]));
  }
  return { qs, ts };
}

/** Question and tip numbers the PE file shares with the FE file. */
export function peClashes(fe: string, pe: string) {
  const a = scan(fe);
  const b = scan(pe);
  return { questions: [...b.qs].filter((n) => a.qs.has(n)), tips: [...b.ts].filter((n) => a.ts.has(n)) };
}

/** Where renumbered PE questions start: the next round hundred past the FE's last question. */
export function peStart(fe: string) {
  const max = Math.max(0, ...scan(fe).qs);
  return Math.ceil(max / 100) * 100 + 1;
}

/** The PE file with questions from `peStart` and tips after the FE's last tip, references kept. */
export function renumberPe(fe: string, pe: string) {
  const a = scan(fe);
  const b = scan(pe);
  const qMap = new Map<number, number>();
  let q = peStart(fe);
  for (const n of [...b.qs]) qMap.set(n, q++);
  const tMap = new Map<number, number>();
  let t = Math.max(0, ...a.ts) + 1;
  for (const n of [...b.ts]) tMap.set(n, t++);
  // Only move tips when they clash: otherwise keep the PE file's own numbers.
  const moveTips = [...b.ts].some((n) => a.ts.has(n));
  const tip = (n: number) => (moveTips ? (tMap.get(n) ?? n) : n);
  const ques = (n: number) => qMap.get(n) ?? n;
  const list = (s: string, f: (n: number) => number) => s.replace(/\d+(?:\.\d+)?/g, (m) => {
    const [base, sub] = m.split('.');
    return `${f(Number(base))}${sub ? `.${sub}` : ''}`;
  });
  let fenced = false;
  return pe
    .split('\n')
    .map((line) => {
      if (FENCE.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      const trimmed = line.trim();
      const lead = line.slice(0, line.length - line.trimStart().length);
      let m = Q_HEAD.exec(trimmed);
      if (m) return lead + m[1] + ques(Number(m[2])) + m[3] + trimmed.slice(m[0].length);
      m = T_HEAD.exec(trimmed);
      if (m) return lead + m[1] + tip(Number(m[2])) + trimmed.slice(m[0].length);
      m = T_REF.exec(line);
      if (m) return m[1] + list(m[2], tip);
      m = Q_REF.exec(line);
      if (m) return m[1] + list(m[2], ques);
      return line;
    })
    .join('\n');
}
