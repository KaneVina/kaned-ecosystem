import { z } from 'zod';
import type { AcademicTermDto } from './admin.js';

/**
 * "Tra cứu thông tin học đường": one page per school with its campuses, current term, academic notices,
 * lecturers, staff, administrative offices (phòng ban) and useful links. Faculties (khoa, with majors under them)
 * are the existing `faculties` table; departments here are administrative offices, never counted as faculties.
 */

export const RESOURCE_CATEGORIES = ['PORTAL', 'REGULATION', 'FORM', 'SERVICE', 'LIBRARY', 'SOCIAL', 'OTHER'] as const;
export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number];
export const RESOURCE_CATEGORY_LABELS: Record<ResourceCategory, string> = {
  PORTAL: 'Cổng thông tin',
  REGULATION: 'Quy chế & quy định',
  FORM: 'Biểu mẫu',
  SERVICE: 'Dịch vụ sinh viên',
  LIBRARY: 'Thư viện',
  SOCIAL: 'Mạng xã hội',
  OTHER: 'Khác',
};

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const optUrl = z
  .string()
  .trim()
  .max(500)
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), 'Liên kết phải bắt đầu bằng http:// hoặc https://');

export const campusInputSchema = z.object({
  name: z.string().trim().min(2, 'Nhập tên cơ sở.').max(120),
  address: optText(300),
  mapUrl: optUrl,
  isMain: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(999).default(0),
});
export type CampusInput = z.input<typeof campusInputSchema>;

/** Every field of an office is optional, its name included (Vietnamese, English or just a code will do). */
export const departmentInputSchema = z.object({
  name: optText(160),
  nameEn: optText(160),
  code: optText(32),
  description: optText(1000),
  email: optText(160).refine((v) => !v || z.string().email().safeParse(v).success, 'Email không hợp lệ.'),
  phone: optText(40).refine((v) => !v || /^[+\d][\d\s.()-]{5,38}$/.test(v), 'Số điện thoại không hợp lệ.'),
  website: optUrl,
  location: optText(200),
  sortOrder: z.number().int().min(0).max(999).default(0),
});
export type DepartmentInput = z.input<typeof departmentInputSchema>;

/** What an office is called: its Vietnamese name, else its English name, else its code (null when it has none). */
export const departmentName = (d: { name?: string | null; nameEn?: string | null; code?: string | null }): string | null => d.name?.trim() || d.nameEn?.trim() || d.code?.trim() || null;

export const resourceInputSchema = z.object({
  title: z.string().trim().min(2, 'Nhập tiêu đề.').max(160),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => /^https?:\/\/[^\s]+$/i.test(v), 'Liên kết phải bắt đầu bằng http:// hoặc https://'),
  category: z.enum(RESOURCE_CATEGORIES).default('OTHER'),
  description: optText(500),
  sortOrder: z.number().int().min(0).max(999).default(0),
});
export type ResourceInput = z.input<typeof resourceInputSchema>;

export const universityProfileSchema = z.object({
  logoUrl: optUrl,
  website: optUrl,
});
export type UniversityProfileInput = z.input<typeof universityProfileSchema>;

export interface CampusDto {
  id: string;
  name: string;
  address: string | null;
  mapUrl: string | null;
  isMain: boolean;
  sortOrder: number;
}

export interface DepartmentDto {
  id: string;
  /** Vietnamese name; null when the office was saved without one. */
  name: string | null;
  /** English name. */
  nameEn: string | null;
  code: string | null;
  description: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  location: string | null;
  sortOrder: number;
  /** Staff (cán bộ) linked to this office. */
  staffCount: number;
}

export interface ResourceDto {
  id: string;
  title: string;
  url: string;
  category: ResourceCategory;
  description: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface SchoolCountsDto {
  lecturers: number;
  staff: number;
  departments: number;
  faculties: number;
  campuses: number;
  /** Published documents of the school (the documents table, not the links under Tài nguyên). */
  documents: number;
  /** Academic notices still open for this school (its own and those for every school). */
  activeNotices: number;
}

export interface SchoolOverviewDto {
  university: {
    id: string;
    code: string;
    name: string;
    nameVi: string;
    kind: string;
    city: string;
    foundedYear: number | null;
    color: string;
    description: string | null;
    logoUrl: string | null;
    website: string | null;
  };
  campuses: CampusDto[];
  /** The current term, else the next upcoming one, else null. */
  term: AcademicTermDto | null;
  counts: SchoolCountsDto;
}

/** "Còn 12 ngày", elapsed share and the pill of a term in the hero. */
export function termProgress(t: Pick<AcademicTermDto, 'startsOn' | 'endsOn'>, now = Date.now()): { state: 'running' | 'upcoming' | 'ended' | 'undated'; elapsed: number; daysToStart: number } {
  if (!t.startsOn || !t.endsOn) return { state: 'undated', elapsed: 0, daysToStart: 0 };
  const start = Date.parse(`${t.startsOn}T00:00:00+07:00`);
  const end = Date.parse(`${t.endsOn}T23:59:59+07:00`);
  if (now < start) return { state: 'upcoming', elapsed: 0, daysToStart: Math.ceil((start - now) / 86_400_000) };
  if (now > end) return { state: 'ended', elapsed: 1, daysToStart: 0 };
  return { state: 'running', elapsed: Math.min(1, Math.max(0, (now - start) / (end - start))), daysToStart: 0 };
}

/** The term the hero shows: the current one, else the nearest upcoming one, else null. */
export function pickHeroTerm<T extends Pick<AcademicTermDto, 'current' | 'state' | 'startsOn'>>(terms: T[]): T | null {
  const cur = terms.find((t) => t.current);
  if (cur) return cur;
  const next = terms.filter((t) => t.state === 'upcoming' && t.startsOn).sort((a, b) => (a.startsOn! < b.startsOn! ? -1 : 1))[0];
  return next ?? null;
}
