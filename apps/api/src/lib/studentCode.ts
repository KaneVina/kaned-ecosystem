import { eq } from 'drizzle-orm';
import { normalizeStudentId, studentIdError, type UpdateProfileInput } from '@kaned/shared';
import { db } from '../db/index.js';
import { universities } from '../db/schema.js';
import { ApiError } from './errors.js';

/** '' and null clear a field, undefined leaves it alone. */
const opt = (v: string | null | undefined) => (v === undefined ? undefined : v ? v : null);

/**
 * The student number is required once a school or major is chosen, and must
 * fit that school's format (FPT: CE181515).
 */
export async function checkStudentCode(code: string | null | undefined, universityId: string | null | undefined, required: boolean) {
  if (!universityId) return code ? normalizeStudentId(code) : null;
  const [u] = await db.select({ code: universities.code }).from(universities).where(eq(universities.id, universityId)).limit(1);
  if (!code?.trim()) {
    if (required) throw ApiError.badRequest('Nhập mã số sinh viên.', { studentCode: 'Chọn trường hoặc ngành thì cần nhập mã số sinh viên.' });
    return null;
  }
  const err = studentIdError(code, u?.code);
  if (err) throw ApiError.badRequest(err, { studentCode: err });
  return normalizeStudentId(code);
}

/** Optional contact details shared by sign-up and the profile form. */
export function contactFields(input: Pick<UpdateProfileInput, 'secondaryEmail' | 'birthDate' | 'gender' | 'phone'>) {
  return {
    secondaryEmail: opt(input.secondaryEmail),
    birthDate: opt(input.birthDate),
    gender: opt(input.gender),
    phone: opt(input.phone),
  };
}

