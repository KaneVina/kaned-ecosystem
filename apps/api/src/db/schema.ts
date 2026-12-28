/**
 * Kaned Ecosystem — database schema (Drizzle ORM / PostgreSQL).
 *
 * The shape follows how a Vietnamese university is organised:
 *   University → Faculty → Major → Subject
 * with a curriculum table (majorSubjects) and a prerequisite graph
 * (subjectPrerequisites). A new module — flashcards, timetable, internships —
 * is a new table pointing at users and subjects; nothing here has to change.
 */
import { relations, sql } from 'drizzle-orm';
import type { ApiKeyDatasets, KagitGuideDto, TranscriptLine, VoteAnswers, VoteFinal, VoteQuestion, VoteSettings } from '@kaned/shared';
import type { AssessmentItem, DeckContent, DeckProgress, MeetDay, MeetSlots, PassCriteriaValues, PassCriterion, PeStoredConfig, Requirement, TimetableSettings, VecSettings } from '@kaned/shared';
import {
  type AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  varchar,
  smallint,
} from 'drizzle-orm/pg-core';

/* ──────────────────────────────── enums ─────────────────────────────── */

export const roleEnum = pgEnum('role', ['STUDENT', 'MODERATOR', 'ADMIN']);
export const documentTypeEnum = pgEnum('document_type', [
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
]);
/**
 * LINK: the document is a URL (Google Slides, Canva, YouTube…) instead of an uploaded file.
 * GITHUB: a GitHub repository, folder or file.
 */
export const fileFormatEnum = pgEnum('file_format', ['PDF', 'DOCX', 'PPTX', 'XLSX', 'HTML', 'MD', 'LINK', 'GITHUB', 'DRAWIO', 'VIDEO']);
export const documentStatusEnum = pgEnum('document_status', [
  'PENDING',
  'PUBLISHED',
  'REJECTED',
  'REMOVED',
]);
export const semesterEnum = pgEnum('semester', ['S1', 'S2', 'SUMMER']);
export const prereqTypeEnum = pgEnum('prereq_type', ['PREREQUISITE', 'COREQUISITE', 'PRIOR']);

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date());

/* ────────────────────────────── academia ────────────────────────────── */

export const universities = pgTable('universities', {
  id: id(),
  code: varchar('code', { length: 16 }).notNull().unique(),
  name: text('name').notNull(),
  nameVi: text('name_vi').notNull(),
  city: text('city').notNull(),
  region: varchar('region', { length: 16 }).notNull().default('south'),
  kind: varchar('kind', { length: 16 }).notNull().default('Public'),
  foundedYear: integer('founded_year'),
  color: varchar('color', { length: 9 }).notNull().default('#4433B4'),
  description: text('description'),
  /** Teaching periods inside a term, e.g. FPT blocks; shown on the upload form. */
  periods: jsonb('periods').$type<string[]>(),
  /** Term an admin marked as current; replaced by the dates once a later term starts. */
  currentTermId: text('current_term_id').references((): AnyPgColumn => academicTerms.id, { onDelete: 'set null' }),
  currentTermPinnedOn: date('current_term_pinned_on'),
  logoUrl: text('logo_url'),
  website: text('website'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** A school's campuses (cơ sở), one marked as the main one. */
export const universityCampuses = pgTable(
  'university_campuses',
  {
    id: id(),
    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    address: varchar('address', { length: 300 }),
    mapUrl: text('map_url'),
    isMain: boolean('is_main').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => ({ uniIdx: index('university_campuses_uni_idx').on(t.universityId, t.sortOrder) }),
);

/** Administrative offices (phòng ban): training, student affairs… Not faculties (khoa). */
export const departments = pgTable('departments', {
  id: id(),
  universityId: text('university_id')
    .notNull()
    .references(() => universities.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 160 }),
  nameEn: varchar('name_en', { length: 160 }),
  code: varchar('code', { length: 32 }),
  description: text('description'),
  email: varchar('email', { length: 160 }),
  phone: varchar('phone', { length: 40 }),
  website: text('website'),
  location: varchar('location', { length: 200 }),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Useful external links of a school (portal, regulations, forms…), shown under "Tài nguyên". */
export const universityResources = pgTable(
  'university_resources',
  {
    id: id(),
    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 160 }).notNull(),
    url: text('url').notNull(),
    category: varchar('category', { length: 16 }).notNull().default('OTHER'),
    description: varchar('description', { length: 500 }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => ({ uniIdx: index('university_resources_uni_idx').on(t.universityId, t.category, t.sortOrder) }),
);

export const faculties = pgTable(
  'faculties',
  {
    id: id(),
    code: varchar('code', { length: 16 }).notNull(),
    name: text('name').notNull(),
    nameVi: text('name_vi').notNull(),
    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => ({
    uniqueCode: uniqueIndex('faculties_university_code_idx').on(t.universityId, t.code),
  }),
);

export const majors = pgTable(
  'majors',
  {
    id: id(),
    code: varchar('code', { length: 16 }).notNull(),
    name: text('name').notNull(),
    nameVi: text('name_vi').notNull(),
    totalCredits: integer('total_credits').notNull().default(145),
    /** Score a subject needs to count as passed. FPT University uses 5.0. */
    passMark: real('pass_mark').notNull().default(5),
    /** Terms in the programme (Kỳ 1…N). A term can exist before it has subjects. */
    termCount: integer('term_count').notNull().default(8),
    facultyId: text('faculty_id')
      .notNull()
      .references(() => faculties.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => ({
    uniqueCode: uniqueIndex('majors_faculty_code_idx').on(t.facultyId, t.code),
  }),
);

/**
 * A school's own calendar terms: "Fall 2025", "HK1 2025–2026", "Học kỳ hè 2026".
 * Each maps onto the shared (schoolYear, semester) pair the library filters on,
 * so universities can name and date their terms however they like.
 */
export const academicTerms = pgTable(
  'academic_terms',
  {
    id: id(),
    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    code: varchar('code', { length: 16 }).notNull(),
    name: text('name').notNull(),
    schoolYear: varchar('school_year', { length: 20 }).notNull(),
    semester: semesterEnum('semester').notNull(),
    startsOn: date('starts_on'),
    endsOn: date('ends_on'),
    createdAt: createdAt(),
  },
  (t) => ({
    uniqueCode: uniqueIndex('academic_terms_university_code_idx').on(t.universityId, t.code),
  }),
);

/** Lecturer directory: looked up by students, linked from documents. */
export const lecturers = pgTable(
  'lecturers',
  {
    id: id(),
    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    /** LECTURER (giảng viên) | STAFF (cán bộ) */
    kind: varchar('kind', { length: 12 }).notNull().default('LECTURER'),
    code: varchar('code', { length: 32 }).notNull(),
    fullName: text('full_name').notNull(),
    /** Bộ môn (lecturers) or office name (staff), kept as text. */
    department: text('department'),
    /** The office (phòng ban) record of a staff member, when linked. */
    departmentId: text('department_id').references((): AnyPgColumn => departments.id, { onDelete: 'set null' }),
    /** MALE | FEMALE | OTHER */
    gender: varchar('gender', { length: 8 }),
    /** YYYY-MM-DD */
    birthDate: varchar('birth_date', { length: 10 }),
    phone: varchar('phone', { length: 32 }),
    email: varchar('email', { length: 160 }),
    description: text('description'),
    /** Portfolio, GitHub, LinkedIn… as { label, url }. */
    links: jsonb('links').$type<Array<{ label: string | null; url: string }>>().notNull().default([]),
    /** Name, code, department and email without accents, lower case, for search. */
    search: text('search').notNull().default(''),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    uniqueCode: uniqueIndex('lecturers_university_code_idx').on(t.universityId, t.code),
    universityIdx: index('lecturers_university_idx').on(t.universityId),
  }),
);

export const subjects = pgTable(
  'subjects',
  {
    id: id(),
    code: varchar('code', { length: 24 }).notNull(),
    name: text('name').notNull(),
    nameVi: text('name_vi').notNull(),
    credits: integer('credits').notNull().default(3),
    description: text('description'),
    assessment: text('assessment'),
    outcomes: text('outcomes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    topics: text('topics')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Extra pass conditions (FE ≥ 4, a Coursera certificate…), evaluated by @kaned/shared. */
    passCriteria: jsonb('pass_criteria').$type<PassCriterion[]>().notNull().default(sql`'[]'::jsonb`),
    /** Graded categories with weights and completion rules, as the syllabus lists them. */
    assessmentScheme: jsonb('assessment_scheme').$type<AssessmentItem[]>().notNull().default(sql`'[]'::jsonb`),
    typicalYear: integer('typical_year'),
    typicalSemester: semesterEnum('typical_semester'),
    /** 1 (easy) to 5 (hardest), from the programme's status table. */
    difficulty: smallint('difficulty'),
    /** A Coursera certificate: 'required' to sit the final, 'bonus' when it also adds a point. */
    coursera: varchar('coursera', { length: 8 }),
    /** Where students take the Coursera course. */
    courseraUrl: text('coursera_url'),
    /** Few or no classes in block 3. */
    block3Rare: boolean('block3_rare').notNull().default(false),
    hardPass: boolean('hard_pass').notNull().default(false),
    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    facultyId: text('faculty_id').references(() => faculties.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    uniqueCode: uniqueIndex('subjects_university_code_idx').on(t.universityId, t.code),
    codeIdx: index('subjects_code_idx').on(t.code),
    facultyIdx: index('subjects_faculty_idx').on(t.facultyId),
  }),
);

/**
 * Folders inside a subject, so a subject's documents can be grouped:
 * "Đề thi" → "Giữa kỳ", "Cuối kỳ". Folders nest (parentId) up to a few levels
 * and keep the order admins give them (position).
 */
export const subjectFolders = pgTable(
  'subject_folders',
  {
    id: id(),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnyPgColumn => subjectFolders.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => ({
    subjectIdx: index('subject_folders_subject_idx').on(t.subjectId),
    parentIdx: index('subject_folders_parent_idx').on(t.parentId),
  }),
);

/** Which subjects a major takes, and in which term. */
export const majorSubjects = pgTable(
  'major_subjects',
  {
    majorId: text('major_id')
      .notNull()
      .references(() => majors.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    termNo: integer('term_no'),
    isRequired: boolean('is_required').notNull().default(true),
    /**
     * Outside the programme: it has no term and no credits towards the degree, but the
     * student must pass it to graduate (physical education, preparatory English…).
     */
    outside: boolean('outside').notNull().default(false),
    /**
     * What a student needs before registering, in this programme. Kept as
     * JSON because the rules are a small tree (pass / score floor /
     * alternatives / N-of-M / max debt / group average) that the shared
     * planner evaluates as a whole.
     */
    requirements: jsonb('requirements').$type<Requirement[]>().notNull().default(sql`'[]'::jsonb`),
    /** Subjects with the same group are alternatives, e.g. thesis or capstone. */
    choiceGroup: varchar('choice_group', { length: 40 }),
    /** Other codes that stand in for this subject (old curricula, transfers); a student takes one of them or this one. */
    alternatives: text('alternatives').array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.majorId, t.subjectId] }),
    subjectIdx: index('major_subjects_subject_idx').on(t.subjectId),
  }),
);

/** "To take `subjectId`, you must first have `requiresId`." */
export const subjectPrerequisites = pgTable(
  'subject_prerequisites',
  {
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    requiresId: text('requires_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    type: prereqTypeEnum('type').notNull().default('PREREQUISITE'),
    /** Minimum score on the 10-point scale; null means the subject must be passed. */
    minScore: real('min_score'),
    note: text('note'),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.subjectId, t.requiresId] }),
    requiresIdx: index('subject_prerequisites_requires_idx').on(t.requiresId),
  }),
);

/* ──────────────────────────────── people ────────────────────────────── */

export const users = pgTable(
  'users',
  {
    id: id(),
    email: varchar('email', { length: 190 }).notNull().unique(),
    name: text('name').notNull(),
    passwordHash: text('password_hash'),
    avatarUrl: text('avatar_url'),
    bio: text('bio'),
    role: roleEnum('role').notNull().default('STUDENT'),
    year: integer('year'),
    /** Student number and class, optional; they fill the exam admit card. */
    studentCode: varchar('student_code', { length: 20 }),
    className: varchar('class_name', { length: 40 }),
    secondaryEmail: varchar('secondary_email', { length: 190 }),
    birthDate: varchar('birth_date', { length: 10 }),
    gender: varchar('gender', { length: 8 }),
    phone: varchar('phone', { length: 24 }),
    universityId: text('university_id').references(() => universities.id, { onDelete: 'set null' }),
    majorId: text('major_id').references(() => majors.id, { onDelete: 'set null' }),
    /** Last heartbeat from an open app tab; "online" means within the last two minutes. */
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true }),
    /** Set once the address is proven: a sign-up code, or an outside provider that vouches for it. */
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    /** Blocked by an admin: no sign-in, and live tokens stop working within a minute. */
    bannedAt: timestamp('banned_at', { withTimezone: true }),
    bannedReason: text('banned_reason'),
    /** Study time kept from page views an admin cleared; added to the live total. */
    archivedSeconds: integer('archived_seconds').notNull().default(0),
    /** Onboarding terms accepted (CONSENT_VERSION) and when; null until a new account accepts. */
    consentVersion: varchar('consent_version', { length: 16 }),
    consentAcceptedAt: timestamp('consent_accepted_at', { withTimezone: true }),
    /** Step 3 of onboarding seen. */
    welcomeSeenAt: timestamp('welcome_seen_at', { withTimezone: true }),
    /** Verification step 1: the student code matched the school's roster (students), or an admin approved. */
    studentVerifiedAt: timestamp('student_verified_at', { withTimezone: true }),
    /** The roster record the account was matched to (one account per record). */
    studentRecordId: text('student_record_id'),
    /** Verification step 2: a Kaned code from someone on Kaned, an admin, or an account older than verification. */
    kanedVerifiedAt: timestamp('kaned_verified_at', { withTimezone: true }),
    /** CODE | ADMIN | LEGACY */
    kanedVerifiedVia: varchar('kaned_verified_via', { length: 8 }),
    /** Whose code brought the account in. */
    invitedById: text('invited_by_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    universityIdx: index('users_university_idx').on(t.universityId),
    lastSeenIdx: index('users_last_seen_idx').on(t.lastSeenAt),
  }),
);

/**
 * Outside accounts (Google, Microsoft, GitHub, Facebook) a user signs in with.
 * One row per provider account; a user has at most one account per provider.
 */
export const userIdentities = pgTable(
  'user_identities',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: varchar('provider', { length: 20 }).notNull(),
    /** The provider's stable id for the account (Google "sub", GitHub user id…). */
    providerUserId: varchar('provider_user_id', { length: 190 }).notNull(),
    email: varchar('email', { length: 190 }),
    emailVerified: boolean('email_verified').notNull().default(false),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => ({
    providerAccount: uniqueIndex('user_identities_provider_account_idx').on(t.provider, t.providerUserId),
    onePerProvider: uniqueIndex('user_identities_user_provider_idx').on(t.userId, t.provider),
  }),
);

/* ─────────────────────────────── activity ───────────────────────────── */

/**
 * One visit: a run of activity from one browser tab. It continues across
 * page loads as long as the tab keeps checking in; 30 minutes of silence
 * starts a new one.
 */
export const activitySessions = pgTable(
  'activity_sessions',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Random id the tab keeps in sessionStorage. */
    clientId: varchar('client_id', { length: 64 }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    /** Seconds the tab was visible and the person was not idle. */
    activeSeconds: integer('active_seconds').notNull().default(0),
    pageCount: integer('page_count').notNull().default(0),
    ip: varchar('ip', { length: 64 }),
    userAgent: varchar('user_agent', { length: 300 }),
    browser: varchar('browser', { length: 40 }),
    os: varchar('os', { length: 40 }),
    device: varchar('device', { length: 20 }),
    /** City/province the browser reported ('Cần Thơ, Việt Nam'); never coordinates. */
    place: varchar('place', { length: 120 }),
    placePrecise: boolean('place_precise').notNull().default(false),
  },
  (t) => ({
    userSeenIdx: index('activity_sessions_user_seen_idx').on(t.userId, t.lastSeenAt),
    clientIdx: index('activity_sessions_client_idx').on(t.userId, t.clientId),
  }),
);

/** One page, document or subject opened during a visit, with how long it was looked at. */
export const pageViews = pgTable(
  'page_views',
  {
    id: id(),
    sessionId: text('session_id')
      .notNull()
      .references(() => activitySessions.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    path: varchar('path', { length: 300 }).notNull(),
    kind: varchar('kind', { length: 20 }).notNull(),
    /** Document id or subject code, when the page is about one. */
    entityId: varchar('entity_id', { length: 120 }),
    /** What the page was called when it was viewed (a title can change later). */
    label: text('label'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    lastPingAt: timestamp('last_ping_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    seconds: integer('seconds').notNull().default(0),
  },
  (t) => ({
    userStartedIdx: index('page_views_user_started_idx').on(t.userId, t.startedAt),
    sessionIdx: index('page_views_session_idx').on(t.sessionId),
    entityIdx: index('page_views_entity_idx').on(t.kind, t.entityId),
  }),
);

/** Things a person did that are worth a line in their history: sign-ins, searches, downloads… */
export const userEvents = pgTable(
  'user_events',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 30 }).notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    ip: varchar('ip', { length: 64 }),
    createdAt: createdAt(),
  },
  (t) => ({
    userCreatedIdx: index('user_events_user_created_idx').on(t.userId, t.createdAt),
    typeCreatedIdx: index('user_events_type_created_idx').on(t.type, t.createdAt),
  }),
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    userAgent: varchar('user_agent', { length: 190 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => ({
    userIdx: index('refresh_tokens_user_idx').on(t.userId),
  }),
);

/* ────────────────────────────── documents ───────────────────────────── */

export const documents = pgTable(
  'documents',
  {
    id: id(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    type: documentTypeEnum('type').notNull(),
    format: fileFormatEnum('format').notNull(),
    status: documentStatusEnum('status').notNull().default('PUBLISHED'),
    /** Language codes (DOCUMENT_LANGUAGES), in display order. Replaced the single `language` column, which is no longer used. */
    languages: text('languages').array().notNull().default(sql`'{vi}'::text[]`),

    fileUrl: text('file_url').notNull(),
    filePublicId: text('file_public_id').notNull(),
    fileBytes: integer('file_bytes').notNull(),
    pages: integer('pages'),
    /** Files in a folder or bundle. A document has a page count or a file count, never both (CHECK documents_one_count_chk). */
    fileCount: integer('file_count'),
    /** Admin-set version number shown on the detail page, e.g. "2.1". */
    version: varchar('version', { length: 16 }),
    thumbnailUrl: text('thumbnail_url'),
    /** The uploader's notes on downloading and using it (GitHub documents). */
    guide: text('guide'),
    /** Lưu hành nội bộ: signed-in members only, original link hidden from viewers. */
    internal: boolean('internal').notNull().default(false),
    /** With internal: may viewers download the file or open the original link. */
    allowDownload: boolean('allow_download').notNull().default(true),
    /** With internal: may viewers use the share button. */
    allowShare: boolean('allow_share').notNull().default(true),
    /** public: listed everywhere · unlisted: only with the link · private: only people added (content_viewers). */
    visibility: varchar('visibility', { length: 10 }).notNull().default('public'),

    year: integer('year').notNull(),
    semester: semesterEnum('semester').notNull(),
    schoolYear: varchar('school_year', { length: 20 }),
    lecturer: varchar('lecturer', { length: 120 }),
    lecturerId: text('lecturer_id').references(() => lecturers.id, { onDelete: 'set null' }),
    period: varchar('period', { length: 40 }),
    academicTermId: text('academic_term_id').references(() => academicTerms.id, { onDelete: 'set null' }),
    /** Optional folder inside the subject; deleting a folder moves its documents up (service) or out. */
    folderId: text('folder_id').references(() => subjectFolders.id, { onDelete: 'set null' }),

    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
    uploaderId: text('uploader_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),

    downloads: integer('downloads').notNull().default(0),
    views: integer('views').notNull().default(0),
    ratingAvg: real('rating_avg').notNull().default(0),
    ratingCount: integer('rating_count').notNull().default(0),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    subjectIdx: index('documents_subject_idx').on(t.subjectId),
    universityIdx: index('documents_university_idx').on(t.universityId),
    uploaderIdx: index('documents_uploader_idx').on(t.uploaderId),
    lecturerIdx: index('documents_lecturer_idx').on(t.lecturerId),
    typeIdx: index('documents_type_idx').on(t.type),
    downloadsIdx: index('documents_downloads_idx').on(t.downloads),
    statusCreatedIdx: index('documents_status_created_idx').on(t.status, t.createdAt),
    folderIdx: index('documents_folder_idx').on(t.folderId),
    oneCount: check('documents_one_count_chk', sql`${t.pages} IS NULL OR ${t.fileCount} IS NULL`),
  }),
);

export const tags = pgTable('tags', {
  id: id(),
  name: text('name').notNull(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
});

export const documentTags = pgTable(
  'document_tags',
  {
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.documentId, t.tagId] }),
    tagIdx: index('document_tags_tag_idx').on(t.tagId),
  }),
);

export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    score: integer('score').notNull(),
    comment: text('comment').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    uniquePair: uniqueIndex('reviews_user_document_idx').on(t.userId, t.documentId),
    documentIdx: index('reviews_document_idx').on(t.documentId),
  }),
);

export const bookmarks = pgTable(
  'bookmarks',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.documentId] }),
    documentIdx: index('bookmarks_document_idx').on(t.documentId),
  }),
);

export const collections = pgTable(
  'collections',
  {
    id: id(),
    name: varchar('name', { length: 60 }).notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => ({
    uniqueName: uniqueIndex('collections_user_name_idx').on(t.userId, t.name),
  }),
);

export const collectionItems = pgTable(
  'collection_items',
  {
    collectionId: text('collection_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    addedAt: createdAt(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.collectionId, t.documentId] }),
  }),
);

/* ──────────────────────────────── grades ────────────────────────────── */

export const grades = pgTable(
  'grades',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    score10: doublePrecision('score_10'),
    termNo: integer('term_no'),
    inProgress: boolean('in_progress').notNull().default(false),
    /** The alternative code actually taken in place of this subject, if any. */
    takenAs: varchar('taken_as', { length: 24 }),
    /** Component scores and ticked tasks, keyed by the subject's pass criterion id. */
    criteria: jsonb('criteria').$type<PassCriteriaValues>().notNull().default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.subjectId] }),
  }),
);

/** Six-digit codes sent by email (sign-up, verifying an address). Only a hash is kept. */
export const emailOtps = pgTable(
  'email_otps',
  {
    id: id(),
    email: varchar('email', { length: 190 }).notNull(),
    purpose: varchar('purpose', { length: 16 }).notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => ({ emailIdx: index('email_otps_email_idx').on(t.email, t.purpose) }),
);

/* ─────────────────────────────── decks ──────────────────────────────── */

/**
 * Bộ đề ôn tập for a subject, written in the Kaned deck format. The file is
 * kept as written (source) beside what was read from it (content).
 */
export const decks = pgTable(
  'decks',
  {
    id: id(),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    /** PUBLISHED | DRAFT */
    status: varchar('status', { length: 12 }).notNull().default('PUBLISHED'),
    /** public · unlisted (link only) · private (people added in content_viewers). */
    visibility: varchar('visibility', { length: 10 }).notNull().default('public'),
    source: text('source').notNull(),
    content: jsonb('content').$type<DeckContent>().notNull(),
    questionCount: integer('question_count').notNull().default(0),
    tipCount: integer('tip_count').notNull().default(0),
    chapterCount: integer('chapter_count').notNull().default(0),
    /** Newest exam term tagged in the content ("FA26"), derived on every save; '' when nothing is tagged, null until worked out. */
    latestTerm: varchar('latest_term', { length: 8 }),
    /** Locked until the learner holds a certificate in every one of these subjects (or enters a K-Key). */
    lockCertSubjectIds: text('lock_cert_subject_ids').array().notNull().default(sql`'{}'::text[]`),
    /** Locked until the learner enters the deck's current K-Key (or holds the certificates above). */
    lockKey: boolean('lock_key').notNull().default(false),
    createdById: text('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    subjectIdx: index('decks_subject_idx').on(t.subjectId),
  }),
);

/** One learner's progress in one deck, with counts kept beside it for lists. */
export const deckProgress = pgTable(
  'deck_progress',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deckId: text('deck_id')
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    state: jsonb('state').$type<DeckProgress>().notNull(),
    seen: integer('seen').notNull().default(0),
    ok: integer('ok').notNull().default(0),
    bad: integer('bad').notNull().default(0),
    marked: integer('marked').notNull().default(0),
    /** Study sessions: a save 30 minutes or more after the last one starts a new session. */
    sessions: integer('sessions').notNull().default(1),
    /** Answers given in total (right + wrong, every question). */
    answers: integer('answers').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.deckId] }),
    deckIdx: index('deck_progress_deck_idx').on(t.deckId),
  }),
);

/** A learner's study settings, so they follow the account across devices. `data.at` decides which copy is newer. */
export const deckSettings = pgTable('deck_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  updatedAt: updatedAt(),
});

/** The one live K-Key of a locked deck: six letters and digits, good for three minutes and one use. */
export const deckKeys = pgTable('deck_keys', {
  deckId: text('deck_id')
    .primaryKey()
    .references(() => decks.id, { onDelete: 'cascade' }),
  key: varchar('key', { length: 6 }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

/** Learners who opened a locked deck with a K-Key: open for good. */
export const deckUnlocks = pgTable(
  'deck_unlocks',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deckId: text('deck_id')
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.userId, t.deckId] }) }),
);

/** Wrong K-Keys per learner and deck, counted in a ten-minute window. */
export const deckKeyTries = pgTable(
  'deck_key_tries',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deckId: text('deck_id')
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    misses: integer('misses').notNull().default(0),
    since: timestamp('since', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.userId, t.deckId] }) }),
);

/** Decks a learner starred to keep under "Đang học" before (or without) studying them. */
export const deckStars = pgTable(
  'deck_stars',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deckId: text('deck_id')
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.userId, t.deckId] }) }),
);

/**
 * What learners do inside a deck: answers (with time taken), study settings
 * they change, modes and filters they use. Read by admins to tune decks.
 */
export const deckEvents = pgTable(
  'deck_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deckId: text('deck_id')
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 16 }).notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    deckAt: index('deck_events_deck_at_idx').on(t.deckId, t.at),
    userAt: index('deck_events_user_at_idx').on(t.userId, t.at),
  }),
);

/** Eye-break reminders: shown, then rested (took the 20 s break) or snoozed. */
export const eyeBreaks = pgTable(
  'eye_breaks',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 12 }).notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ userAt: index('eye_breaks_user_at_idx').on(t.userId, t.at) }),
);

/* ─────────────────────────────── admin ──────────────────────────────── */

/** What admins changed and when — the dashboard's activity feed. */
export const adminActivity = pgTable(
  'admin_activity',
  {
    id: id(),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    /** create | update | delete | publish | reject | remove | role */
    action: varchar('action', { length: 24 }).notNull(),
    /** university | faculty | major | term | subject | curriculum | document | user */
    entity: varchar('entity', { length: 24 }).notNull(),
    entityId: text('entity_id'),
    summary: text('summary').notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    createdIdx: index('admin_activity_created_idx').on(t.createdAt),
  }),
);

/**
 * Idempotency-Key ledger. A state-changing request carries a client-chosen
 * key; the first request with that key runs and its response is kept here, and
 * any repeat (a double click, a retry after a dropped connection) gets the
 * same response back instead of running twice. Keys are per caller and expire.
 */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    /** The caller: a user id, or "ip:<address>" for anonymous calls. */
    scope: varchar('scope', { length: 80 }).notNull(),
    key: varchar('key', { length: 255 }).notNull(),
    method: varchar('method', { length: 8 }).notNull(),
    path: text('path').notNull(),
    /** sha256 of method, path and body: the same key must mean the same request. */
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    /** processing while the first request runs, then done. */
    state: varchar('state', { length: 12 }).notNull().default('processing'),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body'),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.scope, t.key] }),
    expiresIdx: index('idempotency_keys_expires_idx').on(t.expiresAt),
  }),
);

/** Small key/value store for the app itself, e.g. which seed version ran. */
export const appMeta = pgTable('app_meta', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: text('value').notNull(),
  updatedAt: updatedAt(),
});

/* ─────────────────────────────── relations ──────────────────────────── */

export const universityRelations = relations(universities, ({ many }) => ({
  faculties: many(faculties),
  terms: many(academicTerms),
  subjects: many(subjects),
  documents: many(documents),
  users: many(users),
}));

export const facultyRelations = relations(faculties, ({ one, many }) => ({
  university: one(universities, {
    fields: [faculties.universityId],
    references: [universities.id],
  }),
  majors: many(majors),
  subjects: many(subjects),
}));

export const majorRelations = relations(majors, ({ one, many }) => ({
  faculty: one(faculties, { fields: [majors.facultyId], references: [faculties.id] }),
  curriculum: many(majorSubjects),
  users: many(users),
}));

export const subjectRelations = relations(subjects, ({ one, many }) => ({
  university: one(universities, {
    fields: [subjects.universityId],
    references: [universities.id],
  }),
  faculty: one(faculties, { fields: [subjects.facultyId], references: [faculties.id] }),
  curriculum: many(majorSubjects),
  documents: many(documents),
  grades: many(grades),
  prerequisites: many(subjectPrerequisites, { relationName: 'subjectRequires' }),
  unlocks: many(subjectPrerequisites, { relationName: 'subjectUnlocks' }),
}));

export const subjectFolderRelations = relations(subjectFolders, ({ one, many }) => ({
  subject: one(subjects, { fields: [subjectFolders.subjectId], references: [subjects.id] }),
  documents: many(documents),
}));

export const academicTermRelations = relations(academicTerms, ({ one, many }) => ({
  university: one(universities, {
    fields: [academicTerms.universityId],
    references: [universities.id],
  }),
  documents: many(documents),
}));

export const adminActivityRelations = relations(adminActivity, ({ one }) => ({
  actor: one(users, { fields: [adminActivity.actorId], references: [users.id] }),
}));

export const majorSubjectRelations = relations(majorSubjects, ({ one }) => ({
  major: one(majors, { fields: [majorSubjects.majorId], references: [majors.id] }),
  subject: one(subjects, { fields: [majorSubjects.subjectId], references: [subjects.id] }),
}));

export const subjectPrerequisiteRelations = relations(subjectPrerequisites, ({ one }) => ({
  subject: one(subjects, {
    fields: [subjectPrerequisites.subjectId],
    references: [subjects.id],
    relationName: 'subjectRequires',
  }),
  requires: one(subjects, {
    fields: [subjectPrerequisites.requiresId],
    references: [subjects.id],
    relationName: 'subjectUnlocks',
  }),
}));

export const userRelations = relations(users, ({ one, many }) => ({
  university: one(universities, { fields: [users.universityId], references: [universities.id] }),
  major: one(majors, { fields: [users.majorId], references: [majors.id] }),
  documents: many(documents),
  bookmarks: many(bookmarks),
  reviews: many(reviews),
  grades: many(grades),
  collections: many(collections),
  identities: many(userIdentities),
  activitySessions: many(activitySessions),
  pageViews: many(pageViews),
  events: many(userEvents),
}));

export const activitySessionRelations = relations(activitySessions, ({ one, many }) => ({
  user: one(users, { fields: [activitySessions.userId], references: [users.id] }),
  views: many(pageViews),
}));

export const pageViewRelations = relations(pageViews, ({ one }) => ({
  session: one(activitySessions, { fields: [pageViews.sessionId], references: [activitySessions.id] }),
  user: one(users, { fields: [pageViews.userId], references: [users.id] }),
}));

export const userEventRelations = relations(userEvents, ({ one }) => ({
  user: one(users, { fields: [userEvents.userId], references: [users.id] }),
}));

export const userIdentityRelations = relations(userIdentities, ({ one }) => ({
  user: one(users, { fields: [userIdentities.userId], references: [users.id] }),
}));

export const documentRelations = relations(documents, ({ one, many }) => ({
  university: one(universities, {
    fields: [documents.universityId],
    references: [universities.id],
  }),
  subject: one(subjects, { fields: [documents.subjectId], references: [subjects.id] }),
  subjectLinks: many(documentSubjects),
  lecturerLinks: many(documentLecturers),
  uploader: one(users, { fields: [documents.uploaderId], references: [users.id] }),
  term: one(academicTerms, { fields: [documents.academicTermId], references: [academicTerms.id] }),
  folder: one(subjectFolders, { fields: [documents.folderId], references: [subjectFolders.id] }),
  lecturerRef: one(lecturers, { fields: [documents.lecturerId], references: [lecturers.id] }),
  tags: many(documentTags),
  reviews: many(reviews),
  bookmarks: many(bookmarks),
}));

export const documentTagRelations = relations(documentTags, ({ one }) => ({
  document: one(documents, { fields: [documentTags.documentId], references: [documents.id] }),
  tag: one(tags, { fields: [documentTags.tagId], references: [tags.id] }),
}));

export const tagRelations = relations(tags, ({ many }) => ({
  documents: many(documentTags),
}));

export const reviewRelations = relations(reviews, ({ one }) => ({
  user: one(users, { fields: [reviews.userId], references: [users.id] }),
  document: one(documents, { fields: [reviews.documentId], references: [documents.id] }),
}));

export const bookmarkRelations = relations(bookmarks, ({ one }) => ({
  user: one(users, { fields: [bookmarks.userId], references: [users.id] }),
  document: one(documents, { fields: [bookmarks.documentId], references: [documents.id] }),
}));

export const collectionRelations = relations(collections, ({ one, many }) => ({
  user: one(users, { fields: [collections.userId], references: [users.id] }),
  items: many(collectionItems),
}));

export const collectionItemRelations = relations(collectionItems, ({ one }) => ({
  collection: one(collections, {
    fields: [collectionItems.collectionId],
    references: [collections.id],
  }),
  document: one(documents, { fields: [collectionItems.documentId], references: [documents.id] }),
}));

export const deckRelations = relations(decks, ({ one, many }) => ({
  subject: one(subjects, { fields: [decks.subjectId], references: [subjects.id] }),
  createdBy: one(users, { fields: [decks.createdById], references: [users.id] }),
  progress: many(deckProgress),
}));

export const deckProgressRelations = relations(deckProgress, ({ one }) => ({
  user: one(users, { fields: [deckProgress.userId], references: [users.id] }),
  deck: one(decks, { fields: [deckProgress.deckId], references: [decks.id] }),
}));

export const gradeRelations = relations(grades, ({ one }) => ({
  user: one(users, { fields: [grades.userId], references: [users.id] }),
  subject: one(subjects, { fields: [grades.subjectId], references: [subjects.id] }),
}));

/* ──────────────────────────────── types ─────────────────────────────── */

export type UserRow = typeof users.$inferSelect;
export type UserIdentityRow = typeof userIdentities.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type SubjectRow = typeof subjects.$inferSelect;
export type UniversityRow = typeof universities.$inferSelect;
export type MajorRow = typeof majors.$inferSelect;
export type GradeRow = typeof grades.$inferSelect;
export type AcademicTermRow = typeof academicTerms.$inferSelect;
export type FacultyRow = typeof faculties.$inferSelect;
export type SubjectFolderRow = typeof subjectFolders.$inferSelect;
export type DeckRow = typeof decks.$inferSelect;

export const lecturerRelations = relations(lecturers, ({ one, many }) => ({
  university: one(universities, { fields: [lecturers.universityId], references: [universities.id] }),
  documents: many(documents),
}));


/* ───────────────────────── VEC – Virtual Exam Center ─────────────────────────
 * Server-held exam sessions. Correct answers live only in vecSessionQuestions
 * and are never selected for a candidate. See docs/vec for the full spec.
 */

export const vecSessions = pgTable(
  'vec_sessions',
  {
    id: id(),
    hostId: text('host_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** FE (multiple choice) | PE (practical, planned) */
    kind: varchar('kind', { length: 2 }).notNull().default('FE'),
    title: text('title').notNull(),
    description: text('description'),
    instructions: text('instructions'),
    lecturerDisplay: text('lecturer_display').notNull(),
    subjectCode: varchar('subject_code', { length: 24 }).notNull(),
    subjectName: text('subject_name').notNull(),
    universityId: text('university_id'),
    deckId: text('deck_id'),
    /** The questions came from an uploaded .md file that was not kept. */
    ephemeral: boolean('ephemeral').notNull().default(false),
    roomCode: varchar('room_code', { length: 7 }).notNull(),
    otpEnc: text('otp_enc'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    durationMin: integer('duration_min').notNull(),
    lobbyOpenMin: integer('lobby_open_min').notNull().default(15),
    lateJoinMin: integer('late_join_min').notNull().default(10),
    /** PAUSED | ENDED | CANCELLED | DELETING; null means "follow the clock". */
    statusOverride: varchar('status_override', { length: 12 }),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    pausedTotalSec: integer('paused_total_sec').notNull().default(0),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    endReason: varchar('end_reason', { length: 16 }),
    questionCount: integer('question_count').notNull().default(0),
    settings: jsonb('settings').$type<VecSettings>().notNull(),
    /** PE rooms: exam code, paper, materials and submission rules. */
    pe: jsonb('pe').$type<PeStoredConfig>(),
    resultsReleasedAt: timestamp('results_released_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    hostIdx: index('vec_sessions_host_idx').on(t.hostId, t.startsAt),
    expiresIdx: index('vec_sessions_expires_idx').on(t.expiresAt),
    activeCodeIdx: uniqueIndex('vec_active_room_code')
      .on(t.roomCode)
      .where(sql`${t.statusOverride} IS NULL OR ${t.statusOverride} = 'PAUSED'`),
  }),
);

/** Frozen copy of the questions, with the answer key. Only the server reads `answers`. */
export const vecSessionQuestions = pgTable(
  'vec_session_questions',
  {
    sessionId: text('session_id')
      .notNull()
      .references(() => vecSessions.id, { onDelete: 'cascade' }),
    qid: varchar('qid', { length: 24 }).notNull(),
    position: integer('position').notNull(),
    chapter: integer('chapter').notNull().default(0),
    kind: varchar('kind', { length: 8 }).notNull(),
    text: text('text').notNull(),
    options: jsonb('options').$type<string[]>().notNull(),
    answers: jsonb('answers').$type<number[]>().notNull(),
    canShuffle: boolean('can_shuffle').notNull().default(true),
    explain: text('explain'),
    note: text('note'),
  },
  (t) => ({ pk: primaryKey({ columns: [t.sessionId, t.qid] }) }),
);

export const vecParticipants = pgTable(
  'vec_participants',
  {
    sessionId: text('session_id')
      .notNull()
      .references(() => vecSessions.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** What the candidate typed in step 1, plus the original account name for comparison. */
    candidateInfo: jsonb('candidate_info').$type<Record<string, string>>().notNull(),
    consentedAt: timestamp('consented_at', { withTimezone: true }).notNull().defaultNow(),
    extraRetakes: integer('extra_retakes').notNull().default(0),
    retakesUsed: integer('retakes_used').notNull().default(0),
    countedScore10: doublePrecision('counted_score10'),
    countedAttemptNo: integer('counted_attempt_no'),
    retakeRequestedAt: timestamp('retake_requested_at', { withTimezone: true }),
    retakeRequestNote: text('retake_request_note'),
    retakeApprovedAt: timestamp('retake_approved_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    firstIp: varchar('first_ip', { length: 64 }),
    firstUaHash: varchar('first_ua_hash', { length: 32 }),
  },
  (t) => ({ pk: primaryKey({ columns: [t.sessionId, t.userId] }) }),
);

export const vecAttempts = pgTable(
  'vec_attempts',
  {
    id: id(),
    sessionId: text('session_id')
      .notNull()
      .references(() => vecSessions.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    attemptNo: integer('attempt_no').notNull().default(1),
    countsTowardLimit: boolean('counts_toward_limit').notNull().default(true),
    state: varchar('state', { length: 16 }).notNull().default('LOBBY'),
    /** Optimistic lock for lecturer actions. */
    version: integer('version').notNull().default(0),
    paperCode: varchar('paper_code', { length: 6 }).notNull(),
    seed: text('seed').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    pausedBaseSec: integer('paused_base_sec').notNull().default(0),
    timeBonusSec: integer('time_bonus_sec').notNull().default(0),
    submitReason: varchar('submit_reason', { length: 16 }),
    lockReason: text('lock_reason'),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    resumedAt: timestamp('resumed_at', { withTimezone: true }),
    answeredCount: integer('answered_count').notNull().default(0),
    flaggedCount: integer('flagged_count').notNull().default(0),
    currentIndex: integer('current_index').notNull().default(0),
    correctCount: integer('correct_count'),
    wrongCount: integer('wrong_count'),
    blankCount: integer('blank_count'),
    score10: doublePrecision('score10'),
    gradeLabel: varchar('grade_label', { length: 16 }),
    passed: boolean('passed'),
    gradedAt: timestamp('graded_at', { withTimezone: true }),
    violationLock: integer('violation_lock').notNull().default(0),
    violationWarn: integer('violation_warn').notNull().default(0),
    violationLog: integer('violation_log').notNull().default(0),
    riskScore: integer('risk_score').notNull().default(0),
    ipAtStart: varchar('ip_at_start', { length: 64 }),
    uaHash: varchar('ua_hash', { length: 32 }),
    /** One exam connection per attempt: a second tab or device is refused. */
    connectionId: text('connection_id'),
    connectionAt: timestamp('connection_at', { withTimezone: true }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    fullscreen: boolean('fullscreen'),
    visible: boolean('visible'),
    focused: boolean('focused'),
    lastIp: varchar('last_ip', { length: 64 }),
    /** PE: the lecturer's note to the candidate, who graded, and when the candidate closed the room. */
    gradeNote: text('grade_note'),
    gradedBy: text('graded_by').references(() => users.id, { onDelete: 'set null' }),
    peClosedAt: timestamp('pe_closed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    // One live attempt per account, even under a race (CAN-R1).
    oneActive: uniqueIndex('vec_one_active_attempt_per_user')
      .on(t.userId)
      .where(sql`${t.state} IN ('LOBBY', 'IN_PROGRESS', 'SUSPENDED')`),
    attemptNo: uniqueIndex('vec_attempt_no_idx').on(t.sessionId, t.userId, t.attemptNo),
    sessionState: index('vec_attempts_session_state_idx').on(t.sessionId, t.state),
  }),
);

export const vecAttemptAnswers = pgTable(
  'vec_attempt_answers',
  {
    attemptId: text('attempt_id')
      .notNull()
      .references(() => vecAttempts.id, { onDelete: 'cascade' }),
    qid: varchar('qid', { length: 24 }).notNull(),
    /** Indexes into the original options, translated from the opaque ids. */
    selected: jsonb('selected').$type<number[]>().notNull(),
    flagged: boolean('flagged').notNull().default(false),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    answeredAt: timestamp('answered_at', { withTimezone: true }).notNull().defaultNow(),
    lateSync: boolean('late_sync').notNull().default(false),
  },
  (t) => ({ pk: primaryKey({ columns: [t.attemptId, t.qid] }) }),
);

export const vecAttemptEvents = pgTable(
  'vec_attempt_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => vecAttempts.id, { onDelete: 'cascade' }),
    sessionId: text('session_id')
      .notNull()
      .references(() => vecSessions.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 32 }).notNull(),
    severity: varchar('severity', { length: 8 }).notNull().default('INFO'),
    data: jsonb('data').$type<Record<string, unknown>>(),
    actorId: text('actor_id'),
    createdAt: createdAt(),
  },
  (t) => ({
    sessionIdx: index('vec_events_session_id_idx').on(t.sessionId, t.id),
    attemptIdx: index('vec_events_attempt_idx').on(t.attemptId, t.id),
  }),
);

export const vecUnlockRequests = pgTable(
  'vec_unlock_requests',
  {
    id: id(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => vecAttempts.id, { onDelete: 'cascade' }),
    sessionId: text('session_id')
      .notNull()
      .references(() => vecSessions.id, { onDelete: 'cascade' }),
    /** UNLOCK | RETAKE */
    kind: varchar('kind', { length: 8 }).notNull().default('UNLOCK'),
    reason: text('reason').notNull().default(''),
    /** PENDING | APPROVED | DENIED | REDO */
    status: varchar('status', { length: 8 }).notNull().default('PENDING'),
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => ({ sessionIdx: index('vec_unlock_session_idx').on(t.sessionId, t.status) }),
);

export const vecMessages = pgTable(
  'vec_messages',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => vecSessions.id, { onDelete: 'cascade' }),
    /** null = the whole room */
    attemptId: text('attempt_id').references(() => vecAttempts.id, { onDelete: 'cascade' }),
    senderId: text('sender_id'),
    kind: varchar('kind', { length: 8 }).notNull().default('ANNOUNCE'),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => ({ sessionIdx: index('vec_messages_session_idx').on(t.sessionId, t.id) }),
);

/** Lecturer and admin actions. Survives a session delete only as an anonymous tombstone. */
export const vecAudit = pgTable(
  'vec_audit',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    sessionId: text('session_id'),
    actorId: text('actor_id'),
    action: varchar('action', { length: 40 }).notNull(),
    target: text('target'),
    data: jsonb('data').$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => ({ sessionIdx: index('vec_audit_session_idx').on(t.sessionId, t.id) }),
);

/** Wrong room codes and OTPs, to slow down guessing. Kept 24 hours. */
export const vecJoinAttempts = pgTable(
  'vec_join_attempts',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: text('user_id').notNull(),
    ip: varchar('ip', { length: 64 }),
    kind: varchar('kind', { length: 4 }).notNull(),
    key: varchar('key', { length: 40 }),
    ok: boolean('ok').notNull(),
    createdAt: createdAt(),
  },
  (t) => ({ userIdx: index('vec_join_attempts_user_idx').on(t.userId, t.createdAt) }),
);

/**
 * Every stored file of a PE room: paper and materials the lecturer uploaded, and the
 * candidates' solutions. A row without a session (a draft, or a room that is gone)
 * has its stored file removed by the scheduler after a day.
 */
export const vecFiles = pgTable(
  'vec_files',
  {
    id: id(),
    sessionId: text('session_id').references(() => vecSessions.id, { onDelete: 'set null' }),
    attemptId: text('attempt_id').references(() => vecAttempts.id, { onDelete: 'set null' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** PAPER | MATERIAL | SUBMISSION */
    role: varchar('role', { length: 12 }).notNull(),
    name: text('name').notNull(),
    format: varchar('format', { length: 12 }).notNull(),
    bytes: bigint('bytes', { mode: 'number' }).notNull(),
    sha256: varchar('sha256', { length: 64 }),
    /** CLOUDINARY | DISK */
    storage: varchar('storage', { length: 12 }).notNull(),
    storageKey: text('storage_key').notNull(),
    /** PENDING | READY */
    status: varchar('status', { length: 10 }).notNull().default('PENDING'),
    createdAt: createdAt(),
    readyAt: timestamp('ready_at', { withTimezone: true }),
  },
  (t) => ({ sessionIdx: index('vec_files_session_idx').on(t.sessionId) }),
);

export const vecSubmissions = pgTable(
  'vec_submissions',
  {
    id: id(),
    sessionId: text('session_id')
      .notNull()
      .references(() => vecSessions.id, { onDelete: 'cascade' }),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => vecAttempts.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    no: integer('no').notNull(),
    fileId: text('file_id').references(() => vecFiles.id, { onDelete: 'set null' }),
    path: text('path').notNull(),
    fileName: text('file_name').notNull(),
    fileCount: integer('file_count').notNull(),
    bytes: bigint('bytes', { mode: 'number' }).notNull(),
    sha256: varchar('sha256', { length: 64 }).notNull(),
    note: text('note'),
    late: boolean('late').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => ({
    noIdx: uniqueIndex('vec_submissions_no_idx').on(t.attemptId, t.no),
    sessionIdx: index('vec_submissions_session_idx').on(t.sessionId),
  }),
);

export type VecFileRow = typeof vecFiles.$inferSelect;
export type VecSessionRow = typeof vecSessions.$inferSelect;
export type VecAttemptRow = typeof vecAttempts.$inferSelect;
export type VecParticipantRow = typeof vecParticipants.$inferSelect;
export type VecQuestionRow = typeof vecSessionQuestions.$inferSelect;

/* ───────────── Legacy meetings (copied into votes by migration 0049) ───────────── */

export const meetEvents = pgTable(
  'meet_events',
  {
    id: id(),
    /** The public link: /m/<slug>, no sign-in needed. */
    slug: varchar('slug', { length: 16 }).notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 120 }).notNull(),
    description: text('description').notNull().default(''),
    location: varchar('location', { length: 200 }).notNull().default(''),
    /** WEEKLY (Monday…Sunday of a usual week) or DATES (calendar dates) */
    mode: varchar('mode', { length: 8 }).notNull(),
    days: jsonb('days').$type<MeetDay[]>().notNull(),
    slotMin: integer('slot_min').notNull(),
    durationMin: integer('duration_min').notNull(),
    blocked: jsonb('blocked').$type<MeetSlots>().notNull().default({}),
    blockedLabel: varchar('blocked_label', { length: 60 }).notNull().default('Lịch học'),
    /** OPEN | FINAL */
    status: varchar('status', { length: 8 }).notNull().default('OPEN'),
    final: jsonb('final').$type<{ day: string; start: number; end: number; note: string; at: number }>(),
    /** Goes up on every change, so open pages know when to refresh. */
    version: integer('version').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => ({
    slugIdx: uniqueIndex('meet_events_slug_idx').on(t.slug),
    ownerIdx: index('meet_events_owner_idx').on(t.ownerId, t.updatedAt),
  }),
);

export const meetParticipants = pgTable(
  'meet_participants',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => meetEvents.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 40 }).notNull(),
    /** The name folded (no accents, lower case): one person per name in an event. */
    nameKey: varchar('name_key', { length: 60 }).notNull(),
    /** sha256 of the secret kept in the answerer's browser. */
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    pinHash: varchar('pin_hash', { length: 64 }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    free: jsonb('free').$type<MeetSlots>().notNull().default({}),
    busy: jsonb('busy').$type<MeetSlots>().notNull().default({}),
    busyNote: varchar('busy_note', { length: 80 }).notNull().default(''),
    savedAt: timestamp('saved_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    nameIdx: uniqueIndex('meet_participants_name_idx').on(t.eventId, t.nameKey),
    tokenIdx: index('meet_participants_token_idx').on(t.tokenHash),
  }),
);

/* ───────────────────────── Biểu quyết cộng đồng ───────────────────────── */

/** A poll or small form shared by link (/m/<slug>). Old "Hẹn họp nhóm" meetings were copied in (legacy_meet_id). */
export const votes = pgTable(
  'votes',
  {
    id: id(),
    slug: varchar('slug', { length: 16 }).notNull(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The group (task group) whose members are expected to answer. */
    communityId: text('community_id').references(() => taskGroups.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    questions: jsonb('questions').$type<VoteQuestion[]>().notNull(),
    settings: jsonb('settings').$type<Partial<VoteSettings>>().notNull().default({}),
    /** draft | open | closed */
    status: varchar('status', { length: 8 }).notNull().default('open'),
    deadline: timestamp('deadline', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** Confirmed meeting time per "Chọn thời gian họp" question, with who confirmed it and when. */
    final: jsonb('final').$type<Record<string, VoteFinal>>().notNull().default({}),
    version: integer('version').notNull().default(1),
    reminded24hAt: timestamp('reminded_24h_at', { withTimezone: true }),
    lastRemindAt: timestamp('last_remind_at', { withTimezone: true }),
    notifiedVotesAt: timestamp('notified_votes_at', { withTimezone: true }),
    legacyMeetId: text('legacy_meet_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    slugIdx: uniqueIndex('votes_slug_idx').on(t.slug),
    ownerIdx: index('votes_owner_idx').on(t.ownerId, t.updatedAt),
    communityIdx: index('votes_community_idx').on(t.communityId),
    deadlineIdx: index('votes_deadline_idx').on(t.status, t.deadline),
  }),
);

/** One identity per vote: a Kaned account, or a guest's browser token with a name (and an optional PIN). */
export const voteVoters = pgTable(
  'vote_voters',
  {
    id: id(),
    voteId: text('vote_id')
      .notNull()
      .references(() => votes.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    tokenHash: varchar('token_hash', { length: 64 }),
    name: varchar('name', { length: 60 }).notNull(),
    nameKey: varchar('name_key', { length: 80 }).notNull(),
    pinHash: varchar('pin_hash', { length: 64 }),
    pinFails: integer('pin_fails').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    nameIdx: uniqueIndex('vote_voters_name_idx').on(t.voteId, t.nameKey),
    tokenIdx: index('vote_voters_token_idx').on(t.tokenHash),
    userIdx: index('vote_voters_user_idx').on(t.userId),
  }),
);

/** One response per identity, changed in place when changes are allowed. */
export const voteResponses = pgTable(
  'vote_responses',
  {
    voterId: text('voter_id')
      .primaryKey()
      .references(() => voteVoters.id, { onDelete: 'cascade' }),
    voteId: text('vote_id')
      .notNull()
      .references(() => votes.id, { onDelete: 'cascade' }),
    answers: jsonb('answers').$type<VoteAnswers>().notNull(),
    changes: integer('changes').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ voteIdx: index('vote_responses_vote_idx').on(t.voteId) }),
);

/** "Bạn là ai": a name of the creator's list taken by one voter, kept with its own PIN. */
export const voteClaims = pgTable(
  'vote_claims',
  {
    voteId: text('vote_id')
      .notNull()
      .references(() => votes.id, { onDelete: 'cascade' }),
    questionId: varchar('question_id', { length: 24 }).notNull(),
    entryId: varchar('entry_id', { length: 24 }).notNull(),
    voterId: text('voter_id')
      .notNull()
      .references(() => voteVoters.id, { onDelete: 'cascade' }),
    pinHash: varchar('pin_hash', { length: 64 }).notNull(),
    pinFails: integer('pin_fails').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => ({ pk: primaryKey({ name: 'vote_claims_pk', columns: [t.voteId, t.questionId, t.entryId] }) }),
);

/** What happened to a vote, for the creator's timeline. */
export const voteActivity = pgTable(
  'vote_activity',
  {
    id: id(),
    voteId: text('vote_id')
      .notNull()
      .references(() => votes.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 16 }).notNull(),
    text: varchar('text', { length: 300 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => ({ voteIdx: index('vote_activity_vote_idx').on(t.voteId, t.createdAt) }),
);

/** In-app notifications for one account (new votes on your poll, a deadline close, a confirmed time…). */
export const userNotifications = pgTable(
  'user_notifications',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 24 }).notNull(),
    refId: text('ref_id'),
    title: varchar('title', { length: 200 }).notNull(),
    body: varchar('body', { length: 400 }).notNull().default(''),
    link: varchar('link', { length: 300 }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => ({ userIdx: index('user_notifications_user_idx').on(t.userId, t.createdAt) }),
);

/** Browsers and installed apps that asked for the daily schedule notification. One address belongs to one account. */
export const pushDevices = pgTable(
  'push_devices',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Where the browser's push service takes messages for this device, and the keys they are encrypted with. */
    endpoint: text('endpoint').notNull().unique(),
    p256dh: varchar('p256dh', { length: 100 }).notNull(),
    auth: varchar('auth', { length: 40 }).notNull(),
    label: varchar('label', { length: 60 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => ({ userIdx: index('push_devices_user_idx').on(t.userId) }),
);

/** When and about what an account is reminded each day; lib: packages/shared/src/reminder.ts. */
export const reminderPrefs = pgTable('reminder_prefs', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  mode: varchar('mode', { length: 8 }).$type<'lead' | 'time'>().notNull().default('lead'),
  lead: integer('lead').notNull().default(20),
  time: integer('time').notNull().default(360),
  kinds: text('kinds').array().$type<Array<'class' | 'exam' | 'task'>>().notNull().default(['class', 'exam', 'task']),
  /** The last Vietnam day already dealt with: taking it is what makes sure a day is sent once. */
  lastDay: date('last_day'),
  updatedAt: updatedAt(),
});

/** People allowed to open a private document or deck. */
export const contentViewers = pgTable(
  'content_viewers',
  {
    /** document | deck */
    kind: varchar('kind', { length: 8 }).notNull(),
    itemId: text('item_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    addedBy: text('added_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.kind, t.itemId, t.userId] }),
    userIdx: index('content_viewers_user_idx').on(t.userId),
  }),
);

/** Certificates a learner earned by finishing a study deck (every question right). */
export const certificates = pgTable(
  'certificates',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deckId: text('deck_id').references(() => decks.id, { onDelete: 'set null' }),
    kind: varchar('kind', { length: 16 }).notNull(),
    code: varchar('code', { length: 24 }).notNull(),
    holderName: text('holder_name').notNull(),
    subjectCode: varchar('subject_code', { length: 32 }).notNull(),
    subjectName: text('subject_name').notNull(),
    deckTitle: text('deck_title').notNull(),
    questionCount: integer('question_count').notNull(),
    chapterCount: integer('chapter_count').notNull(),
    /** Subject total when the expert certificate was issued; sets its stars. */
    score10: doublePrecision('score10'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    code: uniqueIndex('certificates_code_idx').on(t.code),
    userDeckKind: uniqueIndex('certificates_user_deck_kind_idx').on(t.userId, t.deckId, t.kind),
  }),
);

/** Academic notices on the learner dashboard (exams, registration, fees…). */
export const notices = pgTable(
  'notices',
  {
    id: text('id').primaryKey(),
    title: varchar('title', { length: 160 }).notNull(),
    body: text('body').notNull(),
    link: text('link'),
    deadline: timestamp('deadline', { withTimezone: true }).notNull(),
    kind: varchar('kind', { length: 16 }).notNull(),
    pinned: boolean('pinned').notNull().default(false),
    universityId: text('university_id').references(() => universities.id, { onDelete: 'cascade' }),
    authorId: text('author_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ deadline: index('notices_deadline_idx').on(t.deadline) }),
);

/** Who marked which notice as read, and when. */
export const noticeReads = pgTable(
  'notice_reads',
  {
    noticeId: text('notice_id')
      .notNull()
      .references(() => notices.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.noticeId, t.userId] }) }),
);

/** Notices a learner keeps under "Yêu thích"; kept after the deadline until the notice is deleted. */
export const noticeStars = pgTable(
  'notice_stars',
  {
    noticeId: text('notice_id')
      .notNull()
      .references(() => notices.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.noticeId, t.userId] }) }),
);

/* ─────────────────────────────── timetable ─────────────────────────────── */

/** Per school: the slot table and the building letters of its rooms. A school without a row uses the defaults. */
export const timetableSettings = pgTable('timetable_settings', {
  universityId: text('university_id')
    .primaryKey()
    .references(() => universities.id, { onDelete: 'cascade' }),
  data: jsonb('data').$type<TimetableSettings>().notNull(),
  updatedAt: updatedAt(),
});

/**
 * The link a lecturer teaches from (Meet, Teams, Zoom), by lecturer code, so it also works for a code that
 * has no profile. Sessions inherit it unless they carry their own.
 */
export const lecturerLinks = pgTable(
  'lecturer_links',
  {
    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    /** Lower case, so "KieuNTT10" and "kieuntt10" are the same lecturer. */
    code: varchar('code', { length: 32 }).notNull(),
    url: text('url').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.universityId, t.code] }) }),
);

/** One class session of a class in a subject, as FLM lists it. Dates and times are Vietnam's, without a time zone. */
export const classSessions = pgTable(
  'class_sessions',
  {
    id: id(),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    classCode: varchar('class_code', { length: 40 }).notNull(),
    termCode: varchar('term_code', { length: 16 }).notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    /** Minutes from midnight. */
    startMin: integer('start_min').notNull(),
    endMin: integer('end_min').notNull(),
    room: varchar('room', { length: 32 }),
    lecturerCode: varchar('lecturer_code', { length: 32 }),
    /** Overrides the lecturer's link for this session. */
    link: text('link'),
    note: text('note'),
    importId: text('import_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    key: uniqueIndex('class_sessions_key_idx').on(t.subjectId, t.classCode, t.date, t.startMin),
    rangeIdx: index('class_sessions_class_date_idx').on(t.classCode, t.date),
  }),
);

/** One exam sitting. A later attempt has no room until it is published, which is valid data. */
export const examSessions = pgTable(
  'exam_sessions',
  {
    id: id(),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    classCode: varchar('class_code', { length: 40 }).notNull(),
    termCode: varchar('term_code', { length: 16 }).notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    startMin: integer('start_min').notNull(),
    endMin: integer('end_min').notNull(),
    room: varchar('room', { length: 32 }),
    /** As FAP writes it: Practical_Exam, Multiple_Choices… */
    form: varchar('form', { length: 40 }).notNull().default(''),
    /** FE, 2NDFE… */
    examType: varchar('exam_type', { length: 20 }).notNull().default(''),
    gradeDate: date('grade_date', { mode: 'string' }),
    attendanceNote: text('attendance_note'),
    note: text('note'),
    importId: text('import_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    key: uniqueIndex('exam_sessions_key_idx').on(t.subjectId, t.classCode, t.date, t.startMin, t.form, t.examType),
    rangeIdx: index('exam_sessions_class_date_idx').on(t.classCode, t.date),
  }),
);

/** Each paste that was saved, with what it replaced, so it can be undone. */
export const timetableImports = pgTable('timetable_imports', {
  id: id(),
  /** SESSIONS | EXAMS */
  kind: varchar('kind', { length: 10 }).notNull(),
  /** Null when one paste covered several subjects (a class's exam table). */
  subjectId: text('subject_id').references(() => subjects.id, { onDelete: 'cascade' }),
  actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
  /** Ids of the rows this import added. */
  added: jsonb('added').$type<string[]>().notNull().default([]),
  /** The rows as they were before: removed by "replace" or overwritten by "merge". */
  previous: jsonb('previous').$type<Record<string, unknown>[]>().notNull().default([]),
  undoneAt: timestamp('undone_at', { withTimezone: true }),
  createdAt: createdAt(),
});

/** A class of a school in one term (SE1903 in SP27). Its subjects are in timetableClassSubjects. */
export const timetableClasses = pgTable(
  'timetable_classes',
  {
    id: id(),
    universityId: text('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'cascade' }),
    termCode: varchar('term_code', { length: 16 }).notNull(),
    code: varchar('code', { length: 40 }).notNull(),
    /** Where the subjects were taken from, when they came from a curriculum: the major and its term number. */
    majorId: text('major_id').references(() => majors.id, { onDelete: 'set null' }),
    termNo: integer('term_no'),
    createdAt: createdAt(),
  },
  (t) => ({ key: uniqueIndex('timetable_classes_key_idx').on(t.universityId, t.termCode, t.code) }),
);

/** The subjects a class studies in its term. */
export const timetableClassSubjects = pgTable(
  'timetable_class_subjects',
  {
    classId: text('class_id')
      .notNull()
      .references(() => timetableClasses.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.classId, t.subjectId] }), subjectIdx: index('timetable_class_subjects_subject_idx').on(t.subjectId) }),
);

/** The classes a learner follows ("Lớp của tôi"), e.g. SE1903 and EXE201_G03. */
export const userClasses = pgTable(
  'user_classes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    classCode: varchar('class_code', { length: 40 }).notNull(),
    /** Only these subjects of the class; null means all of them. */
    subjectIds: text('subject_ids').array(),
    /** Staff who put the learner in this class; null when the learner picked it. */
    assignedBy: text('assigned_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.userId, t.classCode] }) }),
);

/** The exam room a learner was given (rooms go by list, not by class). */
export const userExamRooms = pgTable(
  'user_exam_rooms',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    examId: text('exam_id')
      .notNull()
      .references(() => examSessions.id, { onDelete: 'cascade' }),
    room: varchar('room', { length: 20 }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.userId, t.examId] }) }),
);

/* ─────────────────────────────── tasks ─────────────────────────────── */

/** Kinds of task; the letter goes into the code (T + letter + counter). */
export const taskTypes = pgTable('task_types', {
  letter: varchar('letter', { length: 1 }).primaryKey(),
  name: text('name').notNull(),
  builtin: boolean('builtin').notNull().default(false),
  createdAt: createdAt(),
});

/** One counter per type letter, so codes are unique and never reused: TT-001, TT-002… */
export const taskCounters = pgTable('task_counters', {
  letter: varchar('letter', { length: 1 }).primaryKey(),
  last: integer('last').notNull().default(0),
});

export const taskGroups = pgTable('task_groups', {
  id: id(),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** LEADER (the creator), DEPUTY (appointed by the leader), MEMBER. */
export const taskGroupMembers = pgTable(
  'task_group_members',
  {
    groupId: text('group_id')
      .notNull()
      .references(() => taskGroups.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 10 }).notNull().default('MEMBER'),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.groupId, t.userId] }), userIdx: index('task_group_members_user_idx').on(t.userId) }),
);

export const tasks = pgTable(
  'tasks',
  {
    id: id(),
    /** TT-001: generated on creation, unique, never changed. */
    code: varchar('code', { length: 16 }).notNull().unique(),
    typeLetter: varchar('type_letter', { length: 1 })
      .notNull()
      .references(() => taskTypes.letter),
    groupId: text('group_id')
      .notNull()
      .references(() => taskGroups.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    details: text('details'),
    eventAt: timestamp('event_at', { withTimezone: true }),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    /** NOT_STARTED | STARTED | DONE | SUSPENDED */
    status: varchar('status', { length: 12 }).notNull().default('NOT_STARTED'),
    link: text('link'),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ groupIdx: index('tasks_group_idx').on(t.groupId) }),
);

/** Who a task is given to. */
export const taskAssignees = pgTable(
  'task_assignees',
  {
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.taskId, t.userId] }) }),
);

/** A person's large tasks (no parent) and their subtasks (parent = the large task). */
export const taskWork = pgTable(
  'task_work',
  {
    id: id(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnyPgColumn => taskWork.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    done: boolean('done').notNull().default(false),
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => ({ taskIdx: index('task_work_task_idx').on(t.taskId) }),
);

/** KaGit setup guides, cached per repository, folder and commit (0052). */
export const kagitGuides = pgTable(
  'kagit_guides',
  {
    key: text('key').primaryKey(),
    repo: varchar('repo', { length: 160 }).notNull(),
    path: text('path').notNull().default(''),
    commitSha: varchar('commit_sha', { length: 40 }).notNull(),
    data: jsonb('data').$type<Omit<KagitGuideDto, 'cached'>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => ({ repoIdx: index('kagit_guides_repo_idx').on(t.repo, t.path, t.createdAt) }),
);

/** Files a document used before it was replaced ("Lịch sử tệp", 0053). Deleted with the document. */
export const documentFileVersions = pgTable(
  'document_file_versions',
  {
    id: id(),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    format: fileFormatEnum('format').notNull(),
    fileUrl: text('file_url').notNull(),
    filePublicId: text('file_public_id'),
    bytes: integer('bytes'),
    pages: integer('pages'),
    replacedAt: timestamp('replaced_at', { withTimezone: true }).defaultNow().notNull(),
    replacedBy: text('replaced_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => ({ docIdx: index('document_file_versions_doc_idx').on(t.documentId, t.replacedAt) }),
);

/** Every subject of a document (0054); position 0 is mirrored in documents.subject_id / folder_id. */
export const documentSubjects = pgTable(
  'document_subjects',
  {
    documentId: text('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
    folderId: text('folder_id').references(() => subjectFolders.id, { onDelete: 'set null' }),
    position: smallint('position').notNull().default(0),
  },
  (t) => ({ pk: primaryKey({ columns: [t.documentId, t.subjectId] }), subjectIdx: index('document_subjects_subject_idx').on(t.subjectId, t.documentId) }),
);

/** Every lecturer of a document (0054); position 0 is mirrored in documents.lecturer / lecturer_id. */
export const documentLecturers = pgTable(
  'document_lecturers',
  {
    documentId: text('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    lecturerId: text('lecturer_id').references(() => lecturers.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 120 }).notNull(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.documentId, t.position] }) }),
);

export const documentSubjectRelations = relations(documentSubjects, ({ one }) => ({
  document: one(documents, { fields: [documentSubjects.documentId], references: [documents.id] }),
  subject: one(subjects, { fields: [documentSubjects.subjectId], references: [subjects.id] }),
  folder: one(subjectFolders, { fields: [documentSubjects.folderId], references: [subjectFolders.id] }),
}));
export const documentLecturerRelations = relations(documentLecturers, ({ one }) => ({
  document: one(documents, { fields: [documentLecturers.documentId], references: [documents.id] }),
}));

/** Incense offered at Miếu Qua Môn: who, their wish, the fortune drawn and when. Admins can read them. */
export const shrineOfferings = pgTable(
  'shrine_offerings',
  {
    id: id(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: varchar('name', { length: 60 }).notNull(),
    prayer: varchar('prayer', { length: 160 }).notNull().default(''),
    fortune: integer('fortune').notNull(),
    grade: varchar('grade', { length: 24 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => ({ createdAt: index('shrine_offerings_created_idx').on(t.createdAt) }),
);

export const shrineOfferingsRelations = relations(shrineOfferings, ({ one }) => ({
  user: one(users, { fields: [shrineOfferings.userId], references: [users.id] }),
}));

/**
 * Hồ sơ sinh viên kept by admins (admins only). Stands on its own; a Kaned account with the same email, or the same
 * code at the same school, is looked up when shown.
 */
export const students = pgTable(
  'students',
  {
    id: id(),
    fullName: text('full_name').notNull(),
    /** Mã số sinh viên, upper case. */
    studentCode: varchar('student_code', { length: 32 }),
    universityId: text('university_id').references(() => universities.id, { onDelete: 'set null' }),
    email: varchar('email', { length: 160 }),
    phone: varchar('phone', { length: 32 }),
    /** MALE | FEMALE | OTHER */
    gender: varchar('gender', { length: 8 }),
    /** YYYY-MM-DD */
    birthDate: varchar('birth_date', { length: 10 }),
    /** Quê quán. */
    hometown: varchar('hometown', { length: 160 }),
    /** GitHub, LinkedIn, portfolio… */
    links: jsonb('links').$type<Array<{ url: string; label: string | null }>>().notNull().default([]),
    /** STUDYING | RESERVED | SUSPENDED | DROPPED | GRADUATED */
    studyStatus: varchar('study_status', { length: 12 }),
    /** Latest term (kỳ) the student was in. */
    term: smallint('term'),
    note: text('note'),
    blacklisted: boolean('blacklisted').notNull().default(false),
    blacklistReason: text('blacklist_reason'),
    blacklistedAt: timestamp('blacklisted_at', { withTimezone: true }),
    blacklistedBy: text('blacklisted_by').references(() => users.id, { onDelete: 'set null' }),
    /** Name, code, email and phone without accents, lower case, for search. */
    search: text('search').notNull().default(''),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    name: index('students_name_idx').on(t.fullName),
    blacklisted: index('students_blacklisted_idx').on(t.blacklisted),
  }),
);

export const studentsRelations = relations(students, ({ one }) => ({
  university: one(universities, { fields: [students.universityId], references: [universities.id] }),
  blacklister: one(users, { fields: [students.blacklistedBy], references: [users.id] }),
}));

/**
 * Kaned codes (verification step 2): five letters and digits a verified member (from their profile) or an admin
 * makes for someone new. Each works once and only for INVITE_CODE_TTL_SECONDS; using it records who invited whom.
 */
export const inviteCodes = pgTable(
  'invite_codes',
  {
    id: id(),
    code: varchar('code', { length: 8 }).notNull(),
    /** The member the new account will count as invited by (an admin's own id for codes an admin makes). */
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Set when an admin made it. */
    byAdmin: boolean('by_admin').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    usedById: text('used_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => ({
    code: index('invite_codes_code_idx').on(t.code),
    owner: index('invite_codes_owner_idx').on(t.ownerId, t.createdAt),
  }),
);

/**
 * "Video thành lời thoại": the finished text of a video or sound file (never the file itself, which stays in the
 * browser). Deleted for good at expires_at, one day after it was made, or when its owner deletes it.
 */
export const transcripts = pgTable(
  'transcripts',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 160 }).notNull(),
    seconds: real('seconds').notNull(),
    lang: varchar('lang', { length: 8 }).notNull(),
    lines: jsonb('lines').$type<TranscriptLine[]>().notNull(),
    /** Set once every line has its translation. */
    translated: boolean('translated').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    owner: index('transcripts_user_idx').on(t.userId, t.createdAt),
    expires: index('transcripts_expires_idx').on(t.expiresAt),
  }),
);

/**
 * Kaned API (a tool): keys another site or app uses to READ data over /api/v1. The Client ID is public; the secret
 * is shown once and only its SHA-256 is kept. A revoked key stays listed (with its log) until its owner deletes it.
 */
export const apiKeys = pgTable(
  'api_keys',
  {
    id: id(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    clientId: varchar('client_id', { length: 40 }).notNull().unique(),
    secretHash: varchar('secret_hash', { length: 64 }).notNull().unique(),
    secretLast4: varchar('secret_last4', { length: 4 }).notNull(),
    /** Per data set, the fields the key gets back. */
    datasets: jsonb('datasets').$type<ApiKeyDatasets>().notNull(),
    /** Only these schools' rows; empty = every school. */
    universityIds: text('university_ids').array().notNull().default(sql`'{}'::text[]`),
    /** Only calls from these addresses (IP or CIDR); empty = from anywhere. */
    allowedIps: text('allowed_ips').array().notNull().default(sql`'{}'::text[]`),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedBy: text('revoked_by').references(() => users.id, { onDelete: 'set null' }),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    lastUsedIp: varchar('last_used_ip', { length: 64 }),
    useCount: integer('use_count').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({ owner: index('api_keys_owner_idx').on(t.ownerId, t.createdAt) }),
);

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  owner: one(users, { fields: [apiKeys.ownerId], references: [users.id] }),
}));

/** One row per call made with a key, kept API_LOG_DAYS days: who read what, when, from where. */
export const apiKeyRequests = pgTable(
  'api_key_requests',
  {
    id: id(),
    keyId: text('key_id')
      .notNull()
      .references(() => apiKeys.id, { onDelete: 'cascade' }),
    method: varchar('method', { length: 8 }).notNull(),
    path: varchar('path', { length: 300 }).notNull(),
    status: smallint('status').notNull(),
    rows: integer('rows'),
    ip: varchar('ip', { length: 64 }),
    ms: integer('ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    key: index('api_key_requests_key_idx').on(t.keyId, t.createdAt),
    created: index('api_key_requests_created_idx').on(t.createdAt),
  }),
);
