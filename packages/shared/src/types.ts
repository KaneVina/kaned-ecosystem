import type { VerificationDto } from './verification.js';
import type { LinkProviderId } from './links.js';
import type { PassCriteriaValues, PassCriterion } from './passCriteria.js';
import type { AssessmentItem } from './assessment.js';
/**
 * Shapes the API returns. The web app imports these instead of redeclaring
 * them, so a change to a response is a compile error on both sides.
 */
import type {
  DocumentLanguage,
  DocumentStatus,
  DocumentType,
  FileFormat,
  PrereqType,
  Role,
  Semester,
} from './domain.js';
import type { OAuthProviderId } from './oauth.js';
import type { Requirement } from './planner.js';

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface UniversityDto {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  city: string;
  region: string;
  kind: string;
  foundedYear: number | null;
  color: string;
  description: string | null;
  /** Teaching periods inside a term (FPT blocks); empty when the school has none. */
  periods: string[];
  documentCount?: number;
}

export interface FacultyDto {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  universityId: string;
  university?: Pick<UniversityDto, 'id' | 'code' | 'name' | 'nameVi' | 'color'>;
  majors?: MajorDto[];
}

export interface MajorDto {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  facultyId: string;
  faculty?: Pick<FacultyDto, 'id' | 'name' | 'nameVi' | 'universityId'>;
  totalCredits?: number;
  /** Score a subject needs to count as passed in this programme. */
  passMark?: number;
  /** Terms in the programme, Kỳ 1…N. */
  termCount?: number;
  subjectCount?: number;
}

export interface SubjectSummaryDto {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  credits: number;
  /** How many subjects must be cleared before this one. */
  prerequisiteCount?: number;
  typicalYear: number | null;
  typicalSemester: Semester | null;
  universityId: string;
  university?: Pick<UniversityDto, 'id' | 'code' | 'name' | 'nameVi' | 'color'>;
  documentCount?: number;
  /** 1 (easy) to 5 (hardest). */
  difficulty?: number | null;
  /** Coursera certificate: needed to sit the final; 'bonus' also adds 1 point on a first attempt finished on time. */
  coursera?: 'required' | 'bonus' | null;
  /** Few or no classes in block 3. */
  block3Rare?: boolean;
  /** Link to the Coursera course, when the subject needs a certificate. */
  courseraUrl?: string | null;
  hardPass?: boolean;
  /** When the subject's information last changed (ISO). */
  updatedAt?: string;
}

export interface SubjectPrereqDto {
  type: PrereqType;
  /** Minimum score on the 10-point scale; null means the subject must be passed. */
  minScore: number | null;
  subject: SubjectSummaryDto;
}

/** A subject as it sits in one programme: its term and what it requires there. */
export interface CurriculumSubjectDto extends SubjectSummaryDto {
  termNo: number | null;
  isRequired: boolean;
  /** Outside the programme: no term, no credits towards the degree, but must be passed to graduate. */
  outside: boolean;
  /** Subjects sharing a group are alternatives, e.g. thesis or capstone project. */
  choiceGroup: string | null;
  /** Codes that can be taken instead of this subject; only one of them (or this) counts. */
  alternatives: string[];
  requirements: Requirement[];
  passCriteria: PassCriterion[];
  assessmentScheme: AssessmentItem[];
}

export interface CurriculumDto {
  major: MajorDto;
  subjects: CurriculumSubjectDto[];
}

export interface SubjectDetailDto extends SubjectSummaryDto {
  description: string | null;
  outcomes: string[];
  topics: string[];
  assessment: string | null;
  passCriteria: PassCriterion[];
  assessmentScheme: AssessmentItem[];
  prerequisites: SubjectPrereqDto[];
  /** Subjects that list this one as a requirement. */
  unlocks: SubjectPrereqDto[];
  majors: Array<{ major: MajorDto; termNo: number | null; isRequired: boolean }>;
  documentCount: number;
  recentDocuments?: DocumentSummaryDto[];
}

export interface UserSummaryDto {
  id: string;
  name: string;
  avatarUrl: string | null;
  universityId: string | null;
  university?: Pick<UniversityDto, 'id' | 'code' | 'name' | 'nameVi' | 'color'> | null;
  major?: Pick<MajorDto, 'id' | 'name'> | null;
  year: number | null;
  uploadCount?: number;
  role?: Role;
}

export interface CurrentUserDto extends UserSummaryDto {
  email: string;
  role: Role;
  bio: string | null;
  majorId: string | null;
  /** Mã số sinh viên; cohort and on-campus term are read from it (parseStudentId). */
  studentCode: string | null;
  secondaryEmail: string | null;
  birthDate: string | null;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null;
  phone: string | null;
  /** The address is proven (sign-up code or a provider). Tools need it. */
  emailVerified: boolean;
  /** False for accounts created with an outside provider that never set one. */
  hasPassword: boolean;
  /** Outside accounts this account can sign in with. */
  providers: OAuthProviderId[];
  createdAt: string;
  /** The onboarding terms version this account accepted (CONSENT_VERSION), null until then. */
  consentVersion: string | null;
  consentAcceptedAt: string | null;
  /** The welcome step (step 3) was seen. */
  welcomeSeenAt: string | null;
  /** Two-step verification: school + student code, then a Kaned code (see verification.ts). */
  verification: VerificationDto;
  stats?: {
    uploads: number;
    bookmarks: number;
    downloadsReceived: number;
    reviews: number;
    /** Lifetime study time in seconds, kept across cleared history. */
    studySeconds?: number;
  };
}

export interface DocumentSummaryDto {
  /** Every subject, main one first (`subject` is the first). */
  subjects?: (SubjectSummaryDto & { folder?: { id: string; name: string } | null })[];
  /** Every lecturer, in order (`lecturer` / `lecturerId` are the first). */
  lecturers?: { id: string | null; name: string }[];
  lecturer?: string | null;
  /** Set when the lecturer was picked from the directory: the name opens their profile. */
  lecturerId?: string | null;
  period?: string | null;
  id: string;
  title: string;
  description: string;
  type: DocumentType;
  format: FileFormat;
  fileBytes: number;
  pages: number | null;
  /** Number of files, for folders and bundles. Never set together with pages. */
  fileCount: number | null;
  /** The document's own version number, set by admins. */
  version: string | null;
  thumbnailUrl: string | null;
  year: number;
  semester: Semester;
  schoolYear: string | null;
  /** Codes from DOCUMENT_LANGUAGES in display order, e.g. ['vi', 'en']; shown as "VI/EN" with formatLanguages. */
  languages: DocumentLanguage[];
  downloads: number;
  views: number;
  ratingAvg: number;
  ratingCount: number;
  status: DocumentStatus;
  createdAt: string;
  subject: SubjectSummaryDto;
  university: Pick<UniversityDto, 'id' | 'code' | 'name' | 'nameVi' | 'color'>;
  uploader: UserSummaryDto;
  tags: string[];
  /** The address, for LINK and GITHUB documents only; files stay behind the download endpoint. */
  linkUrl: string | null;
  /** Uploader's notes on how to download and use it (GitHub documents). */
  guide: string | null;
  /**
   * Lưu hành nội bộ: only signed-in members see it, it carries a badge, and
   * the original link of an embedded video or design is never sent to viewers.
   */
  internal: boolean;
  /** public · unlisted (link only) · private (people added). */
  visibility?: 'public' | 'unlisted' | 'private';
  /** Viewers may download the file or open the original link (always true unless internal). */
  allowDownload: boolean;
  /** Viewers may use the share button (always true unless internal). */
  allowShare: boolean;
  /** Where a LINK document lives (YouTube, Canva…), kept even when linkUrl is hidden. */
  linkProvider: LinkProviderId | null;
  /** The university's own name for the term, e.g. "Spring 2026". */
  term: { id: string; code: string; name: string } | null;
  /** Folder inside the subject, e.g. "Đề thi". */
  folder: { id: string; name: string } | null;
  isBookmarked?: boolean;
}

/** An internal document's viewer: a Kaned page that holds the video or design, opened with a short-lived token. */
export interface ProtectedEmbedDto {
  src: string;
  /** Width / height of the content. */
  ratio: number;
  provider: LinkProviderId | 'file';
  /** "Video YouTube", "Thiết kế Canva", "PDF"… */
  label: string;
  /** Vertical video (YouTube Shorts). */
  tall: boolean;
  /** Word files: where the page may fetch the file to draw it in its original layout (src is the fallback). */
  docx?: string;
  /** Video files: where the page streams the video from (never the storage address). */
  video?: string;
}

export interface DocumentDetailDto extends DocumentSummaryDto {
  /** Empty when the viewer may not reach the original file or link. */
  fileUrl: string;
  /** What this viewer may do. Owners and admins can always do everything. */
  access: { canDownload: boolean; canShare: boolean; canSeeSource: boolean };
  /** Set for internal documents that can be shown inside Kaned. */
  embed: ProtectedEmbedDto | null;
  reviews: ReviewDto[];
  related: DocumentSummaryDto[];
  moreFromUploader: DocumentSummaryDto[];
  /** Totals across the uploader's published documents. */
  uploaderStats: { documents: number; downloads: number; views?: number; ratingAvg: number | null; ratingCount: number };
}

export interface ReviewDto {
  id: string;
  score: number;
  comment: string;
  createdAt: string;
  user: UserSummaryDto;
}

export interface CollectionDto {
  id: string;
  name: string;
  documentCount: number;
  documentIds: string[];
}

export interface GradeDto {
  subjectId: string;
  score10: number | null;
  termNo: number | null;
  inProgress: boolean;
  criteria: PassCriteriaValues;
  /** The alternative code taken in place of this subject. */
  takenAs: string | null;
  subject: SubjectSummaryDto;
}

export interface AuthResponse {
  user: CurrentUserDto;
  accessToken: string;
}

export interface ApiErrorBody {
  error: {
    message: string;
    code: string;
    /** Field-level messages keyed by form field name. */
    fields?: Record<string, string>;
  };
}

export interface UploadSignatureDto {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  /** When Cloudinary is not configured the API answers with a local fallback; video files go to an S3-compatible video store. */
  mode: 'cloudinary' | 'local' | 'video';
  /** Cloudinary: the upload endpoint. Video store: a signed address to PUT the file to. */
  uploadUrl: string;
  /** Video store only: the object's address, to keep as the document's fileUrl. */
  fileUrl?: string;
  /** Video store only: the Content-Type to send with the PUT. */
  contentType?: string;
}

/** A folder inside a subject. The list is flat; parentId builds the tree. */
export interface FolderDto {
  id: string;
  subjectId: string;
  parentId: string | null;
  name: string;
  position: number;
  /** Published documents directly inside this folder. */
  documentCount: number;
}
