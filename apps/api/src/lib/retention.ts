import { lt } from 'drizzle-orm';
import { db } from '../db/index.js';
import { kagitGuides, meetEvents, votes } from '../db/schema.js';

/*
 * What the tools keep on the server, and for how long (hard delete, nothing kept after):
 *  - KaGit guides: 3 days, like the other tools (PDF and Chuyển đổi ảnh keep nothing on the server; Trích dẫn and
 *    Bảng trắng keep their work in the browser, which drops it after 3 days too: lib/toolStore.ts in the web app).
 *  - Biểu quyết cộng đồng: 7 days from creation, with its voters, answers and history (cascade).
 */
export const TOOL_KEEP_DAYS = 3;
export const VOTE_KEEP_DAYS = 7;

const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

export async function sweepToolData() {
  const guides = await db.delete(kagitGuides).where(lt(kagitGuides.createdAt, ago(TOOL_KEEP_DAYS))).returning({ key: kagitGuides.key });
  const gone = await db.delete(votes).where(lt(votes.createdAt, ago(VOTE_KEEP_DAYS))).returning({ id: votes.id });
  const legacy = await db.delete(meetEvents).where(lt(meetEvents.createdAt, ago(VOTE_KEEP_DAYS))).returning({ id: meetEvents.id });
  return { kagitGuides: guides.length, votes: gone.length, meetEvents: legacy.length };
}
