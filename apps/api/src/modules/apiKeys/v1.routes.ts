import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { API_DATASET_BY_ID, API_DATASET_IDS, API_PAGE_DEFAULT, API_PAGE_MAX, API_RATE_PER_MINUTE, type ApiDatasetId, type ApiKeyDatasets, type Role } from '@kaned/shared';
import { ApiError } from '../../lib/errors.js';
import { clientIp } from '../../lib/track.js';
import { env } from '../../env.js';
import { findKey } from './keyCache.js';
import { ipAllowed } from './ipRules.js';
import { hashSecret, keyStatus, liveDatasets, recordCall } from './apiKeys.service.js';
import * as data from './datasets.js';

/*
 * /api/v1 — Kaned API for other sites and apps. Read only: GET (and HEAD) only, every query in a read-only
 * transaction. A call carries its key as X-Client-Id + X-Secret-Key (or Authorization: Bearer <secret>). Meant for
 * servers: no CORS, so a browser on another site cannot call it (the secret would show in the page).
 */

interface KeyContext {
  id: string;
  name: string;
  clientId: string;
  datasets: ApiKeyDatasets;
  universityIds: string[];
  ownerRole: Role;
  expiresAt: Date | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      apiKey?: KeyContext;
    }
  }
}

export const v1Router = Router();

const header = (req: Request, name: string) => {
  const v = req.headers[name];
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
};

/* Only reading exists here. */
v1Router.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  res.set('Allow', 'GET, HEAD');
  next(new ApiError(405, 'READ_ONLY', 'Kaned API chỉ đọc dữ liệu (GET). Không có thao tác thêm, sửa hay xoá dữ liệu trên Kaned.'));
});

const docsUrl = () => `${env.webUrl}/app/tools/api?tab=docs`;

v1Router.get('/', (_req, res) => {
  res.json({
    name: 'Kaned API',
    version: 'v1',
    readOnly: true,
    auth: 'X-Client-Id + X-Secret-Key',
    datasets: API_DATASET_IDS,
    docs: docsUrl(),
  });
});

const fail = (status: number, code: string, message: string) => new ApiError(status, code, message);

const apiKeyAuth: RequestHandler = async (req, res, next) => {
  const started = Date.now();
  const clientId = header(req, 'x-client-id');
  const auth = header(req, 'authorization');
  const secret = header(req, 'x-secret-key') ?? header(req, 'x-api-key') ?? (auth?.startsWith('Bearer ') ? auth.slice(7).trim() : undefined);
  if (!secret) return next(fail(401, 'API_KEY_MISSING', 'Thiếu khoá: gửi header X-Client-Id và X-Secret-Key.'));
  if (!/^kds_[A-Za-z0-9]{20,80}$/.test(secret)) return next(fail(401, 'API_KEY_INVALID', 'Client ID hoặc secret không đúng.'));
  let found;
  try {
    found = await findKey(hashSecret(secret));
  } catch (e) {
    return next(e);
  }
  const k = found.key;
  if (!k || (clientId && clientId !== k.clientId)) return next(fail(401, 'API_KEY_INVALID', 'Client ID hoặc secret không đúng.'));

  // From here on the key is known: every answer, refused or not, goes into its log.
  const ip = clientIp(req);
  res.on('finish', () => {
    void recordCall(k.id, { method: req.method, path: req.originalUrl, status: res.statusCode, rows: typeof res.locals.rows === 'number' ? res.locals.rows : null, ip, ms: Date.now() - started }, true);
  });

  const status = keyStatus(k);
  if (status === 'revoked') return next(fail(401, 'API_KEY_REVOKED', 'Khoá này đã bị thu hồi.'));
  if (status === 'expired') return next(fail(401, 'API_KEY_EXPIRED', 'Khoá này đã hết hạn.'));
  if (found.ownerBanned || !found.ownerRole) return next(fail(403, 'API_KEY_DISABLED', 'Tài khoản tạo khoá này đã bị khoá.'));
  if (!ipAllowed(ip, k.allowedIps)) return next(fail(403, 'IP_NOT_ALLOWED', `Khoá này không cho gọi từ địa chỉ ${ip ?? 'không rõ'}.`));

  req.apiKey = {
    id: k.id,
    name: k.name,
    clientId: k.clientId,
    datasets: liveDatasets(k.datasets, found.ownerRole),
    universityIds: k.universityIds,
    ownerRole: found.ownerRole,
    expiresAt: k.expiresAt,
  };
  res.set('X-Kaned-Key', k.clientId);
  next();
};

const perKey = rateLimit({
  windowMs: 60_000,
  limit: API_RATE_PER_MINUTE,
  keyGenerator: (req) => req.apiKey!.id,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: `Mỗi khoá gọi tối đa ${API_RATE_PER_MINUTE} lần mỗi phút. Thử lại sau giây lát.` } },
});

v1Router.use(apiKeyAuth, perKey);

v1Router.get('/me', (req, res) => {
  const k = req.apiKey!;
  res.json({
    data: {
      name: k.name,
      clientId: k.clientId,
      datasets: k.datasets,
      universityIds: k.universityIds,
      expiresAt: k.expiresAt?.toISOString() ?? null,
      rateLimitPerMinute: API_RATE_PER_MINUTE,
      readOnly: true,
    },
  });
});

/** The fields this call returns: all the key allows, or the `fields` the call names (only among those). */
function fieldsFor(req: Request, dataset: ApiDatasetId): string[] {
  const allowed = req.apiKey!.datasets[dataset];
  if (!allowed?.length) {
    const ds = API_DATASET_BY_ID[dataset];
    throw fail(
      403,
      'DATASET_NOT_ALLOWED',
      ds.adminOnly && req.apiKey!.ownerRole !== 'ADMIN' ? `${ds.label} là dữ liệu cá nhân: chỉ khoá do admin tạo mới đọc được.` : `Khoá này không được đọc ${ds.label.toLowerCase()}.`,
    );
  }
  const raw = typeof req.query.fields === 'string' ? req.query.fields : '';
  if (!raw.trim()) return allowed;
  const want = [...new Set(raw.split(',').map((f) => f.trim()).filter((f) => f && f !== 'id'))];
  const bad = want.filter((f) => !allowed.includes(f));
  if (bad.length) throw new ApiError(400, 'FIELD_NOT_ALLOWED', `Khoá này không có trường: ${bad.join(', ')}. Được dùng: ${allowed.join(', ')}.`, { fields: allowed.join(',') });
  return want;
}

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(API_PAGE_MAX).default(API_PAGE_DEFAULT),
  q: z.string().trim().max(120).optional(),
  universityCode: z.string().trim().max(16).optional(),
  updatedSince: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'updatedSince phải là thời điểm ISO 8601, ví dụ 2026-01-31T00:00:00Z.')
    .transform((v) => new Date(v))
    .optional(),
  sort: z.enum(['name', 'updated']).default('name'),
});

function listQuery(req: Request, dataset: ApiDatasetId): data.ListQuery {
  const parsed = listQuerySchema.parse(req.query);
  const filters: Record<string, string | undefined> = {};
  for (const f of API_DATASET_BY_ID[dataset].filters) {
    const v = req.query[f.key];
    if (typeof v === 'string' && v.trim()) filters[f.key] = v.trim().slice(0, 64);
  }
  return { ...parsed, filters };
}

const scope = (req: Request): data.Scope => ({ universityIds: req.apiKey!.universityIds });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idParam = (req: Request, what: string) => {
  const id = String(req.params.id);
  if (!UUID.test(id)) throw ApiError.notFound(`Không tìm thấy ${what}.`);
  return id;
};

const wrap = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

function listRoute(dataset: ApiDatasetId, run: (s: data.Scope, q: data.ListQuery, fields: string[]) => Promise<data.Page<Record<string, unknown> & { id: string }>>) {
  return wrap(async (req, res) => {
    const fields = fieldsFor(req, dataset);
    const q = listQuery(req, dataset);
    const page = await run(scope(req), q, fields);
    res.locals.rows = page.rows.length;
    const totalPages = Math.max(1, Math.ceil(page.total / q.pageSize));
    res.json({
      data: page.rows.map((r) => data.project(dataset, r, fields)),
      meta: { page: q.page, pageSize: q.pageSize, total: page.total, totalPages, hasMore: q.page < totalPages, fields: ['id', ...fields] },
    });
  });
}

function detailRoute(dataset: ApiDatasetId, what: string, run: (s: data.Scope, id: string) => Promise<Record<string, unknown> & { id: string }>) {
  return wrap(async (req, res) => {
    const fields = fieldsFor(req, dataset);
    const row = await run(scope(req), idParam(req, what));
    res.locals.rows = 1;
    res.json({ data: data.project(dataset, row, fields) });
  });
}

v1Router.get('/universities', listRoute('universities', (s, q) => data.listUniversities(s, q)));
v1Router.get('/universities/:id', detailRoute('universities', 'trường', data.getUniversity));
v1Router.get('/majors', listRoute('majors', (s, q) => data.listMajors(s, q)));
v1Router.get('/majors/:id', detailRoute('majors', 'ngành', data.getMajor));
v1Router.get(
  '/majors/:id/subjects',
  wrap(async (req, res) => {
    fieldsFor(req, 'majors');
    const fields = fieldsFor(req, 'subjects');
    const rows = await data.curriculum(scope(req), idParam(req, 'ngành'));
    res.locals.rows = rows.length;
    res.json({
      data: rows.map((r) => ({ termNo: r.termNo, isRequired: r.isRequired, outside: r.outside, choiceGroup: r.choiceGroup, subject: data.project('subjects', r.subject, fields) })),
      meta: { total: rows.length, fields: ['id', ...fields] },
    });
  }),
);
v1Router.get('/subjects', listRoute('subjects', (s, q, f) => data.listSubjects(s, q, f)));
v1Router.get('/subjects/:id', detailRoute('subjects', 'môn học', data.getSubject));
v1Router.get('/students', listRoute('students', (s, q) => data.listStudents(s, q)));
v1Router.get('/students/:id', detailRoute('students', 'sinh viên', data.getStudent));
v1Router.get('/lecturers', listRoute('lecturers', (s, q) => data.listLecturers(s, q)));
v1Router.get('/lecturers/:id', detailRoute('lecturers', 'giảng viên / cán bộ', data.getLecturer));

v1Router.use((req, _res, next) => next(new ApiError(404, 'NOT_FOUND', `Không có ${req.method} ${req.baseUrl}${req.path}. Xem tài liệu: ${docsUrl()}`)));
