import { count, eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { students, users } from '../../db/schema.js';
import { notFound } from './util.js';

/** One account's verification, for the admin user page. */
export async function status(userId: string) {
  const u = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, role: true, studentVerifiedAt: true, studentRecordId: true, kanedVerifiedAt: true, kanedVerifiedVia: true, invitedById: true },
  });
  if (!u) throw notFound('Tài khoản');
  const [record, inviter, [n]] = await Promise.all([
    u.studentRecordId ? db.query.students.findFirst({ where: eq(students.id, u.studentRecordId), columns: { id: true, fullName: true, studentCode: true } }) : null,
    u.invitedById ? db.query.users.findFirst({ where: eq(users.id, u.invitedById), columns: { id: true, name: true, email: true } }) : null,
    db.select({ n: count() }).from(users).where(eq(users.invitedById, userId)),
  ]);
  return {
    required: u.role === 'STUDENT',
    studentVerifiedAt: u.studentVerifiedAt?.toISOString() ?? null,
    record: record ?? null,
    kanedVerifiedAt: u.kanedVerifiedAt?.toISOString() ?? null,
    via: u.kanedVerifiedVia,
    invitedBy: inviter ?? null,
    invited: Number(n?.n ?? 0),
  };
}
