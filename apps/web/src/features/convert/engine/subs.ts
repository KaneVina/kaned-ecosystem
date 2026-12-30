import { ConvertError, inert } from './types';

export interface Cue {
  start: number;
  end: number;
  text: string;
}
const TIME = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/;
const ms = (s: string) => {
  const m = TIME.exec(s)!;
  return ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]!.padEnd(3, '0'));
};

/** SRT and WebVTT look alike: a line with "-->" starts a cue, an empty line ends it. */
export function parseSubs(text: string): Cue[] {
  const out: Cue[] = [];
  for (const block of text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [a, b] = lines[at]!.split('-->');
    if (!TIME.test(a!) || !TIME.test(b!)) continue;
    const t = lines.slice(at + 1).join('\n').trim();
    if (t) out.push({ start: ms(a!), end: ms(b!), text: t });
  }
  if (!out.length) throw new ConvertError('Không tìm thấy dòng phụ đề nào trong tệp này.');
  return out;
}
const stamp = (t: number, dot: string) => `${[Math.floor(t / 3600000), Math.floor(t / 60000) % 60, Math.floor(t / 1000) % 60].map((n) => String(n).padStart(2, '0')).join(':')}${dot}${String(t % 1000).padStart(3, '0')}`;
/** Only the marks both formats share are kept. */
const srtText = (s: string) => s.replace(/<(?!\/?[biu]>)[^>]*>/g, '');
const bare = (s: string) => s.replace(/<[^>]*>|\{\\[^}]*\}/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export const writeSrt = (cues: Cue[]) => `\ufeff${cues.map((c, i) => `${i + 1}\r\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\r\n${srtText(c.text).replace(/\n/g, '\r\n')}\r\n`).join('\r\n')}`;
export const writeVtt = (cues: Cue[]) => `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${srtText(c.text)}\n`).join('\n')}`;

const LINE = 42; // letters a line of subtitles can hold and still be read in time
/** The space nearest to the middle, so two lines come out about as long. */
function halve(t: string): number {
  const mid = t.length / 2;
  let best = -1;
  for (let i = t.indexOf(' '); i >= 0; i = t.indexOf(' ', i + 1)) if (best < 0 || Math.abs(i - mid) < Math.abs(best - mid)) best = i;
  return best;
}
/** Lines of speech (times in seconds) as subtitles: at most two short lines at a time, a long line shared out by its length. */
export function cuesOf(lines: { s: number; e: number; t: string }[]): Cue[] {
  const out: Cue[] = [];
  const add = (s: number, e: number, t: string) => {
    const cut = t.length > LINE ? halve(t) : -1;
    if (t.length > LINE * 2 && cut > 0) {
      const m = s + ((e - s) * cut) / t.length;
      add(s, m, t.slice(0, cut));
      add(m, e, t.slice(cut + 1));
    } else out.push({ start: Math.round(s * 1000), end: Math.round(Math.max(e, s + 0.5) * 1000), text: cut > 0 ? `${t.slice(0, cut)}\n${t.slice(cut + 1)}` : t });
  };
  for (const l of lines) if (l.t) add(l.s, l.e, l.t);
  // One is gone before the next comes.
  out.forEach((c, i) => out[i + 1] && c.end > out[i + 1]!.start && (c.end = Math.max(c.start, out[i + 1]!.start)));
  return out;
}

/** Only what is said: cues that follow closely make one paragraph. Lines rolled over by YouTube are said once. */
export function readSubs(cues: Cue[]): HTMLElement {
  const doc = inert();
  const root = doc.createElement('div');
  let p: HTMLElement | null = null;
  let end = 0;
  let last = '';
  for (const c of cues) {
    const t = bare(c.text).split('\n').map((l) => l.trim()).filter((l) => l && l !== last);
    if (!t.length) continue;
    last = t[t.length - 1]!;
    if (!p || c.start - end > 2500 || (p.textContent!.length > 500 && /[.!?…]$/.test(p.textContent!))) p = root.appendChild(doc.createElement('p'));
    p.append(`${p.textContent ? ' ' : ''}${t.join(' ')}`);
    end = c.end;
  }
  return root;
}
