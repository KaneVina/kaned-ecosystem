import { z } from 'zod';

/**
 * "Video thành lời thoại": what is said in a video or sound file, as .md or .txt. The speech is recognised in the
 * browser; the server only keeps the finished text, for one day.
 */
export const TRANSCRIPT_KEEP_HOURS = 24;
export const TRANSCRIPT_LIMITS = { fileBytes: 4 * 1024 ** 3, seconds: 3 * 3600, lines: 6000, saved: 30 } as const;
export const TRANSCRIPT_LANGS = ['vi', 'en'] as const;
export type TranscriptLang = (typeof TRANSCRIPT_LANGS)[number];
export const TRANSCRIPT_LANG_LABELS: Record<TranscriptLang, string> = { vi: 'Tiếng Việt', en: 'Tiếng Anh' };
/** The same names inside a sentence. */
const inSentence: Record<TranscriptLang, string> = { vi: 'tiếng Việt', en: 'tiếng Anh' };
/** The other language: what a transcript can be translated into. */
export const transcriptTarget = (lang: TranscriptLang): TranscriptLang => (lang === 'vi' ? 'en' : 'vi');

const seconds = z.number().finite().min(0).max(TRANSCRIPT_LIMITS.seconds + 60);
export const transcriptCreateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  seconds,
  lang: z.enum(TRANSCRIPT_LANGS),
  /** Start and end in seconds, and what is said. */
  lines: z.array(z.object({ s: seconds, e: seconds, t: z.string().trim().min(1).max(2000) })).min(1).max(TRANSCRIPT_LIMITS.lines),
});
export type TranscriptCreateInput = z.infer<typeof transcriptCreateSchema>;

/**
 * Corrections, by line number (which never changes). An emptied `t` takes the line out of the transcript; it can be
 * put back by giving it its text again.
 */
const words = (max: number) => z.string().max(max).transform((x) => x.replace(/\s+/g, ' ').trim());
export const transcriptEditSchema = z.object({
  edits: z
    .array(z.object({ n: z.number().int().min(0).max(TRANSCRIPT_LIMITS.lines), t: words(2000).optional(), v: words(4000).optional() }))
    .min(1)
    .max(200),
});
export type TranscriptEdit = z.infer<typeof transcriptEditSchema>['edits'][number];

/** One line; `v` is its translation once there is one. A line with no `t` has been removed. */
export interface TranscriptLine {
  s: number;
  e: number;
  t: string;
  v?: string;
}
export interface TranscriptSummaryDto {
  id: string;
  title: string;
  seconds: number;
  lang: TranscriptLang;
  /** The first words, for the list. */
  preview: string;
  translated: boolean;
  createdAt: string;
  expiresAt: string;
}
export interface TranscriptDto extends TranscriptSummaryDto {
  lines: TranscriptLine[];
}

/** 75 → "01:15"; 3675 → "1:01:15". */
export function clockOf(total: number): string {
  const t = Math.max(0, Math.floor(total));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(t / 3600);
  return h ? `${h}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}` : `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

export type TranscriptView = 'source' | 'translation' | 'both';
export interface TranscriptTextOptions {
  format: 'md' | 'txt';
  /** Put the time in front of each line; without it the lines run together into paragraphs. */
  times: boolean;
  view: TranscriptView;
}
type TranscriptText = Pick<TranscriptDto, 'title' | 'seconds' | 'lang' | 'lines'>;

/** Lines gathered into paragraphs: a new one after a long pause, or at the end of a sentence once it is long enough. */
export function transcriptParagraphs(lines: TranscriptLine[]): TranscriptLine[] {
  const out: TranscriptLine[] = [];
  let cur: TranscriptLine | null = null;
  for (const l of lines) {
    if (!l.t) continue;
    const full: boolean = cur !== null && (l.s - cur.e > 2.5 || (cur.t.length > 320 && /[.?!…]["”)]?$/.test(cur.t)));
    if (!cur || full) {
      cur = { ...l };
      out.push(cur);
    } else {
      cur.t += ` ${l.t}`;
      cur.e = l.e;
      if (l.v || cur.v) cur.v = `${cur.v ?? ''} ${l.v ?? ''}`.trim();
    }
  }
  return out;
}

/** Marks Markdown would read as formatting, kept as written. */
const mdEscape = (s: string) => s.replace(/([\\`*_[\]<>~|])/g, '\\$1').replace(/^(\s*)([#+-]|\d+[.)])(?=\s)/, (_, sp: string, m: string) => (/^\d/.test(m) ? `${sp}${m.slice(0, -1)}\\${m.slice(-1)}` : `${sp}\\${m}`));

/** The whole file, ready to be saved. */
export function transcriptText(tr: TranscriptText, { format, times, view }: TranscriptTextOptions): string {
  const md = format === 'md';
  const esc = md ? mdEscape : (s: string) => s;
  const main = (l: TranscriptLine) => esc(view === 'translation' ? l.v || l.t : l.t);
  const other = (l: TranscriptLine) => (view === 'both' && l.v ? esc(l.v) : '');
  const langs = view === 'both' ? `${TRANSCRIPT_LANG_LABELS[tr.lang]} và bản dịch ${inSentence[transcriptTarget(tr.lang)]}` : view === 'translation' ? `Bản dịch ${inSentence[transcriptTarget(tr.lang)]}` : TRANSCRIPT_LANG_LABELS[tr.lang];
  const facts = `Thời lượng ${clockOf(tr.seconds)} · ${langs}`;
  const head = md ? `# ${esc(tr.title)}\n\n${facts}` : `${tr.title}\n${facts}`;
  const body = (times ? tr.lines.filter((l) => l.t) : transcriptParagraphs(tr.lines)).map((l) => {
    const time = times ? (md ? `**${clockOf(l.s)}** ` : `[${clockOf(l.s)}] `) : '';
    const o = other(l);
    return `${time}${main(l)}${o ? (md ? `  \n*${o}*` : `\n${times ? ' '.repeat(time.length) : ''}${o}`) : ''}`;
  });
  // Plain text with times reads as a list, so its lines are not spaced apart.
  return `${head}\n\n${body.join(!md && times ? '\n' : '\n\n')}\n`;
}

/** "Bài 1: Mở đầu.mp4" → "Bài 1 Mở đầu.md": a name every system accepts. */
export function transcriptFileName(title: string, format: 'md' | 'txt'): string {
  const clean = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120).trim();
  return `${clean || 'loi-thoai'}.${format}`;
}
