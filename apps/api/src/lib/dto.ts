import { asc } from 'drizzle-orm';
import { documentLecturers, documentSubjects } from '../db/schema.js';
import type {
  PassCriteriaValues,
  CurrentUserDto,
  DocumentSummaryDto,
  GradeDto,
  MajorDto,
  ReviewDto,
  SubjectSummaryDto,
  UniversityDto,
  UserSummaryDto,
  OAuthProviderId,
} from '@kaned/shared';
import { OAUTH_PROVIDERS, detectLinkProvider, isAlwaysHiddenLink, isExternalFormat, sortLanguages } from '@kaned/shared';

/* ------------------------------------------------- relational query parts */

/** Reused by every query that needs an author card. */
export const userWith = {
  university: true,
  major: true,
} as const;

export const subjectWith = {
  university: true,
} as const;

export const documentWith = {
  university: true,
  subject: { with: subjectWith },
  subjectLinks: { with: { subject: { with: subjectWith }, folder: true }, orderBy: asc(documentSubjects.position) },
  lecturerLinks: { orderBy: asc(documentLecturers.position) },
  uploader: { with: userWith },
  tags: { with: { tag: true } },
  term: true,
  folder: true,
} as const;

/* ------------------------------------------------------------- row shapes */

interface UniversityLike {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  color: string;
}

interface UserLike {
  id: string;
  name: string;
  avatarUrl: string | null;
  year: number | null;
  universityId: string | null;
  role?: string;
  university?: (UniversityLike & Record<string, unknown>) | null;
  major?: { id: string; name: string } | null;
}

interface SubjectLike {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  credits: number;
  typicalYear: number | null;
  typicalSemester: 'S1' | 'S2' | 'SUMMER' | null;
  universityId: string;
  university?: (UniversityLike & Record<string, unknown>) | null;
  difficulty?: number | null;
  coursera?: string | null;
  block3Rare?: boolean;
  courseraUrl?: string | null;
  hardPass?: boolean;
  updatedAt?: Date | null;
}

interface DocumentLike {
  id: string;
  title: string;
  description: string;
  type: DocumentSummaryDto['type'];
  format: DocumentSummaryDto['format'];
  fileBytes: number;
  pages: number | null;
  fileCount?: number | null;
  version?: string | null;
  thumbnailUrl: string | null;
  year: number;
  semester: DocumentSummaryDto['semester'];
  schoolYear: string | null;
  lecturer?: string | null;
  period?: string | null;
  languages: string[];
  downloads: number;
  views: number;
  ratingAvg: number;
  ratingCount: number;
  status: DocumentSummaryDto['status'];
  createdAt: Date;
  subject: SubjectLike;
  university: UniversityLike & Record<string, unknown>;
  uploader: UserLike;
  tags: Array<{ tag: { name: string } }>;
  fileUrl: string;
  guide?: string | null;
  term?: { id: string; code: string; name: string } | null;
  folder?: { id: string; name: string } | null;
  subjectLinks?: { subjectId: string; position: number; subject: SubjectLike; folder: { id: string; name: string } | null }[];
  lecturerLinks?: { position: number; lecturerId: string | null; name: string }[];
  internal?: boolean;
  lecturerId?: string | null;
  allowDownload?: boolean;
  allowShare?: boolean;
}

/**
 * What an internal document lets viewers do. YouTube and Canva links are
 * never handed out; other links only when downloads are allowed. GitHub
 * documents need their address to list files, so it stays.
 */
export function documentPolicy(row: Pick<DocumentLike, 'format' | 'fileUrl' | 'internal' | 'allowDownload' | 'allowShare'>) {
  const internal = Boolean(row.internal);
  const isLink = row.format === 'LINK';
  const forcedHidden = internal && isLink && isAlwaysHiddenLink(row.fileUrl);
  const allowDownload = !internal || (row.allowDownload !== false && !forcedHidden);
  return {
    internal,
    allowDownload,
    allowShare: !internal || row.allowShare !== false,
    /** The original link is withheld from viewers. */
    hideLink: internal && isLink && !allowDownload,
  };
}

/* --------------------------------------------------------------- mappers */

const brief = (u: UniversityLike): Pick<UniversityDto, 'id' | 'code' | 'name' | 'nameVi' | 'color'> => ({
  id: u.id,
  code: u.code,
  name: u.name,
  nameVi: u.nameVi,
  color: u.color,
});

export function toUserSummary(row: UserLike, uploadCount?: number): UserSummaryDto {
  return {
    id: row.id,
    name: row.name,
    avatarUrl: row.avatarUrl,
    year: row.year,
    universityId: row.universityId,
    university: row.university ? brief(row.university) : null,
    major: row.major ? { id: row.major.id, name: row.major.name } : null,
    uploadCount,
    role: row.role as UserSummaryDto['role'],
  };
}

export function toCurrentUser(
  row: UserLike & {
    email: string;
    role: CurrentUserDto['role'];
    bio: string | null;
    majorId: string | null;
    passwordHash: string | null;
    studentCode?: string | null;
    secondaryEmail?: string | null;
    birthDate?: string | null;
    gender?: string | null;
    phone?: string | null;
    emailVerifiedAt?: Date | null;
    identities?: Array<{ provider: string }>;
    createdAt: Date;
    consentVersion?: string | null;
    consentAcceptedAt?: Date | null;
    welcomeSeenAt?: Date | null;
    studentVerifiedAt?: Date | null;
    kanedVerifiedAt?: Date | null;
    kanedVerifiedVia?: string | null;
    inviter?: { id: string; name: string } | null;
  },
  stats?: CurrentUserDto['stats'],
): CurrentUserDto {
  return {
    ...toUserSummary(row, stats?.uploads),
    email: row.email,
    role: row.role,
    bio: row.bio,
    majorId: row.majorId,
    studentCode: row.studentCode ?? null,
    secondaryEmail: row.secondaryEmail ?? null,
    birthDate: row.birthDate ?? null,
    gender: (row.gender as CurrentUserDto['gender']) ?? null,
    phone: row.phone ?? null,
    emailVerified: Boolean(row.emailVerifiedAt),
    hasPassword: Boolean(row.passwordHash),
    providers: (row.identities ?? [])
      .map((i) => i.provider)
      .filter((p): p is OAuthProviderId => (OAUTH_PROVIDERS as readonly string[]).includes(p)),
    createdAt: row.createdAt.toISOString(),
    consentVersion: row.consentVersion ?? null,
    consentAcceptedAt: row.consentAcceptedAt?.toISOString() ?? null,
    welcomeSeenAt: row.welcomeSeenAt?.toISOString() ?? null,
    verification: {
      // Admins and moderators are not asked to verify.
      required: row.role === 'STUDENT',
      student: Boolean(row.studentVerifiedAt),
      kaned: Boolean(row.kanedVerifiedAt),
      via: (row.kanedVerifiedVia as CurrentUserDto['verification']['via']) ?? null,
      invitedBy: row.inviter ?? null,
    },
    stats,
  };
}

export function toSubjectSummary(
  row: SubjectLike,
  documentCount?: number,
  prerequisiteCount?: number,
): SubjectSummaryDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    nameVi: row.nameVi,
    credits: row.credits,
    prerequisiteCount,
    typicalYear: row.typicalYear,
    typicalSemester: row.typicalSemester,
    universityId: row.universityId,
    university: row.university ? brief(row.university) : undefined,
    documentCount,
    difficulty: row.difficulty ?? null,
    coursera: (row.coursera as SubjectSummaryDto['coursera']) ?? null,
    block3Rare: row.block3Rare ?? false,
    courseraUrl: (row as { courseraUrl?: string | null }).courseraUrl ?? null,
    hardPass: row.hardPass ?? false,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : undefined,
  };
}

export function toDocumentSummary(
  row: DocumentLike,
  opts: { isBookmarked?: boolean } = {},
): DocumentSummaryDto {
  const policy = documentPolicy(row);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    type: row.type,
    format: row.format,
    fileBytes: row.fileBytes,
    pages: row.pages,
    fileCount: row.fileCount ?? null,
    version: row.version ?? null,
    // An internal link's cover would give its address away (YouTube covers carry the video id), so it is served by Kaned.
    thumbnailUrl: row.thumbnailUrl && policy.hideLink ? `/api/documents/${row.id}/cover` : row.thumbnailUrl,
    year: row.year,
    semester: row.semester,
    schoolYear: row.schoolYear,
    lecturer: row.lecturer ?? null,
    lecturerId: row.lecturerId ?? null,
    period: row.period ?? null,
    languages: sortLanguages(row.languages),
    downloads: row.downloads,
    views: row.views,
    ratingAvg: Number(row.ratingAvg.toFixed(2)),
    ratingCount: row.ratingCount,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    subject: toSubjectSummary(row.subject),
    subjects: row.subjectLinks?.length
      ? row.subjectLinks.map((l) => ({ ...toSubjectSummary(l.subject), folder: l.folder ? { id: l.folder.id, name: l.folder.name } : null }))
      : [{ ...toSubjectSummary(row.subject), folder: row.folder ? { id: row.folder.id, name: row.folder.name } : null }],
    lecturers: row.lecturerLinks
      ? row.lecturerLinks.map((l) => ({ id: l.lecturerId ?? null, name: l.name }))
      : row.lecturer
        ? [{ id: row.lecturerId ?? null, name: row.lecturer }]
        : [],
    university: brief(row.university),
    uploader: toUserSummary(row.uploader),
    tags: row.tags.map((t) => t.tag.name),
    linkUrl: isExternalFormat(row.format) && !policy.hideLink ? row.fileUrl : null,
    linkProvider: isExternalFormat(row.format) ? detectLinkProvider(row.fileUrl).id : null,
    internal: policy.internal,
    visibility: ((row as { visibility?: string }).visibility ?? 'public') as 'public' | 'unlisted' | 'private',
    allowDownload: policy.allowDownload,
    allowShare: policy.allowShare,
    guide: row.guide ?? null,
    term: row.term ? { id: row.term.id, code: row.term.code, name: row.term.name } : null,
    folder: row.folder ? { id: row.folder.id, name: row.folder.name } : null,
    isBookmarked: opts.isBookmarked,
  };
}

export function toUniversity(
  row: UniversityLike & {
    nameVi: string;
    city: string;
    region: string;
    kind: string;
    foundedYear: number | null;
    description: string | null;
    periods?: string[] | null;
  },
  documentCount?: number,
): UniversityDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    nameVi: row.nameVi,
    city: row.city,
    region: row.region,
    kind: row.kind,
    foundedYear: row.foundedYear,
    color: row.color,
    description: row.description,
    periods: row.periods ?? [],
    documentCount,
  };
}

export function toMajor(
  row: {
    id: string;
    code: string;
    name: string;
    nameVi: string;
    facultyId: string;
    totalCredits: number;
    passMark?: number;
    termCount?: number;
    faculty?: { id: string; name: string; nameVi: string; universityId: string } | null;
  },
  subjectCount?: number,
): MajorDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    nameVi: row.nameVi,
    facultyId: row.facultyId,
    totalCredits: row.totalCredits,
    passMark: row.passMark,
    termCount: row.termCount,
    faculty: row.faculty ?? undefined,
    subjectCount,
  };
}

export function toReview(row: {
  id: string;
  score: number;
  comment: string;
  createdAt: Date;
  user: UserLike;
}): ReviewDto {
  return {
    id: row.id,
    score: row.score,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
    user: toUserSummary(row.user),
  };
}

export function toGrade(row: {
  subjectId: string;
  score10: number | null;
  termNo: number | null;
  inProgress: boolean;
  criteria?: PassCriteriaValues | null;
  takenAs?: string | null;
  subject: SubjectLike;
}): GradeDto {
  return {
    subjectId: row.subjectId,
    score10: row.score10,
    termNo: row.termNo,
    inProgress: row.inProgress,
    criteria: row.criteria ?? {},
    takenAs: row.takenAs ?? null,
    subject: toSubjectSummary(row.subject),
  };
}
