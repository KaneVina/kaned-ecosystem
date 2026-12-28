import { z } from 'zod';

/*
 * Kaned API (a tool): keys that let another site or app READ Kaned data over /api/v1.
 *
 * A key is two parts, as in payment and school-system APIs: a Client ID that stays visible, and a secret that is
 * shown once, when the key is made or its secret is renewed, and kept only as a hash. Each key lists the data sets
 * it may read and, per set, the fields it gets back. The API only reads: nothing a caller does can change Kaned's
 * data; whatever it copies is its own copy to keep or delete.
 *
 * Shared by the API (validation, projection) and the web app (the form and the docs), so both list the same fields.
 */

export interface ApiField {
  key: string;
  label: string;
  /** Personal or contact data: flagged in the form. */
  personal?: boolean;
}

export interface ApiDataset {
  id: ApiDatasetId;
  label: string;
  description: string;
  /** Only keys an admin made (and whose owner is still an admin) may read it: it is personal data. */
  adminOnly: boolean;
  fields: ApiField[];
  /** Query filters the list accepts besides page, pageSize, fields, q, universityCode and updatedSince. */
  filters: Array<{ key: string; label: string }>;
}

export const API_DATASET_IDS = ['universities', 'majors', 'subjects', 'students', 'lecturers'] as const;
export type ApiDatasetId = (typeof API_DATASET_IDS)[number];

export const API_DATASETS: ApiDataset[] = [
  {
    id: 'universities',
    label: 'Trường học',
    description: 'Danh sách trường và thông tin chung của từng trường.',
    adminOnly: false,
    fields: [
      { key: 'code', label: 'Mã trường' },
      { key: 'name', label: 'Tên tiếng Anh' },
      { key: 'nameVi', label: 'Tên tiếng Việt' },
      { key: 'city', label: 'Thành phố' },
      { key: 'region', label: 'Vùng (north, central, south)' },
      { key: 'kind', label: 'Loại hình' },
      { key: 'foundedYear', label: 'Năm thành lập' },
      { key: 'website', label: 'Website' },
      { key: 'logoUrl', label: 'Logo' },
      { key: 'description', label: 'Giới thiệu' },
      { key: 'updatedAt', label: 'Cập nhật lần cuối' },
    ],
    filters: [{ key: 'code', label: 'Mã trường' }],
  },
  {
    id: 'majors',
    label: 'Ngành đào tạo',
    description: 'Các ngành của mỗi trường, kèm khoa và số tín chỉ.',
    adminOnly: false,
    fields: [
      { key: 'code', label: 'Mã ngành' },
      { key: 'name', label: 'Tên tiếng Anh' },
      { key: 'nameVi', label: 'Tên tiếng Việt' },
      { key: 'totalCredits', label: 'Tổng tín chỉ' },
      { key: 'termCount', label: 'Số kỳ' },
      { key: 'passMark', label: 'Điểm qua môn' },
      { key: 'faculty', label: 'Khoa' },
      { key: 'university', label: 'Trường' },
    ],
    filters: [{ key: 'code', label: 'Mã ngành' }],
  },
  {
    id: 'subjects',
    label: 'Môn học',
    description: 'Môn học, tín chỉ, mô tả và môn tiên quyết.',
    adminOnly: false,
    fields: [
      { key: 'code', label: 'Mã môn' },
      { key: 'name', label: 'Tên tiếng Anh' },
      { key: 'nameVi', label: 'Tên tiếng Việt' },
      { key: 'credits', label: 'Số tín chỉ' },
      { key: 'description', label: 'Mô tả' },
      { key: 'topics', label: 'Các chủ đề' },
      { key: 'outcomes', label: 'Chuẩn đầu ra' },
      { key: 'typicalYear', label: 'Năm học thường gặp' },
      { key: 'typicalSemester', label: 'Học kỳ thường gặp' },
      { key: 'difficulty', label: 'Độ khó (1–5)' },
      { key: 'prerequisites', label: 'Môn tiên quyết' },
      { key: 'faculty', label: 'Khoa' },
      { key: 'university', label: 'Trường' },
      { key: 'updatedAt', label: 'Cập nhật lần cuối' },
    ],
    filters: [{ key: 'code', label: 'Mã môn' }],
  },
  {
    id: 'students',
    label: 'Sinh viên',
    description: 'Hồ sơ sinh viên do admin quản lý. Không bao giờ có sinh viên trong blacklist, ghi chú nội bộ hay lý do blacklist.',
    adminOnly: true,
    fields: [
      { key: 'fullName', label: 'Họ và tên', personal: true },
      { key: 'studentCode', label: 'Mã số sinh viên', personal: true },
      { key: 'email', label: 'Email', personal: true },
      { key: 'phone', label: 'Số điện thoại', personal: true },
      { key: 'gender', label: 'Giới tính', personal: true },
      { key: 'birthDate', label: 'Ngày sinh', personal: true },
      { key: 'hometown', label: 'Quê quán', personal: true },
      { key: 'studyStatus', label: 'Tình trạng học tập' },
      { key: 'term', label: 'Kỳ học hiện tại' },
      { key: 'links', label: 'Liên kết (GitHub, LinkedIn…)', personal: true },
      { key: 'university', label: 'Trường' },
      { key: 'createdAt', label: 'Ngày thêm hồ sơ' },
      { key: 'updatedAt', label: 'Cập nhật lần cuối' },
    ],
    filters: [
      { key: 'studentCode', label: 'Mã số sinh viên' },
      { key: 'studyStatus', label: 'Tình trạng học tập (STUDYING, RESERVED, SUSPENDED, DROPPED, GRADUATED)' },
    ],
  },
  {
    id: 'lecturers',
    label: 'Giảng viên & cán bộ',
    description: 'Danh bạ giảng viên và cán bộ của trường.',
    adminOnly: true,
    fields: [
      { key: 'code', label: 'Mã giảng viên / cán bộ' },
      { key: 'kind', label: 'Loại (LECTURER, STAFF)' },
      { key: 'fullName', label: 'Họ và tên', personal: true },
      { key: 'department', label: 'Bộ môn / phòng ban' },
      { key: 'email', label: 'Email', personal: true },
      { key: 'phone', label: 'Số điện thoại', personal: true },
      { key: 'gender', label: 'Giới tính', personal: true },
      { key: 'birthDate', label: 'Ngày sinh', personal: true },
      { key: 'description', label: 'Giới thiệu' },
      { key: 'links', label: 'Liên kết', personal: true },
      { key: 'university', label: 'Trường' },
      { key: 'updatedAt', label: 'Cập nhật lần cuối' },
    ],
    filters: [
      { key: 'code', label: 'Mã giảng viên / cán bộ' },
      { key: 'kind', label: 'LECTURER hoặc STAFF' },
    ],
  },
];

export const API_DATASET_BY_ID = Object.fromEntries(API_DATASETS.map((d) => [d.id, d])) as Record<ApiDatasetId, ApiDataset>;

/** What a key may read: per data set, the fields it gets back (`id` always comes too). */
export type ApiKeyDatasets = Partial<Record<ApiDatasetId, string[]>>;

/** Requests a key may make in a minute, and rows in one page. */
export const API_RATE_PER_MINUTE = 120;
export const API_PAGE_MAX = 200;
export const API_PAGE_DEFAULT = 50;
/** Keys one person may hold at once (not counting revoked ones). */
export const API_KEYS_PER_USER = 10;
/** Days the call log of a key is kept. */
export const API_LOG_DAYS = 90;
export const API_EXPIRY_CHOICES = [0, 30, 90, 180, 365] as const;

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}(\/(3[0-2]|[12]?\d))?$/;
const IPV6 = /^[0-9a-f:]+(\/(12[0-8]|1[01]\d|[1-9]?\d))?$/i;
export const isIpRule = (v: string) => IPV4.test(v) || (v.includes(':') && IPV6.test(v));

const datasetsSchema = z
  .object(Object.fromEntries(API_DATASET_IDS.map((id) => [id, z.array(z.string().max(40)).max(40).optional()])) as Record<ApiDatasetId, z.ZodOptional<z.ZodArray<z.ZodString>>>)
  .transform((v, ctx) => {
    const out: ApiKeyDatasets = {};
    for (const id of API_DATASET_IDS) {
      const want = v[id];
      if (!want?.length) continue;
      const allowed = new Set(API_DATASET_BY_ID[id].fields.map((f) => f.key));
      const bad = want.filter((f) => !allowed.has(f));
      if (bad.length) ctx.addIssue({ code: 'custom', path: [id], message: `Trường không có trong ${API_DATASET_BY_ID[id].label}: ${bad.join(', ')}` });
      out[id] = [...new Set(want.filter((f) => allowed.has(f)))];
    }
    if (!Object.keys(out).length) ctx.addIssue({ code: 'custom', message: 'Chọn ít nhất một loại dữ liệu và một trường.' });
    return out;
  });

const ipsSchema = z
  .array(z.string().trim().max(64))
  .max(20, 'Tối đa 20 địa chỉ IP.')
  .default([])
  .transform((v, ctx) => {
    const list = [...new Set(v.filter(Boolean))];
    const bad = list.filter((ip) => !isIpRule(ip));
    if (bad.length) ctx.addIssue({ code: 'custom', message: `IP không hợp lệ: ${bad.join(', ')}` });
    return list;
  });

export const apiKeyInputSchema = z.object({
  name: z.string().trim().min(2, 'Đặt tên để nhớ khoá này dùng cho đâu.').max(80),
  datasets: datasetsSchema,
  /** Only these schools' rows; empty = every school. */
  universityIds: z.array(z.string().uuid()).max(50).default([]),
  /** Only calls from these addresses (an IP or a CIDR range); empty = from anywhere. */
  allowedIps: ipsSchema,
  /** Days until the key stops working; 0 = no end. */
  expiresInDays: z.coerce.number().int().refine((n) => (API_EXPIRY_CHOICES as readonly number[]).includes(n), 'Thời hạn không hợp lệ.').default(0),
});
export type ApiKeyInput = z.infer<typeof apiKeyInputSchema>;

/** Editing a key keeps its Client ID, secret and end date. */
export const apiKeyUpdateSchema = apiKeyInputSchema.omit({ expiresInDays: true });
export type ApiKeyUpdate = z.infer<typeof apiKeyUpdateSchema>;

export type ApiKeyStatus = 'active' | 'expired' | 'revoked';

export interface ApiKeyDto {
  id: string;
  name: string;
  clientId: string;
  /** The secret's last four characters, to tell keys apart; the secret itself is never stored. */
  secretLast4: string;
  datasets: ApiKeyDatasets;
  universities: Array<{ id: string; code: string; nameVi: string }>;
  allowedIps: string[];
  status: ApiKeyStatus;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  useCount: number;
  rotatedAt: string | null;
  createdAt: string;
  owner: { id: string; name: string; email: string; isAdmin: boolean };
  /** Data sets on the key it cannot read now (personal data, and its owner is not an admin). */
  inactiveDatasets: ApiDatasetId[];
}

/** Returned once, when a key is made or its secret renewed. */
export interface ApiKeySecretDto {
  key: ApiKeyDto;
  clientId: string;
  secret: string;
}

export interface ApiKeyRequestDto {
  id: string;
  method: string;
  path: string;
  status: number;
  rows: number | null;
  ip: string | null;
  ms: number;
  at: string;
}

export interface ApiKeyLogDto {
  total: number;
  last30Days: number;
  items: ApiKeyRequestDto[];
}
