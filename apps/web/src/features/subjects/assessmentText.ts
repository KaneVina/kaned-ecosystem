export interface TextPart {
  name: string;
  weight: number;
}

const num = (t: string) => Number(t.replace(',', '.'));
const clean = (t: string) => t.replace(/^[\s,.;·+&-]+|[\s,.;·+&:=-]+$/g, '').trim();
const whole = (parts: TextPart[]) => parts.length >= 2 && Math.abs(parts.reduce((n, p) => n + p.weight, 0) - 100) < 1;

/**
 * How a subject is assessed, as typed or pasted by an admin, read back as rows of name and weight:
 * "Bài tập (Assignment): 20% Thi thực hành: 25% …", "TE = 50% PE = 50%", "Workshop 10% · Final exam 30%", "50% TE, 50% PE".
 * Null when it is not such a list.
 */
export function parseAssessmentText(text: string): TextPart[] | null {
  const marked = [...text.matchAll(/([^:=%\n;·|]+?)\s*[:：=-]\s*(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => ({ name: clean(m[1]!), weight: num(m[2]!) })).filter((p) => p.name);
  if (marked.length >= 2) return marked;
  const lines = text
    .split(/[·;\n|]+/)
    .map((x) => /^\s*(.+?)\s+(\d+(?:[.,]\d+)?)\s*%\s*$/.exec(x))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .map((m) => ({ name: clean(m[1]!), weight: num(m[2]!) }));
  if (lines.length >= 2) return lines;
  // Nothing between the parts to go by: trust the reading only when it adds up to the whole score.
  const after = [...text.matchAll(/([^\d%][^%]*?)\s*(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => ({ name: clean(m[1]!), weight: num(m[2]!) })).filter((p) => p.name);
  const before = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%\s*([^\d%]+)/g)].map((m) => ({ name: clean(m[2]!), weight: num(m[1]!) })).filter((p) => p.name);
  const startsWithNumber = /^\s*\d/.test(text);
  for (const parts of startsWithNumber ? [before, after] : [after, before]) if (whole(parts)) return parts;
  return null;
}

const MEANING: [RegExp, string][] = [
  [/^(TE|theory exam)$/i, 'Thi lý thuyết'],
  [/^(PE|practical exam)$/i, 'Thi thực hành'],
  [/^(FE|final exam)$/i, 'Thi cuối kỳ'],
  [/^(PT|progress tests?)$/i, 'Kiểm tra trong kỳ'],
];
/** What a school abbreviation stands for; null when the name already says it. */
export const partMeaning = (name: string) => MEANING.find(([re]) => re.test(name.trim()))?.[1] ?? null;
/** The exams at the end, against what is earned during the term. */
export const isFinalPart = (name: string) => /final|cuối kỳ|\b(FE|PE|TE)\b|(practical|theory) exam/i.test(name);
