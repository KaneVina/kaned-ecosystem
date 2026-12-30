import { ConvertError, inert } from './types';

interface Cue {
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
