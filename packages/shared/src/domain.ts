/**
 * Domain constants shared by the API and the web app.
 * Keeping them here means a label or an enum value is defined exactly once.
 */

export const DOCUMENT_TYPES = [
  'NOTES',
  'SLIDES',
  'EXERCISES',
  'EXAM',
  'REVIEW',
  'ASSIGNMENT',
  'BOOK',
  'REPORT',
  'PROJECT',
  'TEXTBOOK',
  'TEMPLATE',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, { en: string; vi: string; icon: string }> = {
  NOTES: { en: 'Lecture notes', vi: 'Ghi chép bài giảng', icon: 'notebook-pen' },
  SLIDES: { en: 'Course slides', vi: 'Slide bài giảng', icon: 'presentation' },
  EXERCISES: { en: 'Practice exercises', vi: 'Bài tập thực hành', icon: 'list-checks' },
  EXAM: { en: 'Exam papers', vi: 'Đề thi', icon: 'file-check' },
  REVIEW: { en: 'Review materials', vi: 'Tài liệu ôn tập', icon: 'book-marked' },
  ASSIGNMENT: { en: 'Assignments', vi: 'Bài tập lớn', icon: 'square-pen' },
  BOOK: { en: 'References', vi: 'Tham khảo', icon: 'book-open' },
  REPORT: { en: 'Project reports', vi: 'Báo cáo đồ án', icon: 'scroll-text' },
  PROJECT: { en: 'Group projects', vi: 'Dự án nhóm', icon: 'users' },
  TEXTBOOK: { en: 'Textbooks', vi: 'Giáo trình', icon: 'library' },
  /** Report templates, forms, study sheets. */
  TEMPLATE: { en: 'Templates', vi: 'Mẫu biểu', icon: 'layout-template' },
};

/**
 * LINK is a document that lives elsewhere (Google Slides, Canva, YouTube…);
 * GITHUB is one kept in a GitHub repository, folder or file.
 */
export const FILE_FORMATS = ['PDF', 'DOCX', 'PPTX', 'XLSX', 'HTML', 'MD', 'DRAWIO', 'VIDEO', 'LINK', 'GITHUB'] as const;
export type FileFormat = (typeof FILE_FORMATS)[number];

/** Formats stored as an address instead of an uploaded file. */
export const EXTERNAL_FORMATS = ['LINK', 'GITHUB'] as const;
export const isExternalFormat = (format: string): format is (typeof EXTERNAL_FORMATS)[number] =>
  format === 'LINK' || format === 'GITHUB';

/** Formats that are uploaded as files. */
export const UPLOAD_FORMATS = ['PDF', 'DOCX', 'PPTX', 'XLSX', 'HTML', 'MD', 'DRAWIO', 'VIDEO'] as const;

export const FILE_FORMAT_LABELS: Record<FileFormat, string> = {
  PDF: 'PDF',
  DOCX: 'Word',
  PPTX: 'PowerPoint',
  XLSX: 'Excel',
  HTML: 'HTML',
  MD: 'Markdown',
  DRAWIO: 'draw.io',
  VIDEO: 'Video',
  LINK: 'Liên kết',
  GITHUB: 'GitHub',
};

export const FILE_FORMAT_COLORS: Record<FileFormat, string> = {
  PDF: '#CF3F35',
  DOCX: '#2D63CF',
  PPTX: '#CF5F22',
  XLSX: '#1C7F4F',
  LINK: '#4433B4',
  GITHUB: '#24292F',
  HTML: '#C2410C',
  MD: '#475467',
  DRAWIO: '#F08705',
  VIDEO: '#7C3AED',
};

export const MIME_TO_FORMAT: Record<string, FileFormat> = {
  'application/pdf': 'PDF',
  'application/msword': 'DOCX',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/vnd.ms-powerpoint': 'PPTX',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  'application/vnd.ms-excel': 'XLSX',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'text/html': 'HTML',
  'text/markdown': 'MD',
  'text/x-markdown': 'MD',
  'application/vnd.jgraph.mxfile': 'DRAWIO',
  'application/x-drawio': 'DRAWIO',
  'video/mp4': 'VIDEO',
  'video/webm': 'VIDEO',
  'video/quicktime': 'VIDEO',
};

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
/** A video file may be larger (Cloudinary's free plan accepts up to 100 MB per video). */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

/**
 * The languages a document can be written in, in their display order: Vietnamese first, then English, then
 * the others. The single list behind validation, the admin form and the "VI/EN" label on the document page.
 * `names` are other spellings an older client or stored value may use for the same language.
 */
export const DOCUMENT_LANGUAGES = [
  { code: 'vi', label: 'Tiếng Việt', short: 'VI', names: ['vietnamese', 'tiếng việt', 'tieng viet'] },
  { code: 'en', label: 'English', short: 'EN', names: ['english', 'tiếng anh', 'tieng anh'] },
  { code: 'fr', label: 'Français', short: 'FR', names: ['french', 'tiếng pháp', 'tieng phap'] },
  { code: 'ja', label: '日本語', short: 'JA', names: ['japanese', 'tiếng nhật', 'tieng nhat'] },
  { code: 'ko', label: '한국어', short: 'KO', names: ['korean', 'tiếng hàn', 'tieng han'] },
  { code: 'zh', label: '中文', short: 'ZH', names: ['chinese', 'tiếng trung', 'tieng trung'] },
  { code: 'de', label: 'Deutsch', short: 'DE', names: ['german', 'tiếng đức', 'tieng duc'] },
  /** Source code: a repository, a project or snippets, whatever spoken language its comments are in. */
  { code: 'code', label: 'Code', short: 'Code', names: ['source code', 'mã nguồn', 'ma nguon', 'lập trình', 'lap trinh'] },
] as const;
export type DocumentLanguage = (typeof DOCUMENT_LANGUAGES)[number]['code'];
export const DOCUMENT_LANGUAGE_CODES = DOCUMENT_LANGUAGES.map((l) => l.code) as unknown as readonly [DocumentLanguage, ...DocumentLanguage[]];
export const DEFAULT_DOCUMENT_LANGUAGES: DocumentLanguage[] = ['vi'];

/** The code for a language given as a code ("EN") or a name ("English", "Tiếng Việt"); undefined when unknown. */
export function languageCode(value: string): DocumentLanguage | undefined {
  const v = value.trim().toLowerCase();
  return DOCUMENT_LANGUAGES.find((l) => l.code === v || (l.names as readonly string[]).includes(v))?.code;
}

/** Known codes only, each once, in the display order (Vietnamese, English, then the others). */
export function sortLanguages(codes: readonly string[]): DocumentLanguage[] {
  return DOCUMENT_LANGUAGES.filter((l) => codes.includes(l.code)).map((l) => l.code);
}

/** The languages from an older single-language value ("Vietnamese", "English", "en"…); unknown or empty means Vietnamese. */
export function legacyLanguages(value: string | null | undefined): DocumentLanguage[] {
  const code = value ? languageCode(value) : undefined;
  return code ? [code] : [...DEFAULT_DOCUMENT_LANGUAGES];
}

/** A document's languages from a request: the list when given, else an older client's single `language`, else Vietnamese. */
export function resolveLanguages(input: { languages?: readonly string[] | null; language?: string | null }): DocumentLanguage[] {
  if (input.languages?.length) {
    const sorted = sortLanguages(input.languages);
    if (sorted.length) return sorted;
  }
  return legacyLanguages(input.language);
}

/** The short label shown to readers: codes joined by "/" in display order, e.g. "VI/EN". */
export function formatLanguages(codes: readonly string[]): string {
  const known = sortLanguages(codes);
  return (known.length ? known : DEFAULT_DOCUMENT_LANGUAGES).map((c) => DOCUMENT_LANGUAGES.find((l) => l.code === c)!.short).join('/');
}

/** The full names, for a tooltip or a screen reader, e.g. "Tiếng Việt, English". */
export function languageNames(codes: readonly string[]): string {
  const known = sortLanguages(codes);
  return (known.length ? known : DEFAULT_DOCUMENT_LANGUAGES).map((c) => DOCUMENT_LANGUAGES.find((l) => l.code === c)!.label).join(', ');
}

export const SEMESTERS = ['S1', 'S2', 'SUMMER'] as const;
export type Semester = (typeof SEMESTERS)[number];

export const SEMESTER_LABELS: Record<Semester, { en: string; vi: string }> = {
  S1: { en: 'Semester 1', vi: 'Học kỳ 1' },
  S2: { en: 'Semester 2', vi: 'Học kỳ 2' },
  SUMMER: { en: 'Summer term', vi: 'Học kỳ hè' },
};

export const STUDY_YEARS = [1, 2, 3, 4] as const;

export const PREREQ_TYPES = ['PREREQUISITE', 'COREQUISITE', 'PRIOR'] as const;
export type PrereqType = (typeof PREREQ_TYPES)[number];

export const PREREQ_TYPE_LABELS: Record<PrereqType, { en: string; vi: string; hint: string }> = {
  PREREQUISITE: {
    en: 'Prerequisite',
    vi: 'Môn tiên quyết',
    hint: 'Must be passed before you can register.',
  },
  COREQUISITE: {
    en: 'Corequisite',
    vi: 'Môn song hành',
    hint: 'Must be taken in the same term or earlier.',
  },
  PRIOR: {
    en: 'Prior study',
    vi: 'Môn học trước',
    hint: 'Must have been studied before, a pass is not required.',
  },
};

export const DOCUMENT_STATUSES = ['PENDING', 'PUBLISHED', 'REJECTED', 'REMOVED'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, { vi: string; hint: string }> = {
  PENDING: { vi: 'Chờ duyệt', hint: 'Chưa hiện trong thư viện.' },
  PUBLISHED: { vi: 'Đã đăng', hint: 'Mọi người tìm thấy trong thư viện.' },
  REJECTED: { vi: 'Bị từ chối', hint: 'Không đạt yêu cầu, người đăng vẫn thấy.' },
  REMOVED: { vi: 'Đã gỡ', hint: 'Ẩn khỏi thư viện, có thể khôi phục.' },
};

export const ROLES = ['STUDENT', 'MODERATOR', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

/** `short` is the abbreviation shown in the role pill next to a name (Kaned [QTV]). */
export const ROLE_LABELS: Record<Role, { vi: string; short: string; hint: string }> = {
  STUDENT: { vi: 'Sinh viên', short: 'SV', hint: 'Dùng thư viện và công cụ học tập.' },
  MODERATOR: { vi: 'Kiểm duyệt viên', short: 'KDV', hint: 'Duyệt, sửa và gỡ tài liệu.' },
  ADMIN: { vi: 'Quản trị viên', short: 'QTV', hint: 'Toàn quyền: trường, môn, chương trình, người dùng.' },
};

/** Roles that may open the admin area. */
export const STAFF_ROLES: readonly Role[] = ['MODERATOR', 'ADMIN'];

export const REGIONS = ['north', 'central', 'south'] as const;
export type Region = (typeof REGIONS)[number];
export const REGION_LABELS: Record<Region, string> = {
  north: 'Miền Bắc',
  central: 'Miền Trung',
  south: 'Miền Nam',
};

export const UNIVERSITY_KINDS = ['Public', 'Private', 'International'] as const;
export type UniversityKind = (typeof UNIVERSITY_KINDS)[number];
export const UNIVERSITY_KIND_LABELS: Record<UniversityKind, string> = {
  Public: 'Công lập',
  Private: 'Tư thục',
  International: 'Quốc tế',
};

export const DOCUMENT_SORTS = ['relevance', 'downloads', 'views', 'recent', 'rating'] as const;
export type DocumentSort = (typeof DOCUMENT_SORTS)[number];

export const DOCUMENT_SORT_LABELS: Record<DocumentSort, string> = {
  relevance: 'Phù hợp nhất',
  downloads: 'Tải nhiều nhất',
  views: 'Xem nhiều nhất',
  recent: 'Mới nhất',
  rating: 'Đánh giá cao nhất',
};

/**
 * Version of the onboarding notes and privacy terms a new account must accept.
 * Bumping it asks everyone to read and accept again (step 2 of /onboarding).
 */
export const CONSENT_VERSION = '2026-12';
