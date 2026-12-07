import { randomBytes, randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { certStars, evaluatePassCriteria, type RibbonDto, type CertificateDto, type CertificateKind, type DeckDetailDto, type DeckProgress } from '@kaned/shared';
import { db } from '../../db/index.js';
import { certificates, deckProgress, decks, grades, majors, subjects, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';

type Row = typeof certificates.$inferSelect;
const toDto = (r: Row): CertificateDto => ({
  id: r.id,
  kind: r.kind as CertificateKind,
  code: r.code,
  holderName: r.holderName,
  subjectCode: r.subjectCode,
  subjectName: r.subjectName,
  deckId: r.deckId,
  deckTitle: r.deckTitle,
  questionCount: r.questionCount,
  chapterCount: r.chapterCount,
  score10: r.score10 ?? null,
  issuedAt: r.issuedAt.toISOString(),
});

/** KND-C-7F3A9Q: kind letter and six characters that are hard to misread. */
const makeCode = (kind: CertificateKind) => {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const b = randomBytes(6);
  return `KND-${kind === 'expert' ? 'E' : 'C'}-${[...b].map((x) => abc[x % abc.length]).join('')}`;
};

export async function listMine(userId: string): Promise<CertificateDto[]> {
  const rows = await db.select().from(certificates).where(eq(certificates.userId, userId)).orderBy(desc(certificates.issuedAt));
  return rows.map(toDto);
}

/** The learner passed the subject: score at or above the pass mark and every pass condition met. */
async function passedSubject(userId: string, subjectId: string): Promise<number | null> {
  const [row] = await db
    .select({
      score10: grades.score10,
      inProgress: grades.inProgress,
      values: grades.criteria,
      criteria: subjects.passCriteria,
      scheme: subjects.assessmentScheme,
      passMark: majors.passMark,
    })
    .from(grades)
    .innerJoin(subjects, eq(subjects.id, grades.subjectId))
    .innerJoin(users, eq(users.id, grades.userId))
    .leftJoin(majors, eq(majors.id, users.majorId))
    .where(and(eq(grades.userId, userId), eq(grades.subjectId, subjectId)))
    .limit(1);
  if (!row || row.inProgress || row.score10 === null) return null;
  const mark = row.passMark ?? 5;
  if (row.score10 < mark) return null;
  if (row.criteria?.length && !evaluatePassCriteria(row.criteria, row.score10, row.values, row.scheme, mark).met) return null;
  return row.score10;
}

/**
 * Certificates for a deck, issued once and kept for good, even if the deck
 * later grows:
 * - completion: every question of the deck answered right (checked on the state sent);
 * - expert: the subject itself is passed, from the learner's grades and the subject's pass conditions.
 * Returns what is held now and which kinds were just issued.
 */
export async function claim(userId: string, deckId: string, state: DeckProgress | null): Promise<{ created: CertificateKind[]; items: CertificateDto[]; passed: boolean }> {
  const [deck] = await db
    .select({ id: decks.id, title: decks.title, content: decks.content, subjectId: decks.subjectId, code: subjects.code, nameVi: subjects.nameVi })
    .from(decks)
    .innerJoin(subjects, eq(subjects.id, decks.subjectId))
    .where(eq(decks.id, deckId))
    .limit(1);
  if (!deck) throw ApiError.notFound('Không tìm thấy bộ đề này.');
  const content = deck.content as DeckDetailDto['content'];
  const ids = content.questions.map((q) => String(q.id));
  const existing = await db.select().from(certificates).where(and(eq(certificates.userId, userId), eq(certificates.deckId, deckId)));
  const have = new Set(existing.map((r) => r.kind));
  const finished = Boolean(state) && ids.length > 0 && ids.every((id) => state!.st[id]?.l === 1);
  const score = await passedSubject(userId, deck.subjectId);
  const passed = score !== null;
  // Expert certificates issued before stars existed take the current score once.
  for (const r of existing) {
    if (r.kind === 'expert' && r.score10 === null && score !== null) {
      await db.update(certificates).set({ score10: score }).where(eq(certificates.id, r.id));
      r.score10 = score;
    }
  }
  const want: CertificateKind[] = [];
  if (!have.has('completion') && finished) want.push('completion');
  // The expert certificate builds on the completion one.
  if (!have.has('expert') && passed && (have.has('completion') || finished)) want.push('expert');
  if (!want.length) return { created: [], items: existing.map(toDto), passed };
  const [user] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  const chapters = new Set(content.questions.map((q) => q.chapter)).size;
  const rows: Row[] = [...existing];
  const created: CertificateKind[] = [];
  for (const kind of want) {
    const [row] = await db
      .insert(certificates)
      .values({
        id: randomUUID(),
        userId,
        deckId,
        kind,
        code: makeCode(kind),
        holderName: user?.name ?? 'Học viên Kaned',
        subjectCode: deck.code,
        subjectName: deck.nameVi,
        deckTitle: deck.title,
        questionCount: ids.length,
        chapterCount: chapters,
        score10: kind === 'expert' ? score : null,
      })
      .onConflictDoNothing()
      .returning();
    if (row) {
      rows.push(row);
      created.push(kind);
    }
  }
  return { created, items: rows.map(toDto), passed };
}

/**
 * Expert certificates the learner earned elsewhere (grades entered on the Subjects page): every deck
 * with a completion certificate and no expert one yet is checked. Called by the app shell from any page.
 */
export async function sync(userId: string): Promise<{ created: CertificateKind[]; items: CertificateDto[] }> {
  const mine = await db.select({ deckId: certificates.deckId, kind: certificates.kind }).from(certificates).where(eq(certificates.userId, userId));
  const done = new Set(mine.filter((r) => r.kind === 'completion').map((r) => r.deckId));
  const expert = new Set(mine.filter((r) => r.kind === 'expert').map((r) => r.deckId));
  for (const deckId of done) {
    if (!deckId || expert.has(deckId)) continue;
    const r = await claim(userId, deckId, null).catch(() => null);
    if (r?.created.length) return { created: r.created, items: r.items };
  }
  return { created: [], items: [] };
}

/**
 * Called before a person's progress or grades are wiped (by an admin, or by the learner resetting a deck):
 * anything already earned is issued first, so deleting the data never costs a certificate. Certificates
 * themselves are never deleted by these actions; one is enough, it is kept for good.
 */
export async function secure(userId: string, deckId?: string): Promise<void> {
  const rows = await db
    .select({ deckId: deckProgress.deckId, state: deckProgress.state })
    .from(deckProgress)
    .where(deckId ? and(eq(deckProgress.userId, userId), eq(deckProgress.deckId, deckId)) : eq(deckProgress.userId, userId));
  for (const r of rows) await claim(userId, r.deckId, r.state).catch(() => null);
  // Decks with a completion certificate may still be waiting for the expert one (grades about to be wiped).
  const mine = await db.select({ deckId: certificates.deckId }).from(certificates).where(and(eq(certificates.userId, userId), eq(certificates.kind, 'completion')));
  for (const m of mine) if (m.deckId && (!deckId || m.deckId === deckId)) await claim(userId, m.deckId, null).catch(() => null);
}

/** A learner's ribbon rack: one entry per subject, expert ribbons first (most stars), then completions. */
export async function ribbonsOf(userId: string): Promise<RibbonDto[]> {
  const rows = await db
    .select({ code: certificates.subjectCode, name: certificates.subjectName, kind: certificates.kind, score10: certificates.score10, issuedAt: certificates.issuedAt })
    .from(certificates)
    .where(eq(certificates.userId, userId));
  // Public: the score itself stays private, only the star tier is shown.
  const by = new Map<string, RibbonDto>();
  for (const r of rows) {
    const x = by.get(r.code) ?? { subjectCode: r.code, subjectName: r.name, completionAt: null, expertAt: null, stars: 0 };
    const at = r.issuedAt.toISOString();
    if (r.kind === 'expert') {
      if (!x.expertAt || at < x.expertAt) x.expertAt = at;
      x.stars = Math.max(x.stars, certStars(r.score10) || 1);
    } else if (!x.completionAt || at < x.completionAt) x.completionAt = at;
    by.set(r.code, x);
  }
  return [...by.values()].sort(
    (a, b) => Number(Boolean(b.expertAt)) - Number(Boolean(a.expertAt)) || b.stars - a.stars || (a.completionAt ?? a.expertAt ?? '').localeCompare(b.completionAt ?? b.expertAt ?? ''),
  );
}
