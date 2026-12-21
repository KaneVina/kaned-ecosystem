import { z } from 'zod';
import { latestTerm, stripAskedTags } from './askedTags.js';

/**
 * Bộ đề ôn tập (deck): one plain-text format for every subject.
 *
 * A deck is a Markdown file a person can write in Notepad and read on GitHub:
 *
 *   ---
 *   môn: MLN122
 *   tên: Ôn thi MLN122
 *   mô tả: 526 câu trắc nghiệm, có mẹo nhớ.
 *   ---
 *
 *   # Chương 1: Đối tượng và phương pháp
 *
 *   ## Mẹo 1: Trọng thương và trọng nông
 *   Trọng **thương** → nghiên cứu **lưu thông**.
 *
 *   ## Câu 12
 *   Đâu KHÔNG phải là chức năng của KTCT Mác – Lênin?
 *   - [ ] Nhận thức
 *   - [x] Giáo dục
 *   > Ghi chú: 4 chức năng: nhận thức, thực tiễn, tư tưởng, phương pháp luận.
 *   Mẹo: 1
 *   Dễ nhầm: 8, 9
 *
 * The parser turns it into DeckContent and reports every problem with its
 * line number, so the file can be fixed before anyone studies from it.
 */

export interface DeckChapter {
  n: number;
  name: string;
  /** A practical-exam (PE) part: shown as "PE" instead of "Chương n". */
  pe?: boolean;
}

/**
 * A PE paper (đề thực hành): one problem statement that several questions are
 * asked about. Every question under it shows the paper while it is studied.
 */
export interface DeckPaper {
  n: number;
  title: string;
  /** The statement: paragraphs, "- " lists, **bold**, `code` and ``` blocks. May start with term tags [SU26_B10]. */
  body: string;
  chapter: number;
}

export interface DeckTip {
  n: number;
  title: string;
  /** Paragraphs split by a blank line, **bold**, and "- " list lines. */
  body: string;
  chapter: number;
}

export interface DeckQuestion {
  /** "12", or "12.1" for another way of asking question 12. */
  id: string;
  text: string;
  options: string[];
  /** Indexes into options; more than one means "choose all that apply". */
  answers: number[];
  /** 0 when the file has no chapters. */
  chapter: number;
  /** Tip numbers. */
  tips: number[];
  /** Ids of look-alike questions with different answers. */
  similar: string[];
  note?: string;
  /** Shown on request before answering. */
  hint?: string;
  /** Why the answer is right, shown after answering. */
  explain?: string;
  /** Another exam uses this answer instead. */
  alt?: string;
  /** The deck's key differs from the textbook: always shown. */
  warning?: string;
  /** The same fact asked another way, with its answer. */
  asked?: Array<{ q: string; a: string }>;
  /** For "12.1": "12". */
  parent?: string;
  /** The PE paper this question is asked about. */
  paper?: number;
  /**
   * The model answer of a written (PE) question, shown after "Xem lời giải":
   * prose and ``` code blocks. A question with no options is written: the
   * learner works it out, opens the answer and says whether they got it.
   */
  solution?: string;
  /**
   * How to set out the answer (the frame to fill in, and what to take from the
   * paper), without the answer itself: shown on "Xem khung làm bài".
   */
  frame?: string;
}

/** The newest exam term tagged on a deck's questions or PE papers ("FA26"), null when nothing is tagged. */
export const deckLatestTerm = (content: Pick<DeckContent, 'questions' | 'papers'>): string | null =>
  latestTerm([...content.questions.map((q) => q.text), ...(content.papers ?? []).map((p) => p.body)]);

/** Written questions have no options to pick: they are checked against the model answer. */
export const isWritten = (q: Pick<DeckQuestion, 'options'>) => q.options.length === 0;

export interface DeckContent {
  chapters: DeckChapter[];
  questions: DeckQuestion[];
  tips: DeckTip[];
  /** PE papers; absent in decks saved before PE existed. */
  papers?: DeckPaper[];
}

/** "PE" for a practical-exam part, "Chương 3" otherwise (empty for "no chapter"). */
export const chapterTag = (c: Pick<DeckChapter, 'n' | 'pe'> | undefined, n?: number) => (c?.pe ? 'PE' : (c?.n ?? n) ? `Chương ${c?.n ?? n}` : '');
/** "PE: Thi thực hành" or "Chương 3: Giá trị thặng dư". */
export const chapterTitle = (c: Pick<DeckChapter, 'n' | 'name' | 'pe'>) => (c.pe ? (c.name && c.name !== 'PE' ? `PE: ${c.name}` : 'PE') : c.n ? `Chương ${c.n}: ${c.name}` : c.name);

export interface DeckMeta {
  subject?: string;
  title?: string;
  description?: string;
}

export interface DeckIssue {
  line: number;
  level: 'error' | 'warning';
  message: string;
}

export interface ParsedDeck {
  meta: DeckMeta;
  content: DeckContent;
  issues: DeckIssue[];
}

/** Answer letters; a question may have at most this many options. */
export const OPTION_LETTERS = 'ABCDEFGH';

/** Lowercase, no Vietnamese marks, đ → d: for matching labels typed any way. */
export const foldVi = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

const squash = (s: string) => foldVi(s).replace(/[^a-z0-9]/g, '');

const OPTION = /^\s*[-*+]\s*\[([ xX])\]\s?(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const LABEL = /^([^:]{1,24}):\s*(.*)$/;

function ids(text: string): string[] {
  return [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);
}

const compareIds = (a: string, b: string) => {
  const [a1, a2 = '0'] = a.split('.');
  const [b1, b2 = '0'] = b.split('.');
  return Number(a1) - Number(b1) || Number(a2) - Number(b2);
};

interface QDraft {
  line: number;
  id: string | null;
  text: string[];
  options: string[];
  answers: number[];
  chapter: number;
  tips: number[];
  similar: string[];
  note?: string;
  hint?: string;
  explain?: string;
  alt?: string;
  warning?: string;
  asked: Array<{ q: string; a: string }>;
  lastField: 'note' | 'hint' | 'explain' | 'alt' | 'warning' | 'asked' | null;
  /** Inside a ``` code block of the question text. */
  fence: boolean;
  paper: number | null;
  /** Lines of "Lời giải:", while it is being read; null when the question has none. */
  solution: string[] | null;
  frame: string[] | null;
  /** Reading "Lời giải:" or "Khung:" now (until the next field line). */
  inSolution: 'solution' | 'frame' | false;
  solFence: boolean;
}

interface PDraft {
  line: number;
  n: number | null;
  title: string;
  body: string[];
  chapter: number;
  fence: boolean;
}

interface TDraft {
  line: number;
  n: number | null;
  title: string;
  body: string[];
  chapter: number;
}

export function parseDeck(source: string): ParsedDeck {
  const issues: DeckIssue[] = [];
  const err = (line: number, message: string) => issues.push({ line, level: 'error', message });
  const warn = (line: number, message: string) => issues.push({ line, level: 'warning', message });
  const lines = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').normalize('NFC').split('\n');
  const meta: DeckMeta = {};
  let i = 0;

  // Front matter: "key: value" lines between two "---".
  while (i < lines.length && !lines[i].trim()) i++;
  if (lines[i]?.trim() === '---') {
    const start = i;
    i++;
    for (; i < lines.length && lines[i].trim() !== '---'; i++) {
      const m = LABEL.exec(lines[i].trim());
      if (!m) {
        if (lines[i].trim()) warn(i + 1, 'Dòng đầu file nên có dạng "khoá: giá trị".');
        continue;
      }
      const key = squash(m[1]);
      const value = m[2].trim();
      if (key === 'mon' || key === 'subject' || key === 'mamon') meta.subject = value;
      else if (key === 'ten' || key === 'title' || key === 'tieude') meta.title = value;
      else if (key === 'mota' || key === 'description') meta.description = value;
      else warn(i + 1, `Không dùng khoá "${m[1].trim()}" — chỉ có môn, tên, mô tả.`);
    }
    if (i >= lines.length) err(start + 1, 'Phần đầu file mở bằng "---" nhưng chưa đóng bằng "---".');
    i++;
  }

  const chapters = new Map<number, string>();
  const qs: QDraft[] = [];
  const ts: TDraft[] = [];
  const ps: PDraft[] = [];
  const peChapters = new Set<number>();
  let chapter = 0;
  /** The paper the next questions belong to, until another paper or chapter starts. */
  let paper: number | null = null;
  let nextPaper = 0;
  let block: { kind: 'q'; q: QDraft } | { kind: 't'; t: TDraft } | { kind: 'p'; p: PDraft } | null = null;
  let strayWarned = false;

  for (; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    const no = i + 1;

    // Inside a ``` block nothing is a heading: "# comment" in Python stays code.
    const fenced = block?.kind === 'p' ? block.p.fence : block?.kind === 'q' ? block.q.fence || block.q.solFence : false;
    const h1 = fenced ? null : /^#\s+(.+)$/.exec(line);
    if (h1) {
      block = null;
      const title = h1[1].trim();
      const m = /^ch(?:u|ư)(?:o|ơ)ng\s+(\d+)\s*[:.\-–—]?\s*(.*)$/i.exec(title);
      const pe = /^PE(?![A-Za-z0-9])\s*[:.\-–—]?\s*(.*)$/i.exec(title);
      paper = null;
      if (pe) {
        chapter = Math.max(0, ...chapters.keys()) + 1;
        chapters.set(chapter, pe[1].trim() || 'PE');
        peChapters.add(chapter);
      } else if (m) {
        chapter = Number(m[1]);
        chapters.set(chapter, m[2].trim() || `Chương ${chapter}`);
      } else {
        chapter = Math.max(0, ...chapters.keys()) + 1;
        chapters.set(chapter, title);
      }
      continue;
    }

    const h2 = fenced ? null : (/^##\s+(.*)$/.exec(line) ?? (line === '##' ? ['##', ''] : null));
    if (h2) {
      const head = h2[1].trim();
      const q = /^c[âa]u(?=[\s\d:.]|$)\s*(\d+(?:\.\d+)?)?\s*[:.\-–]?\s*(.*)$/i.exec(head);
      const t = /^m[ẹeé]o(?=[\s\d:.]|$)\s*(\d+)?\s*[:.\-–]?\s*(.*)$/i.exec(head);
      const pp = /^đ[ềeế](?=[\s\d:.]|$)\s*(\d+)?\s*[:.\-–]?\s*(.*)$/i.exec(head);
      if (pp) {
        const n = pp[1] ? Number(pp[1]) : nextPaper + 1;
        nextPaper = Math.max(nextPaper, n);
        const draft: PDraft = { line: no, n, title: pp[2].trim(), body: [], chapter, fence: false };
        if (!draft.title) err(no, 'Đề cần có tên, ví dụ "## Đề 1: Quản lý sách".');
        ps.push(draft);
        paper = n;
        block = { kind: 'p', p: draft };
      } else if (q) {
        const rest = q[2].trim();
        const draft: QDraft = { line: no, id: q[1] ?? null, text: rest ? [rest] : [], options: [], answers: [], chapter, tips: [], similar: [], asked: [], lastField: null, fence: false, paper, solution: null, frame: null, inSolution: false, solFence: false };
        qs.push(draft);
        block = { kind: 'q', q: draft };
      } else if (t) {
        const title = t[2].trim();
        if (!title) err(no, 'Mẹo cần có tên, ví dụ "## Mẹo 3: Ba lần phân công lao động".');
        const draft: TDraft = { line: no, n: t[1] ? Number(t[1]) : null, title, body: [], chapter };
        ts.push(draft);
        block = { kind: 't', t: draft };
      } else {
        err(no, 'Dòng "##" phải bắt đầu bằng "Câu", "Mẹo" hoặc "Đề".');
        block = null;
      }
      continue;
    }

    if (!block) {
      if (line && !strayWarned) {
        warn(no, 'Có chữ nằm ngoài câu hỏi và mẹo — Kaned bỏ qua đoạn này.');
        strayWarned = true;
      }
      continue;
    }

    if (block.kind === 't') {
      block.t.body.push(raw.replace(/\s+$/, ''));
      continue;
    }
    if (block.kind === 'p') {
      if (/^```/.test(line)) block.p.fence = !block.p.fence;
      block.p.body.push(raw.replace(/\s+$/, ''));
      continue;
    }

    const q = block.q;
    // The model answer: everything after "Lời giải:" (code kept exactly) until a field line.
    const SOL = /^(l[ờo]i\s*gi[ảa]i|đ[áa]p\s*[áa]n\s*m[ẫa]u|solution)\s*:\s*(.*)$/i;
    const FRAME = /^(khung(?:\s*l[àa]m\s*b[àa]i)?|c[áa]ch\s*l[àa]m|frame)\s*:\s*(.*)$/i;
    if (q.inSolution) {
      const field =
        !q.solFence &&
        (QUOTE.test(raw) ||
          /^(m[ẹeé]o|tips?|d[ễe]\s*nh[ầa]m|similar|c[âa]u\s*d[ễe]\s*nh[ầa]m)\s*:/i.test(line) ||
          /^đ[ềe]\s*:\s*\d+\s*$/i.test(line) ||
          SOL.test(line) ||
          FRAME.test(line));
      if (!field) {
        if (/^```/.test(line)) q.solFence = !q.solFence;
        q[q.inSolution]!.push(raw.replace(/\s+$/, ''));
        continue;
      }
      q.inSolution = false;
    }
    {
      const sol = !q.fence ? SOL.exec(line) : null;
      const frame = !q.fence && !sol ? FRAME.exec(line) : null;
      const m = sol ?? frame;
      if (m) {
        const key = sol ? 'solution' : 'frame';
        q[key] = m[2] ? [m[2]] : [];
        q.inSolution = key;
        q.lastField = null;
        continue;
      }
    }
    // Code in the question: kept exactly, indentation and blank lines included.
    if (!q.options.length && (q.fence || /^```/.test(line))) {
      if (/^```/.test(line)) q.fence = !q.fence;
      q.text.push(raw.replace(/\s+$/, ''));
      continue;
    }
    if (!line) continue;

    const opt = OPTION.exec(raw);
    if (opt) {
      if (opt[1].toLowerCase() === 'x') q.answers.push(q.options.length);
      q.options.push(opt[2].trim());
      q.lastField = null;
      continue;
    }

    const quote = QUOTE.exec(raw);
    if (quote) {
      const body = quote[1].trim();
      const m = LABEL.exec(body);
      const key = m ? squash(m[1]) : '';
      const value = m ? m[2].trim() : body;
      if (key === 'ghichu' || key === 'note') {
        q.note = value;
        q.lastField = 'note';
      } else if (key === 'goiy' || key === 'hint') {
        q.hint = value;
        q.lastField = 'hint';
      } else if (key === 'giaithich' || key === 'explain' || key === 'rationale') {
        q.explain = value;
        q.lastField = 'explain';
      } else if (key === 'dekhac' || key === 'dapankhac') {
        q.alt = value;
        q.lastField = 'alt';
      } else if (key === 'luuydapan' || key === 'luuy' || key === 'canhbao') {
        q.warning = value;
        q.lastField = 'warning';
      } else if (key === 'hoicachkhac' || key === 'kieuhoikhac') {
        const parts = value.split(/\s*(?:→|->|=>)\s*/);
        if (parts.length < 2 || !parts[0] || !parts.slice(1).join(' ').trim()) {
          err(no, 'Viết "Hỏi cách khác: câu hỏi → đáp án".');
        } else {
          q.asked.push({ q: parts[0], a: parts.slice(1).join(' → ').trim() });
        }
        q.lastField = 'asked';
      } else if (q.lastField && q.lastField !== 'asked') {
        // A plain "> …" line continues the field above it.
        q[q.lastField] = `${q[q.lastField] ?? ''}\n${body}`.trim();
      } else {
        q.note = q.note ? `${q.note}\n${body}` : body;
        q.lastField = 'note';
      }
      continue;
    }

    const metaLine = LABEL.exec(line);
    const metaKey = metaLine ? squash(metaLine[1]) : '';
    if (metaKey === 'meo' || metaKey === 'tip' || metaKey === 'tips') {
      const nums = [...metaLine![2].matchAll(/\d+/g)].map((m) => Number(m[0]));
      if (!nums.length) warn(no, 'Dòng "Mẹo:" chưa có số mẹo nào.');
      q.tips.push(...nums);
      continue;
    }
    // "Đề: 2" puts the question under paper 2; "Đề: <text>" is ordinary question text.
    if ((metaKey === 'de' || metaKey === 'paper') && /^\d+$/.test(metaLine![2].trim())) {
      q.paper = Number(metaLine![2].trim());
      continue;
    }
    if (metaKey === 'denham' || metaKey === 'similar' || metaKey === 'caudenham') {
      q.similar.push(...ids(metaLine![2]));
      continue;
    }

    if (!q.options.length) {
      q.text.push(raw.replace(/\s+$/, ''));
    } else {
      q.options[q.options.length - 1] += ` ${line}`;
      warn(no, 'Dòng này được nối vào phương án phía trên. Nếu là phương án mới, viết "- [ ] …".');
    }
  }

  // Numbers: given ones are kept, missing ones continue after the largest so far.
  let next = 0;
  const seen = new Map<string, number>();
  const questions: DeckQuestion[] = [];
  for (const d of qs) {
    let id = d.id;
    if (id) next = Math.max(next, Number(id.split('.')[0]));
    else id = String(++next);
    if (seen.has(id)) err(d.line, `Câu ${id} bị trùng số với câu ở dòng ${seen.get(id)}.`);
    seen.set(id, d.line);
    if (d.fence) err(d.line, `Câu ${id} mở khối code bằng \`\`\` nhưng chưa đóng.`);
    const text = d.text.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) err(d.line, `Câu ${id} chưa có nội dung câu hỏi.`);
    if (d.solFence) err(d.line, `Lời giải/khung câu ${id} mở khối code bằng \`\`\` nhưng chưa đóng.`);
    const solution = d.solution ? d.solution.join('\n').replace(/\n{3,}/g, '\n\n').trim() : '';
    const frame = d.frame ? d.frame.join('\n').replace(/\n{3,}/g, '\n\n').trim() : '';
    if (d.solution && !solution) err(d.line, `Câu ${id} có dòng "Lời giải:" nhưng chưa có nội dung lời giải.`);
    if (d.frame && !frame) err(d.line, `Câu ${id} có dòng "Khung:" nhưng chưa có nội dung khung.`);
    if (!d.options.length) {
      if (!d.solution && !d.frame) err(d.line, `Câu ${id} chưa có phương án "- [ ] …". Câu tự luận (PE) thì viết "Lời giải:" (đáp án mẫu) hoặc "Khung:" (cách trình bày) bên dưới.`);
    } else if (d.options.length < 2) err(d.line, `Câu ${id} cần ít nhất 2 phương án "- [ ] …", hoặc bỏ phương án và viết "Lời giải:" nếu là câu tự luận.`);
    if (d.options.length > OPTION_LETTERS.length) err(d.line, `Câu ${id} có quá ${OPTION_LETTERS.length} phương án.`);
    if (d.options.length >= 2 && !d.answers.length) err(d.line, `Câu ${id} chưa đánh dấu đáp án đúng — đổi "- [ ]" thành "- [x]".`);
    if (d.options.some((o) => !o)) err(d.line, `Câu ${id} có phương án để trống.`);
    questions.push({
      id,
      text,
      options: d.options,
      answers: d.answers,
      chapter: d.chapter,
      tips: [...new Set(d.tips)],
      similar: [...new Set(d.similar)].filter((s) => s !== id),
      ...(d.note ? { note: d.note } : {}),
      ...(d.hint ? { hint: d.hint } : {}),
      ...(d.explain ? { explain: d.explain } : {}),
      ...(d.alt ? { alt: d.alt } : {}),
      ...(d.warning ? { warning: d.warning } : {}),
      ...(d.asked.length ? { asked: d.asked } : {}),
      ...(d.paper != null ? { paper: d.paper } : {}),
      ...(solution ? { solution } : {}),
      ...(frame ? { frame } : {}),
    });
  }

  let nextTip = 0;
  const tipLine = new Map<number, number>();
  const tips: DeckTip[] = ts.map((d) => {
    const n = d.n ?? nextTip + 1;
    nextTip = Math.max(nextTip, n);
    if (tipLine.has(n)) err(d.line, `Mẹo ${n} bị trùng số với mẹo ở dòng ${tipLine.get(n)}.`);
    tipLine.set(n, d.line);
    const body = d.body.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!body) err(d.line, `Mẹo ${n} chưa có nội dung.`);
    return { n, title: d.title, body, chapter: d.chapter };
  });

  const paperLine = new Map<number, number>();
  const papers: DeckPaper[] = ps.map((d) => {
    const n = d.n!;
    if (paperLine.has(n)) err(d.line, `Đề ${n} bị trùng số với đề ở dòng ${paperLine.get(n)}.`);
    paperLine.set(n, d.line);
    if (d.fence) err(d.line, `Đề ${n} mở khối code bằng \`\`\` nhưng chưa đóng.`);
    const body = d.body.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!body) err(d.line, `Đề ${n} chưa có nội dung đề bài.`);
    if (!peChapters.has(d.chapter)) warn(d.line, `Đề ${n} nằm ngoài phần "# PE" — vẫn dùng được, nhưng nên đặt các đề thực hành dưới "# PE".`);
    return { n, title: d.title, body, chapter: d.chapter };
  });

  // Links between questions and tips must point somewhere.
  const byId = new Set(questions.map((q) => q.id));
  for (const [k, q] of questions.entries()) {
    const line = qs[k].line;
    for (const n of q.tips) if (!tipLine.has(n)) err(line, `Câu ${q.id} dùng Mẹo ${n}, nhưng file không có mẹo này.`);
    if (q.paper != null && !paperLine.has(q.paper)) err(line, `Câu ${q.id} thuộc Đề ${q.paper}, nhưng file không có đề này.`);
    const missing = q.similar.filter((s) => !byId.has(s));
    if (missing.length) warn(line, `Câu ${q.id}: không có câu ${missing.join(', ')} để so "dễ nhầm" — đã bỏ qua.`);
    q.similar = q.similar.filter((s) => byId.has(s));
    if (q.id.includes('.')) {
      const base = q.id.split('.')[0];
      if (byId.has(base)) q.parent = base;
      else warn(line, `Câu ${q.id} là kiểu hỏi khác nhưng không có câu ${base}.`);
    }
  }

  checkLookAlikes(questions, qs.map((d) => d.line), warn);

  if (!questions.length && !issues.some((x) => x.level === 'error')) err(1, 'File chưa có câu hỏi nào ("## Câu …").');

  questions.sort((a, b) => compareIds(a.id, b.id));
  tips.sort((a, b) => a.n - b.n);
  const used = new Set([...questions.map((q) => q.chapter), ...tips.map((t) => t.chapter)]);
  if (used.has(0) && chapters.size) chapters.set(0, 'Chưa xếp chương');
  for (const p of papers) {
    used.add(p.chapter);
    if (!questions.some((q) => q.paper === p.n)) warn(paperLine.get(p.n)!, `Đề ${p.n} chưa có câu hỏi nào bên dưới.`);
  }
  papers.sort((a, b) => a.n - b.n);
  const chapterList = [...chapters.entries()]
    .filter(([n]) => used.has(n))
    .sort(([a], [b]) => a - b)
    .map(([n, name]) => (peChapters.has(n) ? { n, name, pe: true } : { n, name }));

  issues.sort((a, b) => a.line - b.line || (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
  return { meta, content: { chapters: chapterList, questions, tips, ...(papers.length ? { papers } : {}) }, issues };
}

const words = (s: string) => foldVi(stripAskedTags(s)).replace(/[^a-z0-9_]+/g, ' ').trim().split(' ').filter(Boolean);
const plain = (s: string) => foldVi(s).replace(/\s+/g, ' ').trim();

/**
 * Two checks a deck writer is asked to make, done again on import:
 * - the same question asked again with its options in another order is one question with two term tags, not two;
 * - two questions one word apart with different answers (Project/Product quality…) should list each other as "Dễ nhầm".
 */
function checkLookAlikes(questions: DeckQuestion[], lines: number[], warn: (line: number, message: string) => void) {
  const key = (q: DeckQuestion) => q.options.filter((_, i) => q.answers.includes(i)).map(plain).sort().join('\u0001');
  const first = new Map<string, number>();
  const dup = new Set<number>();
  questions.forEach((q, k) => {
    if (q.options.length < 2) return;
    const sig = [words(q.text).join(' '), q.options.map(plain).sort().join('\u0001'), key(q)].join('\u0002');
    const was = first.get(sig);
    if (was == null) return void first.set(sig, k);
    dup.add(k);
    warn(lines[k], `Câu ${q.id} trùng hoàn toàn với câu ${questions[was].id} (chỉ khác thứ tự phương án). Xoá câu ${q.id}, thêm mã kỳ của nó vào trước câu ${questions[was].id}, rồi đánh lại số câu và sửa các chỗ dùng số câu (Dễ nhầm, mẹo).`);
  });

  // One word apart: index each question under its text with one word masked.
  const masked = new Map<string, number[]>();
  const toks = questions.map((q) => (q.options.length >= 2 ? words(q.text) : []));
  toks.forEach((t, k) => {
    if (t.length < 4 || dup.has(k)) return;
    for (let j = 0; j < t.length; j++) {
      const m = `${t.length}|${t.slice(0, j).join(' ')}|*|${t.slice(j + 1).join(' ')}`;
      const list = masked.get(m);
      if (list) list.push(k);
      else masked.set(m, [k]);
    }
  });
  const told = new Set<string>();
  for (const list of masked.values()) {
    for (let x = 0; x < list.length; x++)
      for (let y = x + 1; y < list.length; y++) {
        const a = questions[list[x]];
        const b = questions[list[y]];
        if (key(a) === key(b) || a.parent === b.id || b.parent === a.id || (a.parent && a.parent === b.parent)) continue;
        if (a.similar.includes(b.id) && b.similar.includes(a.id)) continue;
        const pair = `${a.id}|${b.id}`;
        if (told.has(pair)) continue;
        told.add(pair);
        const ta = toks[list[x]];
        const tb = toks[list[y]];
        const j = ta.findIndex((w, i) => w !== tb[i]);
        warn(lines[list[y]], `Câu ${b.id} và câu ${a.id} chỉ khác một chữ ("${tb[j]}" / "${ta[j]}") mà khác đáp án. Ghi "Dễ nhầm" cho nhau ở cả hai câu và thêm mẹo kiểu "Gặp ${tb[j]} → …, ${ta[j]} → …".`);
      }
  }
}

/**
 * Options that point at other options ("Tất cả các phương án trên", "Cả A và B")
 * only make sense in their original order.
 */
const REFERS = /(tren|ca hai|ca ba|ca bon|ca [a-e]\b|\b[a-e] va [a-e]\b|\b[a-e],\s*[a-e]\b|deu dung|deu sai|tat ca|khong co dap an|khong co phuong an|dap an khac|all of the above|none of the above|both)/;
export const canShuffleOptions = (q: Pick<DeckQuestion, 'options'>) => !q.options.some((o) => REFERS.test(foldVi(o)));

/** A short file that shows every part of the format. */
export const DECK_TEMPLATE = `---
môn: MLN122
tên: Ôn thi cuối kỳ MLN122
mô tả: Câu trắc nghiệm có đáp án, ghi chú và mẹo nhớ.
---

# Chương 1: Đối tượng, phương pháp và chức năng của KTCT Mác – Lênin

## Mẹo 1: 4 chức năng của KTCT Mác – Lênin
**Nhận thức – Thực tiễn – Tư tưởng – Phương pháp luận**. Không có chức năng "giáo dục".

Vận dụng quy luật để điều chỉnh chính sách → chức năng **thực tiễn**.

## Câu 1
Đâu KHÔNG phải là chức năng của kinh tế chính trị Mác – Lênin?
- [ ] Chức năng phương pháp luận
- [ ] Chức năng tư tưởng
- [ ] Chức năng nhận thức
- [x] Chức năng giáo dục
> Đề khác: Chức năng khoa học
Mẹo: 1

## Câu 1.2
True or False: Kinh tế chính trị Mác – Lênin có 4 chức năng.
- [x] True
- [ ] False

## Câu 1.3
Vận dụng quy luật để điều chỉnh chính sách thể hiện chức năng _____.
- [x] Thực tiễn
- [ ] Nhận thức

## Câu 1.1
Vận dụng quy luật kinh tế để điều chỉnh hành vi, chính sách là chức năng nào?
- [ ] Nhận thức
- [x] Thực tiễn
- [ ] Tư tưởng
- [ ] Phương pháp luận
Mẹo: 1

# Chương 2: Hàng hóa, thị trường

## Câu 2
Lý thuyết "bàn tay vô hình" của Adam Smith được hiểu là: (chọn 2 phương án đúng)
- [x] Cơ chế thị trường tự điều chỉnh cung cầu
- [x] Các cá nhân muốn tối đa hóa lợi ích cho mình
- [ ] Nhà nước điều tiết toàn bộ nền kinh tế
> Gợi ý: Hiện khi người học bấm “Gợi ý”, trước lúc trả lời.
> Giải thích: Hiện sau khi trả lời: vì sao đáp án đúng.
> Ghi chú: Câu nhiều đáp án: đánh dấu [x] cho mọi phương án đúng.
> Hỏi cách khác: Ai ví cơ chế thị trường là "bàn tay vô hình"? → Adam Smith
> Lưu ý đáp án: Ghi ở đây khi đáp án của đề khác giáo trình. Dòng này luôn hiện cho người học.
Dễ nhầm: 1

## Câu 3
Câu có code: đặt code giữa hai dòng \`\`\`, thụt lề được giữ nguyên.
\`\`\`dart
void main() {
  print(10 ~/ 3);
}
\`\`\`
Đoạn code in ra gì?
- [x] \`3\`
- [ ] \`3.33\`

# PE: Thi thực hành

## Đề 1: Đếm số
[SU26_B10]
Viết ứng dụng có một \`Text\` hiển thị số đếm và nút **+** tăng thêm 1.

## Câu 101
Câu tự luận: không có phương án, viết lời giải mẫu sau "Lời giải:". Câu này luôn hiện kèm Đề 1 ở trên.
Lời giải:
\`\`\`dart
FloatingActionButton(
  onPressed: () => setState(() => count++),
  child: const Icon(Icons.add),
)
\`\`\`
Đổi biến trong setState để giao diện vẽ lại.
> Gợi ý: Dữ liệu thay đổi thì cần StatefulWidget.

## Câu 102
Câu trắc nghiệm về cùng đề: hàm nào làm giao diện cập nhật?
- [ ] build()
- [x] setState()
`;

/* ─────────────────────── FE and PE as two files ─────────────────────── */

const PE_HEADING = /^#\s+PE(?![A-Za-z0-9])/i;
const FENCE = /^(```|~~~)/;
const NL = (s: string) => s.replace(/\r\n?/g, '\n');

/**
 * Splits one deck file into its FE part (front matter and every chapter) and its PE part (every
 * "# PE" section with what follows it, up to the next chapter). Headings inside code fences do not count.
 */
export function splitDeckSource(source: string): { fe: string; pe: string } {
  const lines = NL(source).split('\n');
  const fe: string[] = [];
  const pe: string[] = [];
  let i = 0;
  if (lines[0]?.trim() === '---') {
    fe.push(lines[0]);
    for (i = 1; i < lines.length; i++) {
      fe.push(lines[i]);
      if (lines[i].trim() === '---') {
        i++;
        break;
      }
    }
  }
  let inPe = false;
  let fenced = false;
  for (; i < lines.length; i++) {
    const t = lines[i].trim();
    if (FENCE.test(t)) fenced = !fenced;
    else if (!fenced && /^#\s+\S/.test(t)) inPe = PE_HEADING.test(t);
    (inPe ? pe : fe).push(lines[i]);
  }
  return { fe: fe.join('\n').trim(), pe: pe.join('\n').trim() };
}

/** Whether a file has a "# PE" section (outside code), i.e. holds PE papers or questions. */
export const hasPeSection = (source: string) => splitDeckSource(source).pe.length > 0;

/**
 * Puts an FE file and a PE file back into one deck: the PE part becomes the last chapter ("PE").
 * A PE file without its own "# PE" heading gets one; its own front matter is dropped (the FE file's counts).
 * `peLine` maps a line of the result back to a line of the PE file (null for a line of the FE part).
 */
export function joinDeckSource(fe: string, pe: string): { source: string; peLine: (line: number) => number | null } {
  const f = NL(fe).trim();
  let lines = NL(pe).split('\n');
  let dropped = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, k) => k > 0 && l.trim() === '---');
    if (end > 0) {
      dropped = end + 1;
      lines = lines.slice(end + 1);
    }
  }
  while (lines.length && !lines[0].trim()) {
    lines.shift();
    dropped += 1;
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return { source: f ? `${f}\n` : '', peLine: () => null };
  const head = PE_HEADING.test(lines[0].trim()) ? [] : ['# PE: Thi thực hành', ''];
  const feLines = f ? f.split('\n').length + 1 : 0; // the FE part, then one blank line
  const first = feLines + head.length + 1; // line of the result holding the PE file's first kept line
  return {
    source: `${f ? `${f}\n\n` : ''}${[...head, ...lines].join('\n')}\n`,
    peLine: (line) => (line >= first ? line - first + 1 + dropped : line > feLines ? 1 + dropped : null),
  };
}

/* ───────────────────────────── API shapes ───────────────────────────── */

export const DECK_STATUSES = ['PUBLISHED', 'DRAFT'] as const;
export type DeckStatus = (typeof DECK_STATUSES)[number];

export const deckInputSchema = z.object({
  subjectId: z.string().min(1),
  source: z.string().min(1).max(950_000),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(600).nullish(),
  status: z.enum(DECK_STATUSES).default('PUBLISHED'),
  visibility: z.enum(['public', 'unlisted', 'private']).default('public'),
  /** Who may open the deck: anyone, or holders of these subjects' certificates, or whoever enters the live K-Key. */
  lock: z
    .object({
      certSubjectIds: z.array(z.string().min(1)).max(10).default([]),
      key: z.boolean().default(false),
    })
    .optional(),
});
export type DeckInput = z.infer<typeof deckInputSchema>;
export const deckUpdateSchema = deckInputSchema.partial();
export type DeckUpdate = z.infer<typeof deckUpdateSchema>;

export const deckListQuerySchema = z.object({
  subjectId: z.string().optional(),
  universityId: z.string().optional(),
  q: z.string().trim().max(120).optional(),
});
export type DeckListQuery = z.infer<typeof deckListQuerySchema>;

/** One learner's progress in one deck: what the study screens remember. */
export const deckProgressSchema = z.object({
  /**
   * Per question: correct count, wrong count, last answer right (1) or wrong (0), when,
   * and the review schedule (stability, difficulty, due date, last grade; see srs.ts).
   */
  st: z.record(
    z.object({
      c: z.number().int().min(0),
      w: z.number().int().min(0),
      l: z.union([z.literal(0), z.literal(1)]),
      t: z.number().optional(),
      s: z.number().min(0).max(10_000).optional(),
      d: z.number().min(1).max(10).optional(),
      n: z.number().optional(),
      g: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
    }),
  ),
  /** Starred questions. */
  mk: z.record(z.literal(1)),
  /** Memory tips the learner ticked as learned, by tip number. */
  tl: z.record(z.literal(1)).optional(),
  streak: z.number().int().min(0),
  best: z.number().int().min(0),
  exams: z
    .array(z.object({ d: z.number(), n: z.number().int(), ok: z.number().int(), score: z.number(), dur: z.number(), ch: z.number().int() }))
    .max(30),
  /** Where practice stopped. */
  pr: z.object({ ch: z.number().int(), id: z.string() }).nullable(),
});
export type DeckProgress = z.infer<typeof deckProgressSchema>;
export const emptyDeckProgress = (): DeckProgress => ({ st: {}, mk: {}, streak: 0, best: 0, exams: [], pr: null });

export interface DeckSubjectRef {
  id: string;
  code: string;
  nameVi: string;
  university: { id: string; code: string; color: string };
}

export interface DeckProgressSummary {
  seen: number;
  /** By last answer. */
  ok: number;
  bad: number;
  /** By review schedule, as of the request: remembered now, and wrong, guessed or due. */
  srsOk: number;
  srsBad: number;
  marked: number;
  updatedAt: string;
  /** Remembered questions whose review falls due by the end of today. */
  dueToday: number;
  /** Days (YYYY-MM-DD, Vietnam time) in the last 60 with any answer or practice exam. */
  days: string[];
  /** Best practice-exam score out of 10, null before the first exam. */
  bestScore: number | null;
  exams: number;
}

export interface DeckSummaryDto {
  id: string;
  title: string;
  description: string | null;
  status: DeckStatus;
  /** public · unlisted (link only) · private (people added). */
  visibility?: 'public' | 'unlisted' | 'private';
  questionCount: number;
  tipCount: number;
  chapterCount: number;
  /** Practical-exam (PE) questions; the rest are FE multiple choice. */
  peCount?: number;
  /** Newest exam term tagged in the deck ("FA26"), derived from its content; null when nothing is tagged. */
  latestTerm?: string | null;
  subject: DeckSubjectRef;
  updatedAt: string;
  progress: DeckProgressSummary | null;
  /** Starred by this learner: listed under "Đang học" even before studying. */
  starred?: boolean;
  /** Set when the deck is locked behind certificates or a K-Key (open or not for this learner). */
  lock?: DeckLockDto | null;
  /**
   * The best certificate this learner holds for the deck. A certificate means the deck was finished, even when
   * its progress was later cleared (by an admin, or a reset), so the deck still counts as done.
   */
  certificate?: 'completion' | 'expert' | null;
}

/** A K-Key: six letters and digits, read without regard to case. Letters and digits that look alike are left out. */
export const K_KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const K_KEY_LENGTH = 6;
export const K_KEY_TTL_MS = 3 * 60_000;
export const normaliseKKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, K_KEY_LENGTH);
export const deckUnlockSchema = z.object({ key: z.string().trim().min(1).max(12) });

/** What stands between a learner and a locked deck. */
export interface DeckLockDto {
  /** Certificates (completion or expert) needed, all of them; `held` when the learner has it. */
  subjects: Array<{ id: string; code: string; nameVi: string; held: boolean }>;
  /** The deck also opens with a K-Key from an admin. */
  key: boolean;
  /** The learner may open it: every certificate held, or a K-Key entered before. */
  open: boolean;
  /** How it opened, when it did. */
  via: 'cert' | 'key' | null;
}

/** The live K-Key, for staff. */
export interface DeckKeyDto {
  key: string;
  expiresAt: string;
  /** Server clock when read, so the countdown does not drift with the viewer's clock. */
  now: string;
  /** Learners who opened the deck with a K-Key so far. */
  unlocked: number;
}

export interface DeckDetailDto extends DeckSummaryDto {
  content: DeckContent;
  /** The learner's saved progress, or null on a first visit. */
  state: DeckProgress | null;
}

export interface AdminDeckDto extends Omit<DeckSummaryDto, 'progress' | 'lock'> {
  /** The deck's lock as set by an admin: subjects whose certificate opens it, and whether a K-Key does. */
  lock: { certSubjects: Array<{ id: string; code: string; nameVi: string }>; key: boolean } | null;
  learners: number;
  /** Study sessions by all learners together. */
  sessions: number;
  createdBy: { id: string; name: string } | null;
  createdAt: string;
}

/** One learner of a deck, for the admin's "who studied this" list. */
export interface DeckLearnerDto {
  user: { id: string; name: string; email: string; avatarUrl: string | null };
  /** Study sessions (a 30-minute gap starts a new one). */
  sessions: number;
  /** Answers given in total. */
  answers: number;
  seen: number;
  ok: number;
  bad: number;
  firstAt: string;
  lastAt: string;
}

export interface AdminDeckDetailDto extends AdminDeckDto {
  source: string;
}

/* ───────── Learner activity inside a deck (for admins to tune decks) ───────── */

export const DECK_EVENT_KINDS = ['answer', 'confidence', 'setting', 'mode', 'filter', 'auto', 'exam', 'reset', 'reset_undo'] as const;
export type DeckEventKind = (typeof DECK_EVENT_KINDS)[number];

export const deckEventSchema = z.object({
  kind: z.enum(DECK_EVENT_KINDS),
  /** Small, flat facts: question id, right or wrong, milliseconds, setting key and value… */
  detail: z.record(z.string().max(24), z.union([z.string().max(80), z.number(), z.boolean(), z.null()])).refine((d) => Object.keys(d).length <= 12, 'Quá nhiều trường.'),
  /** When it happened on the device, ms since epoch; the server keeps its own clock within a day. */
  at: z.number().int().optional(),
});
/** Each event is checked on its own by the server, so one odd event never costs the others in the batch. */
export const deckEventsBodySchema = z.object({ events: z.array(z.unknown()).min(1).max(60) });
export type DeckEventInput = z.infer<typeof deckEventSchema>;

export interface DeckEventDto {
  id: number;
  kind: DeckEventKind;
  detail: Record<string, string | number | boolean | null>;
  at: string;
  user: { id: string; name: string; email: string };
}

export interface DeckInsightsDto {
  days: number;
  learners: number;
  answers: number;
  accuracy: number | null;
  /** Median seconds spent on an answer. */
  medianSec: number | null;
  modes: Array<{ mode: string; count: number }>;
  /** Each learner's latest value for every setting they changed. */
  settings: Array<{ key: string; value: string; users: number }>;
  hardest: Array<{ q: string; answers: number; wrong: number; avgSec: number | null }>;
  slowest: Array<{ q: string; answers: number; avgSec: number }>;
}

export const CERTIFICATE_KINDS = ['completion', 'expert'] as const;
export type CertificateKind = (typeof CERTIFICATE_KINDS)[number];
export interface CertificateDto {
  id: string;
  kind: CertificateKind;
  code: string;
  holderName: string;
  subjectCode: string;
  subjectName: string;
  deckId: string | null;
  deckTitle: string;
  questionCount: number;
  chapterCount: number;
  /** Subject total score (expert certificate only). */
  score10: number | null;
  issuedAt: string;
}

/** One subject on a learner's ribbon rack: the best certificate held for it. */
export interface RibbonDto {
  subjectCode: string;
  subjectName: string;
  /** When the completion certificate was issued. */
  completionAt: string | null;
  /** When the expert certificate was issued, if any. */
  expertAt: string | null;
  /** 1–5 on expert ribbons (from the subject total), 0 otherwise. */
  stars: number;
}

/** Stars on the expert certificate: 5–6 one star … 9–10 five stars. */
export const certStars = (score: number | null | undefined) =>
  score == null ? 0 : score >= 9 ? 5 : score >= 8 ? 4 : score >= 7 ? 3 : score >= 6 ? 2 : 1;


/* ───────── Study settings, kept per account ───────── */

/** PE answer box font size: 12-28 px, step 1, default 15 (the size the box used before it was adjustable). */
export const PE_FONT_MIN = 12;
export const PE_FONT_MAX = 28;
export const PE_FONT_DEFAULT = 15;
export const clampPeFont = (v: number) => (Number.isFinite(v) ? Math.min(PE_FONT_MAX, Math.max(PE_FONT_MIN, Math.round(v))) : PE_FONT_DEFAULT);

/**
 * The learner's study settings as stored on the server. `at` is when they were
 * last changed on a device (ms since epoch): the newest copy wins. Only these keys are accepted.
 */
export const studySettingsSchema = z
  .object({
    tips: z.boolean(),
    sim: z.boolean(),
    shuf: z.boolean(),
    auto: z.boolean(),
    autoDelay: z.number().min(0.5).max(10),
    autoBad: z.boolean(),
    autoBadDelay: z.number().min(0.5).max(10),
    sound: z.boolean(),
    srs: z.boolean(),
    look: z.enum(['classic', 'minimal']),
    /** Let the learner retry a wrong answer before the right one is shown. */
    retry: z.boolean().default(false),
    /** Hold the left mouse button on the question card for half a second: left half = previous, right half = next. */
    holdNav: z.boolean().default(true),
    /** Focus mode: the practice card sits on a dark stage, lit by the colours of its tags and answer. */
    focus: z.boolean().default(false),
    /** Flip cards: turn the card over by itself after a chosen number of seconds. */
    autoFlip: z.boolean().default(false),
    autoFlipDelay: z.number().min(1).max(30).default(5),
    /** PE written questions: the paper on the left, the question and the answer box on the right, like the EOS exam room. */
    eos: z.boolean().default(false),
    /** Flip cards: which side faces up first, the question (default) or the answer. */
    flipFront: z.enum(['q', 'a']).default('q'),
    /** Sound volume, 0–1 (the master switch is `sound`). */
    soundVolume: z.number().min(0).max(1).default(0.7),
    /** PE answer box font size in px; older payloads without it get the default, out-of-range values are clamped. */
    peFontSize: z.number().default(PE_FONT_DEFAULT).transform(clampPeFont),
    /** Each sound on its own: right, wrong, card flip, bookmark, key tick (PE answer), session finished, certificate. */
    sndOk: z.boolean().default(true),
    sndBad: z.boolean().default(true),
    sndFlip: z.boolean().default(true),
    sndMark: z.boolean().default(true),
    sndKey: z.boolean().default(false),
    sndFinish: z.boolean().default(true),
    sndCert: z.boolean().default(true),
    at: z.number().int().min(0),
  })
  .strict();
export type StudySettingsDto = z.infer<typeof studySettingsSchema>;
