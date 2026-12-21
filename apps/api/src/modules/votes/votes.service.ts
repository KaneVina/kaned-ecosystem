import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import {
  DEFAULT_VOTE_SETTINGS,
  VOTE_MAX_VOTERS,
  VOTE_PIN_LOCK_MIN,
  VOTE_PIN_TRIES,
  aggregateVote,
  checkAnswers,
  lockedEditProblem,
  redactResults,
  resultsFor,
  validMeetRange,
  voteCsv,
  voteNameKey,
  type VoteAnswers,
  type VoteDto,
  type VoteFinal,
  type VoteInputOut,
  type VoteManageDto,
  type VoteQuestion,
  type VoteResponseRow,
  type VoteRole,
  type VoteSettings,
  type VoteStateDto,
  type VoteSummaryDto,
  type voteFinalSchema,
} from '@kaned/shared';
import type { z } from 'zod';
import { db } from '../../db/index.js';
import { taskGroupMembers, taskGroups, users, voteActivity, voteClaims, voteResponses, voteVoters, votes } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { VOTE_KEEP_DAYS } from '../../lib/retention.js';
import { notify } from '../notifications/notifications.service.js';

type VoteRow = typeof votes.$inferSelect;
type VoterRow = typeof voteVoters.$inferSelect;
export interface Viewer {
  userId?: string;
  role?: string;
  token?: string;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const ABC = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newSlug = () => [...randomBytes(10)].map((b) => ABC[b % ABC.length]).join('');
const newToken = () => randomBytes(24).toString('base64url');
/** Same formula as "Hẹn họp nhóm", so PINs of copied meetings still work. */
const pinHash = (ownerId: string, pin: string) => sha(`meet-pin:${ownerId}:${pin}`);
const claimPinHash = (voteId: string, entryId: string, pin: string) => sha(`vote-claim:${voteId}:${entryId}:${pin}`);
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const settingsOf = (r: Pick<VoteRow, 'settings'>): VoteSettings => ({ ...DEFAULT_VOTE_SETTINGS, ...(r.settings ?? {}) });
const isLeader = (v: Pick<VoteRow, 'ownerId'>, viewer: Viewer) => Boolean(viewer.userId && (viewer.userId === v.ownerId || viewer.role === 'ADMIN'));
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/* ─────────────────────────── shared bits ─────────────────────────── */

async function log(voteId: string, kind: string, text: string) {
  await db.insert(voteActivity).values({ voteId, kind, text: text.slice(0, 300) });
}

async function bump(voteId: string) {
  await db.update(votes).set({ version: sql`${votes.version} + 1`, updatedAt: new Date() }).where(eq(votes.id, voteId));
}

async function communityOf(id: string | null) {
  if (!id) return null;
  const [g] = await db.select({ id: taskGroups.id, name: taskGroups.name }).from(taskGroups).where(eq(taskGroups.id, id)).limit(1);
  return g ?? null;
}

async function ownerNameOf(id: string) {
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, id)).limit(1);
  return u?.name ?? 'Người tạo';
}

/** A vote is deleted 7 days after it was made (lib/retention.ts): its deadline cannot be later than that. */
function checkLifetime(deadline: string | null | undefined, createdAt: Date) {
  const end = createdAt.getTime() + VOTE_KEEP_DAYS * 86_400_000;
  if (deadline && new Date(deadline).getTime() > end)
    throw ApiError.badRequest(`Biểu quyết tự xóa sau ${VOTE_KEEP_DAYS} ngày kể từ khi tạo, nên hạn chót phải trước đó.`, { deadline: `Chọn trước ${new Date(end).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}` });
}

/** A vote past its deadline is closed the moment anyone looks at it (and by the background job). */
async function closeIfDue(v: VoteRow): Promise<VoteRow> {
  if (v.status !== 'open' || !v.deadline || v.deadline.getTime() > Date.now()) return v;
  const [row] = await db
    .update(votes)
    .set({ status: 'closed', closedAt: v.deadline, version: sql`${votes.version} + 1` })
    .where(and(eq(votes.id, v.id), eq(votes.status, 'open')))
    .returning();
  if (row) {
    await log(v.id, 'close', 'Tự đóng khi hết hạn');
    await notifyClosed(row);
    return row;
  }
  const [fresh] = await db.select().from(votes).where(eq(votes.id, v.id)).limit(1);
  return fresh ?? v;
}

async function voteDto(v: VoteRow, voterCount?: number): Promise<VoteDto> {
  const n =
    voterCount ??
    Number((await db.select({ n: sql<number>`count(*)::int` }).from(voteResponses).where(eq(voteResponses.voteId, v.id)))[0]?.n ?? 0);
  return {
    id: v.id,
    slug: v.slug,
    title: v.title,
    description: v.description,
    status: v.status as VoteDto['status'],
    deadline: iso(v.deadline),
    closedAt: iso(v.closedAt),
    settings: settingsOf(v),
    questions: v.questions,
    community: await communityOf(v.communityId),
    communityId: v.communityId,
    ownerName: await ownerNameOf(v.ownerId),
    final: v.final ?? {},
    version: v.version,
    voters: n,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}

async function ownVote(id: string, viewer: Viewer): Promise<VoteRow> {
  const [v] = await db.select().from(votes).where(eq(votes.id, id)).limit(1);
  if (!v) throw ApiError.notFound('Không tìm thấy biểu quyết.');
  if (!isLeader(v, viewer)) throw ApiError.forbidden('Chỉ người tạo biểu quyết làm được việc này.');
  return v;
}

async function bySlug(slug: string): Promise<VoteRow> {
  const [v] = await db.select().from(votes).where(eq(votes.slug, slug)).limit(1);
  if (!v) throw ApiError.notFound('Biểu quyết không tồn tại hoặc đã bị xoá.');
  return closeIfDue(v);
}

/** The asker's identity in a vote: their browser token first, then their account. */
async function whoIs(v: VoteRow, viewer: Viewer): Promise<VoterRow | null> {
  if (viewer.token) {
    const [p] = await db.select().from(voteVoters).where(and(eq(voteVoters.voteId, v.id), eq(voteVoters.tokenHash, sha(viewer.token)))).limit(1);
    if (p) return p;
  }
  if (viewer.userId) {
    const [p] = await db.select().from(voteVoters).where(and(eq(voteVoters.voteId, v.id), eq(voteVoters.userId, viewer.userId))).limit(1);
    if (p) return p;
  }
  return null;
}

async function memberIds(communityId: string | null): Promise<Array<{ id: string; name: string }>> {
  if (!communityId) return [];
  return db
    .select({ id: users.id, name: users.name })
    .from(taskGroupMembers)
    .innerJoin(users, eq(users.id, taskGroupMembers.userId))
    .where(eq(taskGroupMembers.groupId, communityId))
    .orderBy(asc(users.name));
}

async function assertCommunity(userId: string, role: string | undefined, communityId: string | null | undefined) {
  if (!communityId) return null;
  if (role === 'ADMIN') {
    const g = await communityOf(communityId);
    if (!g) throw ApiError.badRequest('Nhóm không tồn tại.', { communityId: 'Chọn lại nhóm' });
    return communityId;
  }
  const [m] = await db
    .select({ g: taskGroupMembers.groupId })
    .from(taskGroupMembers)
    .where(and(eq(taskGroupMembers.groupId, communityId), eq(taskGroupMembers.userId, userId)))
    .limit(1);
  if (!m) throw ApiError.badRequest('Bạn không thuộc nhóm này.', { communityId: 'Chọn nhóm bạn tham gia' });
  return communityId;
}

/* ─────────────────────────── notifications ─────────────────────────── */

const linkOf = (v: Pick<VoteRow, 'slug'>) => `/m/${v.slug}`;

async function accountVoters(voteId: string, opts: { notVotedOnly?: boolean } = {}) {
  const rows = await db
    .select({ userId: voteVoters.userId, voted: voteResponses.voterId })
    .from(voteVoters)
    .leftJoin(voteResponses, eq(voteResponses.voterId, voteVoters.id))
    .where(and(eq(voteVoters.voteId, voteId), isNotNull(voteVoters.userId)));
  return rows.filter((r) => !opts.notVotedOnly || !r.voted).map((r) => r.userId!) as string[];
}

/** Everyone who may care: the creator, account holders who joined, and the community's members. */
async function audience(v: VoteRow, opts: { notVotedOnly?: boolean; withOwner?: boolean } = {}) {
  const ids = new Set<string>(await accountVoters(v.id, opts));
  if (v.communityId) {
    const members = await memberIds(v.communityId);
    if (opts.notVotedOnly) {
      const voted = new Set(
        (
          await db
            .select({ u: voteVoters.userId })
            .from(voteVoters)
            .innerJoin(voteResponses, eq(voteResponses.voterId, voteVoters.id))
            .where(and(eq(voteVoters.voteId, v.id), isNotNull(voteVoters.userId)))
        ).map((r) => r.u),
      );
      for (const m of members) if (!voted.has(m.id)) ids.add(m.id);
    } else for (const m of members) ids.add(m.id);
  }
  if (opts.withOwner) ids.add(v.ownerId);
  else ids.delete(v.ownerId);
  return [...ids];
}

async function notifyClosed(v: VoteRow) {
  const to = await audience(v, { withOwner: true });
  await notify(to, { kind: 'vote_closed', refId: v.id, title: `Biểu quyết đã đóng: ${v.title}`, body: 'Xem kết quả cuối cùng.', link: linkOf(v) });
}

/**
 * Background job (every few minutes): closes votes past their deadline and, once, warns people who have not
 * voted (and the creator) when less than 24 hours are left.
 */
export async function tick() {
  const due = await db.select().from(votes).where(and(eq(votes.status, 'open'), isNotNull(votes.deadline), lte(votes.deadline, new Date())));
  for (const v of due) await closeIfDue(v);
  const soon = await db
    .select()
    .from(votes)
    .where(and(eq(votes.status, 'open'), isNull(votes.reminded24hAt), isNotNull(votes.deadline), lte(votes.deadline, new Date(Date.now() + 24 * 3600_000))));
  for (const v of soon) {
    const [claimed] = await db.update(votes).set({ reminded24hAt: new Date() }).where(and(eq(votes.id, v.id), isNull(votes.reminded24hAt))).returning({ id: votes.id });
    if (!claimed) continue;
    const to = await audience(v, { notVotedOnly: true });
    await notify(to, { kind: 'vote_24h', refId: v.id, title: `Còn chưa đầy 24 giờ: ${v.title}`, body: 'Bạn chưa bình chọn.', link: linkOf(v) });
    await notify([v.ownerId], { kind: 'vote_24h', refId: v.id, title: `Biểu quyết sắp hết hạn: ${v.title}`, body: 'Còn chưa đầy 24 giờ.', link: linkOf(v) });
  }
}

/* ─────────────────────────── the creator ─────────────────────────── */

function cleanInput(input: VoteInputOut) {
  // A meeting question's blocked cells must fall inside its grid.
  return input.questions.map((q) => (q.type === 'meet' && q.meet ? { ...q, meet: { ...q.meet, blocked: Object.fromEntries(Object.entries(q.meet.blocked ?? {}).filter(([d]) => q.meet!.days.some((x) => x.key === d))) } } : q));
}

export async function create(viewer: Viewer, input: VoteInputOut): Promise<VoteDto> {
  const userId = viewer.userId!;
  const communityId = await assertCommunity(userId, viewer.role, input.communityId);
  if (input.deadline && new Date(input.deadline).getTime() <= Date.now()) throw ApiError.badRequest('Hạn chót phải ở tương lai.', { deadline: 'Chọn thời điểm sau bây giờ' });
  checkLifetime(input.deadline, new Date());
  for (let tries = 0; tries < 5; tries++) {
    try {
      const [row] = await db
        .insert(votes)
        .values({
          slug: newSlug(),
          ownerId: userId,
          communityId,
          title: input.title,
          description: input.description ?? '',
          questions: cleanInput(input),
          settings: input.settings,
          status: input.status,
          deadline: input.deadline ? new Date(input.deadline) : null,
        })
        .returning();
      await log(row!.id, 'create', input.status === 'draft' ? 'Tạo bản nháp' : 'Tạo và mở biểu quyết');
      if (row!.status === 'open') await announce(row!);
      return voteDto(row!, 0);
    } catch (e) {
      if (!/votes_slug_idx/.test(String((e as Error).message))) throw e;
    }
  }
  throw ApiError.conflict('Không tạo được đường dẫn, thử lại.');
}

/** A vote opened in a community: its members hear about it. */
async function announce(v: VoteRow) {
  if (!v.communityId) return;
  const to = (await memberIds(v.communityId)).map((m) => m.id).filter((id) => id !== v.ownerId);
  await notify(to, { kind: 'vote_new', refId: v.id, title: `Biểu quyết mới: ${v.title}`, body: 'Mời bạn bình chọn.', link: linkOf(v) });
}

export async function getForEdit(id: string, viewer: Viewer) {
  const v = await ownVote(id, viewer);
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(voteResponses).where(eq(voteResponses.voteId, v.id))) as [{ n: number }];
  return { vote: await voteDto(v, Number(n)), locked: Number(n) > 0 };
}

export async function update(id: string, viewer: Viewer, input: VoteInputOut): Promise<VoteDto> {
  const v = await ownVote(id, viewer);
  const communityId = input.communityId === v.communityId ? v.communityId : await assertCommunity(viewer.userId!, viewer.role, input.communityId);
  const questions = cleanInput(input);
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(voteResponses).where(eq(voteResponses.voteId, v.id))) as [{ n: number }];
  if (Number(n) > 0) {
    const problem = lockedEditProblem({ questions: v.questions, settings: settingsOf(v) }, { questions, settings: input.settings });
    if (problem) throw ApiError.conflict(problem);
  }
  if (input.deadline && input.deadline !== iso(v.deadline) && new Date(input.deadline).getTime() <= Date.now()) throw ApiError.badRequest('Hạn chót phải ở tương lai.', { deadline: 'Chọn thời điểm sau bây giờ' });
  checkLifetime(input.deadline, v.createdAt);
  // Drafts open with "Đăng"; an open or closed vote keeps its status (closing has its own button).
  const status = v.status === 'draft' ? input.status : v.status;
  // A confirmed time that no longer fits the grid is dropped.
  const final = Object.fromEntries(
    Object.entries(v.final ?? {}).filter(([qid, f]) => {
      const q = questions.find((x) => x.id === qid);
      return q?.meet && validMeetRange(q.meet, f.day, f.start, f.end);
    }),
  );
  const [row] = await db
    .update(votes)
    .set({
      title: input.title,
      description: input.description ?? '',
      questions,
      settings: input.settings,
      communityId,
      deadline: input.deadline ? new Date(input.deadline) : null,
      // A new deadline warns again.
      ...(iso(v.deadline) !== (input.deadline ? new Date(input.deadline).toISOString() : null) ? { reminded24hAt: null } : {}),
      status,
      final,
      version: sql`${votes.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(votes.id, v.id))
    .returning();
  await log(v.id, 'edit', 'Sửa biểu quyết');
  if (v.status === 'draft' && status === 'open') {
    await log(v.id, 'open', 'Mở biểu quyết');
    await announce(row!);
  }
  return voteDto(row!, Number(n));
}

export async function remove(id: string, viewer: Viewer) {
  const v = await ownVote(id, viewer);
  await db.delete(votes).where(eq(votes.id, v.id));
  return { ok: true };
}

export async function duplicate(id: string, viewer: Viewer): Promise<VoteDto> {
  const v = await ownVote(id, viewer);
  return create(viewer, {
    title: `${v.title.slice(0, 190)} (bản sao)`,
    description: v.description,
    questions: v.questions.map((q) => ({ ...q, choices: q.choices?.filter((c) => !c.byVoter) })),
    settings: settingsOf(v),
    deadline: null,
    communityId: v.communityId,
    status: 'draft',
  });
}

export async function close(id: string, viewer: Viewer) {
  const v = await ownVote(id, viewer);
  if (v.status === 'closed') return { ok: true };
  if (v.status === 'draft') throw ApiError.badRequest('Bản nháp chưa mở nên không cần đóng.');
  const [row] = await db
    .update(votes)
    .set({ status: 'closed', closedAt: new Date(), version: sql`${votes.version} + 1`, updatedAt: new Date() })
    .where(and(eq(votes.id, v.id), eq(votes.status, 'open')))
    .returning();
  if (row) {
    await log(v.id, 'close', 'Đóng biểu quyết');
    await notifyClosed(row);
  }
  return { ok: true };
}

export async function reopen(id: string, viewer: Viewer, deadline?: string | null) {
  const v = await ownVote(id, viewer);
  if (v.status !== 'closed') return { ok: true };
  const next = deadline ? new Date(deadline) : v.deadline && v.deadline.getTime() > Date.now() ? v.deadline : null;
  if (next && next.getTime() <= Date.now()) throw ApiError.badRequest('Hạn chót phải ở tương lai.');
  await db
    .update(votes)
    .set({ status: 'open', closedAt: null, deadline: next, reminded24hAt: null, version: sql`${votes.version} + 1`, updatedAt: new Date() })
    .where(eq(votes.id, v.id));
  await log(v.id, 'open', 'Mở lại biểu quyết');
  return { ok: true };
}

export async function confirmTime(id: string, viewer: Viewer, body: z.output<typeof voteFinalSchema>) {
  const v = await ownVote(id, viewer);
  const q = v.questions.find((x) => x.id === body.questionId);
  if (!q || q.type !== 'meet' || !q.meet) throw ApiError.badRequest('Câu hỏi này không phải chọn thời gian họp.');
  if (!validMeetRange(q.meet, body.day, body.start, body.end)) throw ApiError.badRequest('Khung giờ này không nằm trong lịch của câu hỏi.');
  const by = await ownerNameOf(viewer.userId!);
  const final: VoteFinal = { day: body.day, start: body.start, end: body.end, note: body.note ?? '', at: Date.now(), by };
  await db
    .update(votes)
    .set({ final: sql`${votes.final} || ${JSON.stringify({ [q.id]: final })}::jsonb`, version: sql`${votes.version} + 1`, updatedAt: new Date() })
    .where(eq(votes.id, v.id));
  await log(v.id, 'final', `${by} chốt giờ họp`);
  const to = await audience(v);
  await notify(to, { kind: 'vote_time', refId: v.id, title: `Đã chốt giờ họp: ${v.title}`, body: body.note || 'Xem giờ họp và thêm vào lịch.', link: linkOf(v) });
  return { ok: true };
}

export async function unconfirmTime(id: string, viewer: Viewer, questionId: string) {
  const v = await ownVote(id, viewer);
  await db
    .update(votes)
    .set({ final: sql`${votes.final} - ${questionId}::text`, version: sql`${votes.version} + 1`, updatedAt: new Date() })
    .where(eq(votes.id, v.id));
  await log(v.id, 'final', 'Bỏ giờ họp đã chốt');
  return { ok: true };
}

export async function releaseClaim(id: string, viewer: Viewer, questionId: string, entryId: string) {
  const v = await ownVote(id, viewer);
  await db.delete(voteClaims).where(and(eq(voteClaims.voteId, v.id), eq(voteClaims.questionId, questionId), eq(voteClaims.entryId, entryId)));
  await log(v.id, 'claim', 'Người tạo nhả một tên trong danh sách');
  await bump(v.id);
  return { ok: true };
}

export async function removeVoter(id: string, viewer: Viewer, voterId: string) {
  const v = await ownVote(id, viewer);
  await db.delete(voteVoters).where(and(eq(voteVoters.id, voterId), eq(voteVoters.voteId, v.id)));
  await log(v.id, 'remove', 'Người tạo xoá một người bình chọn');
  await bump(v.id);
  return { ok: true };
}

/** "Nhắc": notifies community members and joined accounts who have not voted. At most every 30 minutes. */
export async function remind(id: string, viewer: Viewer) {
  const v = await ownVote(id, viewer);
  if (v.status !== 'open') throw ApiError.badRequest('Biểu quyết không còn mở.');
  if (v.lastRemindAt && Date.now() - v.lastRemindAt.getTime() < 30 * 60_000) {
    const wait = Math.ceil((30 * 60_000 - (Date.now() - v.lastRemindAt.getTime())) / 60_000);
    throw new ApiError(429, 'RATE_LIMITED', `Bạn vừa nhắc rồi. Thử lại sau ${wait} phút.`);
  }
  const [claimed] = await db
    .update(votes)
    .set({ lastRemindAt: new Date() })
    .where(and(eq(votes.id, v.id), or(isNull(votes.lastRemindAt), lt(votes.lastRemindAt, new Date(Date.now() - 30 * 60_000)))))
    .returning({ id: votes.id });
  if (!claimed) throw new ApiError(429, 'RATE_LIMITED', 'Bạn vừa nhắc rồi.');
  const to = await audience(v, { notVotedOnly: true });
  await notify(to, { kind: 'vote_remind', refId: v.id, title: `Nhắc bình chọn: ${v.title}`, body: `${await ownerNameOf(v.ownerId)} nhắc bạn bình chọn.`, link: linkOf(v) });
  await log(v.id, 'remind', `Nhắc ${to.length} người chưa bình chọn`);
  return { sent: to.length };
}

async function responseRows(v: VoteRow): Promise<VoteResponseRow[]> {
  const rows = await db
    .select({ voterId: voteResponses.voterId, answers: voteResponses.answers, at: voteResponses.updatedAt, name: voteVoters.name })
    .from(voteResponses)
    .innerJoin(voteVoters, eq(voteVoters.id, voteResponses.voterId))
    .where(eq(voteResponses.voteId, v.id))
    .orderBy(asc(voteResponses.createdAt));
  return rows.map((r) => ({ voterId: r.voterId, name: r.name, answers: r.answers, at: r.at.getTime() }));
}

export async function exportCsv(id: string, viewer: Viewer) {
  const v = await ownVote(id, viewer);
  return { name: `bieu-quyet-${v.slug}.csv`, body: voteCsv(v.questions, await responseRows(v), settingsOf(v).anonymous) };
}

async function manageOf(v: VoteRow, rows: VoteResponseRow[]): Promise<VoteManageDto> {
  const s = settingsOf(v);
  const voters = await db.select().from(voteVoters).where(eq(voteVoters.voteId, v.id)).orderBy(asc(voteVoters.createdAt));
  const respondedAt = new Map(rows.map((r) => [r.voterId, r.at]));
  const voted = voters
    .filter((p) => respondedAt.has(p.id))
    // Anonymous: the list of who voted is sorted by name, not by time, so it cannot be matched with results.
    .map((p) => ({ id: p.id, name: p.name, at: s.anonymous ? null : (respondedAt.get(p.id) ?? null), account: Boolean(p.userId) }))
    .sort((a, b) => (s.anonymous ? a.name.localeCompare(b.name) : (a.at ?? 0) - (b.at ?? 0)));
  const notVoted: VoteManageDto['notVoted'] = [];
  const votedUsers = new Set(voters.filter((p) => respondedAt.has(p.id) && p.userId).map((p) => p.userId));
  const votedKeys = new Set(voters.filter((p) => respondedAt.has(p.id)).map((p) => p.nameKey));
  for (const m of await memberIds(v.communityId)) if (!votedUsers.has(m.id)) notVoted.push({ id: m.id, name: m.name, account: true });
  const claims = await db.select().from(voteClaims).where(eq(voteClaims.voteId, v.id));
  const who = v.questions.find((q) => q.type === 'who');
  if (who && !v.communityId) {
    const claimedBy = new Map(claims.filter((c) => c.questionId === who.id).map((c) => [c.entryId, c.voterId]));
    for (const n of who.names ?? []) {
      const by = claimedBy.get(n.id);
      if (!(by && respondedAt.has(by)) && !votedKeys.has(voteNameKey(n.label))) notVoted.push({ id: n.id, name: n.label, account: false });
    }
  }
  // Joined but not answered yet.
  for (const p of voters) if (!respondedAt.has(p.id) && !(p.userId && notVoted.some((x) => x.id === p.userId))) notVoted.push({ id: p.id, name: p.name, account: Boolean(p.userId) });
  const voterName = new Map(voters.map((p) => [p.id, p.name]));
  const timeline = await db.select().from(voteActivity).where(eq(voteActivity.voteId, v.id)).orderBy(desc(voteActivity.createdAt)).limit(80);
  const expected = v.communityId ? (await memberIds(v.communityId)).length : who ? (who.names?.length ?? 0) || null : null;
  return {
    expected,
    voted,
    notVoted,
    answers: s.anonymous ? [] : rows.map((r) => ({ voterId: r.voterId, name: r.name, at: r.at, answers: r.answers })),
    claims: claims.map((c) => ({ questionId: c.questionId, entryId: c.entryId, voterName: s.anonymous ? null : (voterName.get(c.voterId) ?? null) })),
    timeline: timeline.map((t) => ({ at: t.createdAt.getTime(), kind: t.kind, text: s.anonymous && t.kind === 'vote' ? 'Có người bình chọn' : t.text })),
    lastRemindAt: v.lastRemindAt?.getTime() ?? null,
  };
}

/** Lists for "Biểu quyết của tôi": what I created, what I answered, and what my groups asked. */
export async function listFor(viewer: Viewer): Promise<{ mine: VoteSummaryDto[]; joined: VoteSummaryDto[]; community: VoteSummaryDto[] }> {
  const userId = viewer.userId!;
  // Close anything overdue first so the chips are right.
  await tick().catch(() => undefined);
  const groupIds = (await db.select({ g: taskGroupMembers.groupId }).from(taskGroupMembers).where(eq(taskGroupMembers.userId, userId))).map((r) => r.g);
  const joinedIds = (await db.select({ v: voteVoters.voteId }).from(voteVoters).where(eq(voteVoters.userId, userId))).map((r) => r.v);
  const rows = await db
    .select()
    .from(votes)
    .where(
      or(
        eq(votes.ownerId, userId),
        joinedIds.length ? inArray(votes.id, joinedIds) : sql`false`,
        groupIds.length ? and(inArray(votes.communityId, groupIds), sql`${votes.status} <> 'draft'`) : sql`false`,
      ),
    )
    .orderBy(desc(votes.updatedAt))
    .limit(300);
  if (!rows.length) return { mine: [], joined: [], community: [] };
  const ids = rows.map((r) => r.id);
  const counts = await db
    .select({ v: voteResponses.voteId, n: sql<number>`count(*)::int` })
    .from(voteResponses)
    .where(inArray(voteResponses.voteId, ids))
    .groupBy(voteResponses.voteId);
  const countBy = new Map(counts.map((c) => [c.v, Number(c.n)]));
  const mineVoted = new Set(
    (
      await db
        .select({ v: voteVoters.voteId })
        .from(voteVoters)
        .innerJoin(voteResponses, eq(voteResponses.voterId, voteVoters.id))
        .where(and(eq(voteVoters.userId, userId), inArray(voteVoters.voteId, ids)))
    ).map((r) => r.v),
  );
  const groups = new Map<string, { id: string; name: string; size: number }>();
  const gids = [...new Set(rows.map((r) => r.communityId).filter((x): x is string => Boolean(x)))];
  if (gids.length) {
    const gs = await db
      .select({ id: taskGroups.id, name: taskGroups.name, size: sql<number>`(select count(*)::int from task_group_members m where m.group_id = ${taskGroups.id})` })
      .from(taskGroups)
      .where(inArray(taskGroups.id, gids));
    for (const g of gs) groups.set(g.id, { id: g.id, name: g.name, size: Number(g.size) });
  }
  const owners = new Map((await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [...new Set(rows.map((r) => r.ownerId))]))).map((u) => [u.id, u.name]));
  const dto = (r: VoteRow): VoteSummaryDto => {
    const g = r.communityId ? groups.get(r.communityId) : undefined;
    const who = r.questions.find((q) => q.type === 'who');
    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      status: r.status as VoteSummaryDto['status'],
      deadline: iso(r.deadline),
      pinned: settingsOf(r).pinned,
      anonymous: settingsOf(r).anonymous,
      community: g ? { id: g.id, name: g.name } : null,
      ownerName: owners.get(r.ownerId) ?? '',
      isOwner: r.ownerId === userId,
      questions: r.questions.length,
      hasMeet: r.questions.some((q) => q.type === 'meet'),
      voters: countBy.get(r.id) ?? 0,
      expected: g ? g.size : who ? (who.names?.length ?? null) : null,
      voted: mineVoted.has(r.id),
      confirmed: Object.keys(r.final ?? {}).length > 0,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  };
  const pinnedFirst = (a: VoteSummaryDto, b: VoteSummaryDto) => Number(b.pinned) - Number(a.pinned);
  const joinedSet = new Set(joinedIds);
  const all = rows.map(dto);
  return {
    mine: all.filter((d) => d.isOwner).sort(pinnedFirst),
    joined: all.filter((d) => !d.isOwner && joinedSet.has(d.id)).sort(pinnedFirst),
    community: all.filter((d) => !d.isOwner && d.community && d.status !== 'draft').sort(pinnedFirst),
  };
}

/* ─────────────────────────── everyone with the link ─────────────────────────── */

async function stateOf(v: VoteRow, viewer: Viewer, me: VoterRow | null): Promise<VoteStateDto> {
  const role: VoteRole = isLeader(v, viewer) ? 'leader' : 'member';
  // A draft is only for its creator.
  if (v.status === 'draft' && role !== 'leader') throw ApiError.notFound('Biểu quyết chưa được mở.');
  const s = settingsOf(v);
  const rows = await responseRows(v);
  const mineRow = me ? rows.find((r) => r.voterId === me.id) : undefined;
  const see = resultsFor(role, s, Boolean(mineRow));
  const results = see.results ? redactResults(aggregateVote(v.questions, rows, { withNames: see.names }), role, s) : null;
  const claims = await db.select().from(voteClaims).where(eq(voteClaims.voteId, v.id));
  const taken: Record<string, string[]> = {};
  const mine: Record<string, string> = {};
  for (const c of claims) {
    (taken[c.questionId] ??= []).push(c.entryId);
    if (me && c.voterId === me.id) mine[c.questionId] = c.entryId;
  }
  return {
    vote: await voteDto(v, rows.length),
    role,
    me: me ? { id: me.id, name: me.name, hasPin: Boolean(me.pinHash), account: Boolean(me.userId) } : null,
    myAnswers: mineRow?.answers ?? null,
    myAt: mineRow?.at ?? null,
    taken,
    mine,
    results,
    resultsHidden: see.results ? null : s.showResults ? 'not-voted' : 'creator-only',
    manage: role === 'leader' ? await manageOf(v, rows) : null,
  };
}

export async function publicState(slug: string, viewer: Viewer) {
  const v = await bySlug(slug);
  return stateOf(v, viewer, await whoIs(v, viewer));
}

export async function poll(slug: string, version: number, viewer: Viewer) {
  const [row] = await db.select().from(votes).where(eq(votes.slug, slug)).limit(1);
  if (!row) throw ApiError.notFound('Biểu quyết không tồn tại hoặc đã bị xoá.');
  const v = await closeIfDue(row);
  if (v.version === version) return { changed: false as const, v: v.version };
  return { changed: true as const, v: v.version, state: await stateOf(v, viewer, await whoIs(v, viewer)) };
}

/** Wrong PINs lock a name for 15 minutes after 5 tries. */
function checkLock(lockedUntil: Date | null) {
  if (lockedUntil && lockedUntil.getTime() > Date.now()) {
    const min = Math.ceil((lockedUntil.getTime() - Date.now()) / 60_000);
    throw new ApiError(423, 'PIN_LOCKED', `Nhập sai PIN quá ${VOTE_PIN_TRIES} lần. Thử lại sau ${min} phút.`);
  }
}
async function failPin(table: 'voter' | 'claim', key: { id?: string; voteId?: string; questionId?: string; entryId?: string }, fails: number) {
  const n = fails + 1;
  const lock = n >= VOTE_PIN_TRIES ? new Date(Date.now() + VOTE_PIN_LOCK_MIN * 60_000) : null;
  const set = { pinFails: lock ? 0 : n, lockedUntil: lock };
  if (table === 'voter') await db.update(voteVoters).set(set).where(eq(voteVoters.id, key.id!));
  else await db.update(voteClaims).set(set).where(and(eq(voteClaims.voteId, key.voteId!), eq(voteClaims.questionId, key.questionId!), eq(voteClaims.entryId, key.entryId!)));
  if (lock) throw new ApiError(423, 'PIN_LOCKED', `Nhập sai PIN quá ${VOTE_PIN_TRIES} lần. Tên này bị khoá ${VOTE_PIN_LOCK_MIN} phút.`);
  throw new ApiError(409, 'PIN_WRONG', `Mã PIN không đúng (còn ${VOTE_PIN_TRIES - n} lần thử).`);
}

/**
 * Joins a vote. Signed in: the account is the identity and its name is used. A guest gives a name (one per vote)
 * and may set a PIN to come back on another device; the browser keeps a secret token.
 */
export async function join(slug: string, body: { name: string; pin?: string }, viewer: Viewer) {
  const v = await bySlug(slug);
  if (v.status === 'draft') throw ApiError.notFound('Biểu quyết chưa được mở.');
  const key = voteNameKey(body.name);
  if (!key) throw ApiError.badRequest('Nhập tên của bạn.');
  const token = newToken();
  const [sameName] = await db.select().from(voteVoters).where(and(eq(voteVoters.voteId, v.id), eq(voteVoters.nameKey, key))).limit(1);
  if (sameName) {
    const okUser = Boolean(viewer.userId && sameName.userId === viewer.userId);
    if (!okUser) {
      checkLock(sameName.lockedUntil);
      if (!sameName.pinHash) throw new ApiError(409, 'NAME_TAKEN', 'Tên này đã có người dùng. Thêm chữ cái hoặc biệt danh để phân biệt, ví dụ "Nam K."');
      if (!body.pin) throw new ApiError(409, 'PIN_REQUIRED', 'Tên này đã có người dùng. Nếu là bạn, nhập mã PIN đã đặt.');
      if (!same(sameName.pinHash, pinHash(sameName.id, body.pin))) await failPin('voter', { id: sameName.id }, sameName.pinFails);
    }
    await db.update(voteVoters).set({ tokenHash: sha(token), pinFails: 0, lockedUntil: null, userId: sameName.userId ?? viewer.userId ?? null, updatedAt: new Date() }).where(eq(voteVoters.id, sameName.id));
    return { token, state: await publicState(slug, { ...viewer, token }) };
  }
  if (viewer.userId) {
    const [mine] = await db.select().from(voteVoters).where(and(eq(voteVoters.voteId, v.id), eq(voteVoters.userId, viewer.userId))).limit(1);
    if (mine) {
      await db.update(voteVoters).set({ name: body.name.trim(), nameKey: key, tokenHash: sha(token) }).where(eq(voteVoters.id, mine.id));
      await bump(v.id);
      return { token, state: await publicState(slug, { ...viewer, token }) };
    }
  }
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(voteVoters).where(eq(voteVoters.voteId, v.id))) as [{ n: number }];
  if (Number(n) >= VOTE_MAX_VOTERS) throw ApiError.conflict('Biểu quyết đã đủ người tham gia.');
  const vid = randomUUID();
  try {
    await db.insert(voteVoters).values({ id: vid, voteId: v.id, name: body.name.trim(), nameKey: key, tokenHash: sha(token), userId: viewer.userId ?? null, pinHash: body.pin ? pinHash(vid, body.pin) : null });
  } catch (e) {
    if (/vote_voters_name_idx/.test(String((e as Error).message))) throw new ApiError(409, 'NAME_TAKEN', 'Tên này vừa có người dùng. Chọn tên khác.');
    throw e;
  }
  await bump(v.id);
  return { token, state: await publicState(slug, { ...viewer, token }) };
}

/** Signed-in people do not type a name: their account joins them. */
export async function ensureAccountVoter(v: VoteRow, viewer: Viewer): Promise<VoterRow | null> {
  if (!viewer.userId) return null;
  const found = await whoIs(v, viewer);
  if (found) return found;
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, viewer.userId)).limit(1);
  if (!u) return null;
  let name = u.name.slice(0, 50);
  for (let i = 2; i < 50; i++) {
    const key = voteNameKey(name);
    const [clash] = await db.select({ id: voteVoters.id }).from(voteVoters).where(and(eq(voteVoters.voteId, v.id), eq(voteVoters.nameKey, key))).limit(1);
    if (!clash) break;
    name = `${u.name.slice(0, 46)} (${i})`;
  }
  const [row] = await db.insert(voteVoters).values({ voteId: v.id, userId: viewer.userId, name, nameKey: voteNameKey(name) }).onConflictDoNothing().returning();
  return row ?? (await whoIs(v, viewer));
}

/**
 * Saves the asker's answers. Status, deadline and "allow change" are checked and the answer written in one
 * transaction holding the vote's row, so a vote that is being closed cannot take a late answer.
 */
export async function respond(slug: string, raw: Record<string, unknown>, viewer: Viewer) {
  const v0 = await bySlug(slug);
  const me = (await whoIs(v0, viewer)) ?? (await ensureAccountVoter(v0, viewer));
  if (!me) throw new ApiError(403, 'VOTE_NOT_JOINED', 'Nhập tên trước khi bình chọn.');
  const result = await db.transaction(async (tx) => {
    const [v] = await tx.select().from(votes).where(eq(votes.id, v0.id)).for('update').limit(1);
    if (!v) throw ApiError.notFound('Biểu quyết không tồn tại.');
    if (v.status !== 'open' || (v.deadline && v.deadline.getTime() <= Date.now())) throw new ApiError(409, 'VOTE_CLOSED', 'Biểu quyết đã đóng, không nhận thêm bình chọn.');
    const { answers, errors } = checkAnswers(v.questions, raw);
    if (Object.keys(errors).length) throw ApiError.badRequest('Có câu trả lời chưa hợp lệ.', errors);
    const [prev] = await tx.select().from(voteResponses).where(eq(voteResponses.voterId, me.id)).limit(1);
    if (prev && !settingsOf(v).allowChange) throw new ApiError(409, 'VOTE_NO_CHANGE', 'Biểu quyết này không cho đổi bình chọn.');
    // "Bạn là ai": the name picked must be claimed by this voter.
    const who = v.questions.find((q) => q.type === 'who');
    const whoAnswer = who ? (answers[who.id] as { name?: string } | undefined)?.name : undefined;
    if (who && whoAnswer && whoAnswer !== '__none') {
      const [c] = await tx.select().from(voteClaims).where(and(eq(voteClaims.voteId, v.id), eq(voteClaims.questionId, who.id), eq(voteClaims.entryId, whoAnswer))).limit(1);
      if (!c || c.voterId !== me.id) throw ApiError.badRequest('Hãy nhận tên của bạn (đặt PIN) trước khi gửi.', { [who.id]: 'Bấm "Đây là tôi" để nhận tên' });
    }
    if (prev) await tx.update(voteResponses).set({ answers, changes: sql`${voteResponses.changes} + 1`, updatedAt: new Date() }).where(eq(voteResponses.voterId, me.id));
    else await tx.insert(voteResponses).values({ voterId: me.id, voteId: v.id, answers });
    await tx.update(votes).set({ version: sql`${votes.version} + 1`, updatedAt: new Date() }).where(eq(votes.id, v.id));
    return { v, changed: Boolean(prev) };
  });
  const anon = settingsOf(result.v).anonymous;
  await log(result.v.id, 'vote', anon ? 'Có người bình chọn' : `${me.name} ${result.changed ? 'đổi' : 'gửi'} bình chọn`);
  // The creator hears about new votes, at most one notification every 10 minutes.
  if (!result.changed && (!result.v.notifiedVotesAt || Date.now() - result.v.notifiedVotesAt.getTime() > 10 * 60_000)) {
    await db.update(votes).set({ notifiedVotesAt: new Date() }).where(eq(votes.id, result.v.id));
    await notify([result.v.ownerId], { kind: 'vote_new_vote', refId: result.v.id, title: `Có bình chọn mới: ${result.v.title}`, body: anon ? 'Một người vừa bình chọn.' : `${me.name} vừa bình chọn.`, link: linkOf(result.v) });
  }
  return publicState(slug, viewer);
}

/** Withdraws the asker's answers (and their claims), when changes are allowed and the vote is open. */
export async function withdraw(slug: string, viewer: Viewer) {
  const v = await bySlug(slug);
  const me = await whoIs(v, viewer);
  if (!me) return publicState(slug, viewer);
  if (v.status !== 'open') throw new ApiError(409, 'VOTE_CLOSED', 'Biểu quyết đã đóng.');
  if (!settingsOf(v).allowChange) throw new ApiError(409, 'VOTE_NO_CHANGE', 'Biểu quyết này không cho đổi bình chọn.');
  await db.delete(voteResponses).where(eq(voteResponses.voterId, me.id));
  await db.delete(voteClaims).where(and(eq(voteClaims.voteId, v.id), eq(voteClaims.voterId, me.id)));
  await log(v.id, 'vote', settingsOf(v).anonymous ? 'Có người rút bình chọn' : `${me.name} rút bình chọn`);
  await bump(v.id);
  return publicState(slug, viewer);
}

/** Voters add an option to a choice question, when the creator allows it. */
export async function addOption(slug: string, body: { questionId: string; label: string }, viewer: Viewer) {
  const v0 = await bySlug(slug);
  const me = (await whoIs(v0, viewer)) ?? (await ensureAccountVoter(v0, viewer));
  if (!me) throw new ApiError(403, 'VOTE_NOT_JOINED', 'Nhập tên trước.');
  await db.transaction(async (tx) => {
    const [v] = await tx.select().from(votes).where(eq(votes.id, v0.id)).for('update').limit(1);
    if (!v || v.status !== 'open') throw new ApiError(409, 'VOTE_CLOSED', 'Biểu quyết đã đóng.');
    if (!settingsOf(v).votersAddOptions) throw ApiError.forbidden('Biểu quyết này không cho thêm phương án.');
    const questions: VoteQuestion[] = v.questions.map((q) => ({ ...q }));
    const q = questions.find((x) => x.id === body.questionId);
    if (!q || !(q.type === 'single' || q.type === 'multiple' || q.type === 'dropdown')) throw ApiError.badRequest('Câu hỏi không nhận thêm phương án.');
    const label = body.label.trim();
    if ((q.choices ?? []).some((c) => voteNameKey(c.label) === voteNameKey(label))) throw ApiError.conflict('Phương án này đã có.');
    if ((q.choices?.length ?? 0) >= 30) throw ApiError.conflict('Câu hỏi đã đủ phương án.');
    q.choices = [...(q.choices ?? []), { id: `u${randomBytes(4).toString('hex')}`, label, byVoter: true }];
    await tx.update(votes).set({ questions, version: sql`${votes.version} + 1`, updatedAt: new Date() }).where(eq(votes.id, v.id));
  });
  await log(v0.id, 'option', `${settingsOf(v0).anonymous ? 'Có người' : me.name} thêm phương án "${body.label.trim().slice(0, 80)}"`);
  return publicState(slug, viewer);
}

/** "Bạn là ai": take a name of the list with a PIN; the same PIN takes it back on another device. */
export async function claim(slug: string, body: { questionId: string; entryId: string; pin: string }, viewer: Viewer) {
  const v = await bySlug(slug);
  if (v.status !== 'open') throw new ApiError(409, 'VOTE_CLOSED', 'Biểu quyết đã đóng.');
  const q = v.questions.find((x) => x.id === body.questionId && x.type === 'who');
  if (!q || !(q.names ?? []).some((n) => n.id === body.entryId)) throw ApiError.badRequest('Tên này không có trong danh sách.');
  const me = (await whoIs(v, viewer)) ?? (await ensureAccountVoter(v, viewer));
  if (!me) throw new ApiError(403, 'VOTE_NOT_JOINED', 'Nhập tên trước.');
  const [taken] = await db.select().from(voteClaims).where(and(eq(voteClaims.voteId, v.id), eq(voteClaims.questionId, q.id), eq(voteClaims.entryId, body.entryId))).limit(1);
  if (taken) {
    if (taken.voterId === me.id) return publicState(slug, viewer);
    checkLock(taken.lockedUntil);
    if (!same(taken.pinHash, claimPinHash(v.id, body.entryId, body.pin))) await failPin('claim', { voteId: v.id, questionId: q.id, entryId: body.entryId }, taken.pinFails);
    // The right PIN moves the name (and its answers) to this device.
    await db.transaction(async (tx) => {
      await tx.update(voteClaims).set({ voterId: me.id, pinFails: 0, lockedUntil: null }).where(and(eq(voteClaims.voteId, v.id), eq(voteClaims.questionId, q.id), eq(voteClaims.entryId, body.entryId)));
      const [old] = await tx.select().from(voteResponses).where(eq(voteResponses.voterId, taken.voterId)).limit(1);
      const [mineResp] = await tx.select().from(voteResponses).where(eq(voteResponses.voterId, me.id)).limit(1);
      if (old && !mineResp) {
        await tx.insert(voteResponses).values({ voterId: me.id, voteId: v.id, answers: old.answers, changes: old.changes });
        await tx.delete(voteResponses).where(eq(voteResponses.voterId, taken.voterId));
      }
    });
  } else {
    // One name per voter: taking another releases the previous one.
    await db.delete(voteClaims).where(and(eq(voteClaims.voteId, v.id), eq(voteClaims.questionId, q.id), eq(voteClaims.voterId, me.id)));
    try {
      await db.insert(voteClaims).values({ voteId: v.id, questionId: q.id, entryId: body.entryId, voterId: me.id, pinHash: claimPinHash(v.id, body.entryId, body.pin) });
    } catch {
      throw ApiError.conflict('Tên này vừa có người nhận.');
    }
  }
  await log(v.id, 'claim', settingsOf(v).anonymous ? 'Có người nhận tên trong danh sách' : `${me.name} nhận tên "${q.names!.find((n) => n.id === body.entryId)!.label}"`);
  await bump(v.id);
  return publicState(slug, viewer);
}

export async function setPin(slug: string, pin: string, viewer: Viewer) {
  const v = await bySlug(slug);
  const me = await whoIs(v, viewer);
  if (!me) throw new ApiError(403, 'VOTE_NOT_JOINED', 'Nhập tên trước.');
  await db.update(voteVoters).set({ pinHash: pinHash(me.id, pin) }).where(eq(voteVoters.id, me.id));
  return { ok: true };
}

export type { VoteAnswers };
