import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { TRANSCRIPT_KEEP_HOURS, TRANSCRIPT_LIMITS, transcriptTarget, type TranscriptCreateInput, type TranscriptDto, type TranscriptLang, type TranscriptLine, type TranscriptSummaryDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { transcripts } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { translate } from '../translate/translate.service.js';

type Row = typeof transcripts.$inferSelect;

/** Only the owner's own, and only until it expires: past that it is gone even if the sweep has not run yet. */
const live = (userId: string) => and(eq(transcripts.userId, userId), gt(transcripts.expiresAt, new Date()));

const summary = (r: Omit<Row, 'lines' | 'userId'> & { preview: string | null }): TranscriptSummaryDto => ({
  id: r.id,
  title: r.title,
  seconds: r.seconds,
  lang: r.lang as TranscriptLang,
  preview: r.preview ?? '',
  translated: r.translated,
  createdAt: r.createdAt.toISOString(),
  expiresAt: r.expiresAt.toISOString(),
});
const full = (r: Row): TranscriptDto => ({ ...summary({ ...r, preview: r.lines[0]?.t ?? '' }), lines: r.lines });

export async function list(userId: string): Promise<TranscriptSummaryDto[]> {
  const rows = await db
    .select({
      id: transcripts.id,
      title: transcripts.title,
      seconds: transcripts.seconds,
      lang: transcripts.lang,
      translated: transcripts.translated,
      createdAt: transcripts.createdAt,
      expiresAt: transcripts.expiresAt,
      preview: sql<string | null>`left(concat_ws(' ', ${transcripts.lines}->0->>'t', ${transcripts.lines}->1->>'t', ${transcripts.lines}->2->>'t'), 160)`,
    })
    .from(transcripts)
    .where(live(userId))
    .orderBy(desc(transcripts.createdAt));
  return rows.map(summary);
}

async function rowOf(userId: string, id: string): Promise<Row> {
  const [row] = await db.select().from(transcripts).where(and(eq(transcripts.id, id), live(userId)));
  if (!row) throw ApiError.notFound('Bản lời thoại này không còn. Mỗi bản tự xoá sau 1 ngày.');
  return row;
}
export const get = async (userId: string, id: string) => full(await rowOf(userId, id));

export async function create(userId: string, input: TranscriptCreateInput) {
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(transcripts).where(live(userId));
  if ((n?.n ?? 0) >= TRANSCRIPT_LIMITS.saved) throw new ApiError(409, 'TOO_MANY', `Bạn đang có ${TRANSCRIPT_LIMITS.saved} bản lời thoại. Xoá bớt rồi lưu lại.`);
  const expiresAt = new Date(Date.now() + TRANSCRIPT_KEEP_HOURS * 3_600_000);
  const [row] = await db
    .insert(transcripts)
    .values({ userId, title: input.title, seconds: input.seconds, lang: input.lang, lines: input.lines, expiresAt })
    .returning({ id: transcripts.id, createdAt: transcripts.createdAt, expiresAt: transcripts.expiresAt });
  // No text in the answer: the idempotency ledger keeps answers for a day of its own.
  return { id: row!.id, createdAt: row!.createdAt.toISOString(), expiresAt: row!.expiresAt.toISOString() };
}

/** Deleted for good, at once. */
export async function remove(userId: string, id: string) {
  const gone = await db.delete(transcripts).where(and(eq(transcripts.id, id), eq(transcripts.userId, userId))).returning({ id: transcripts.id });
  if (!gone.length) throw ApiError.notFound('Bản lời thoại này đã được xoá.');
}

/** The translator takes about this much at a time; a request does a few in parallel to stay well under the time limit. */
const BLOCK_CHARS = 1400;
const BLOCKS = 4;

/** Translates lines together (so each has its neighbours for context); one by one when the line breaks do not come back intact. */
async function translateLines(texts: string[], to: TranscriptLang): Promise<string[]> {
  const out = (await translate(texts.join('\n'), to)).text.split('\n').map((x) => x.trim());
  if (out.length === texts.length && out.every(Boolean)) return out;
  return Promise.all(texts.map(async (t) => (await translate(t, to)).text.trim()));
}

/** Translates the next lines that have none yet. The browser asks again until `left` is 0. */
export async function translateNext(userId: string, id: string): Promise<{ from: number; lines: TranscriptLine[]; left: number }> {
  const row = await rowOf(userId, id);
  const lines = row.lines;
  const from = lines.findIndex((l) => l.v === undefined);
  if (from < 0) return { from: 0, lines: [], left: 0 };
  const blocks: { at: number; texts: string[] }[] = [];
  let size = Infinity;
  let i = from;
  for (; i < lines.length; i++) {
    const t = lines[i]!.t.replace(/\s*\n\s*/g, ' ');
    if (size + t.length > BLOCK_CHARS) {
      if (blocks.length === BLOCKS) break;
      blocks.push({ at: i, texts: [] });
      size = 0;
    }
    blocks[blocks.length - 1]!.texts.push(t);
    size += t.length + 1;
  }
  let done: string[][];
  try {
    done = await Promise.all(blocks.map((b) => translateLines(b.texts, transcriptTarget(row.lang as TranscriptLang))));
  } catch {
    throw new ApiError(502, 'TRANSLATE_UNAVAILABLE', 'Chưa dịch được lúc này. Lời thoại gốc vẫn còn, bạn thử dịch lại sau.');
  }
  blocks.forEach((b, k) => done[k]!.forEach((v, j) => (lines[b.at + j]!.v = v)));
  const left = lines.length - i;
  // Only if it is still there: someone may have deleted it meanwhile, and it must not come back.
  await db.update(transcripts).set({ lines, translated: left === 0 }).where(and(eq(transcripts.id, id), live(userId)));
  return { from, lines: lines.slice(from, i), left };
}
