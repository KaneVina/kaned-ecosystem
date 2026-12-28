import { createHash, randomBytes } from 'node:crypto';
import { and, count, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  API_DATASET_BY_ID,
  API_DATASET_IDS,
  API_KEYS_PER_USER,
  API_LOG_DAYS,
  type ApiDatasetId,
  type ApiKeyDatasets,
  type ApiKeyDto,
  type ApiKeyInput,
  type ApiKeyLogDto,
  type ApiKeySecretDto,
  type ApiKeyStatus,
  type ApiKeyUpdate,
  type Role,
} from '@kaned/shared';
import { db } from '../../db/index.js';
import { apiKeyRequests, apiKeys, universities, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { logActivity } from '../../lib/activity.js';
import { forgetKey } from './keyCache.js';

/*
 * Kaned API keys: a public Client ID and a secret shown once. Only the secret's SHA-256 is stored (secrets are long
 * and random, so a plain hash is as safe as a slow one and lets a call find its key in one indexed lookup).
 */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
function token(length: number): string {
  const bytes = randomBytes(length * 2);
  let out = '';
  for (let i = 0; i < bytes.length && out.length < length; i++) {
    // 248 is the largest multiple of the alphabet's 56 letters under 256: no letter comes up more often.
    if (bytes[i]! < 248) out += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return out.length === length ? out : token(length);
}

export const hashSecret = (secret: string) => createHash('sha256').update(secret, 'utf8').digest('hex');
const newClientId = () => `kd_${token(20)}`;
const newSecret = () => `kds_${token(44)}`;

type KeyRow = typeof apiKeys.$inferSelect;
type Owner = { id: string; name: string; email: string; role: Role };

export const keyStatus = (k: Pick<KeyRow, 'revokedAt' | 'expiresAt'>): ApiKeyStatus =>
  k.revokedAt ? 'revoked' : k.expiresAt && k.expiresAt.getTime() <= Date.now() ? 'expired' : 'active';

/** Data sets a key may read now: personal data only while its owner is an admin. */
export function liveDatasets(datasets: ApiKeyDatasets, ownerRole: Role): ApiKeyDatasets {
  const out: ApiKeyDatasets = {};
  for (const id of API_DATASET_IDS) {
    const fields = datasets[id];
    if (!fields?.length) continue;
    if (API_DATASET_BY_ID[id].adminOnly && ownerRole !== 'ADMIN') continue;
    out[id] = fields;
  }
  return out;
}

async function schoolsById(ids: string[]) {
  if (!ids.length) return new Map<string, { id: string; code: string; nameVi: string }>();
  const rows = await db.select({ id: universities.id, code: universities.code, nameVi: universities.nameVi }).from(universities).where(inArray(universities.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

function toDto(k: KeyRow, owner: Owner, schools: Map<string, { id: string; code: string; nameVi: string }>): ApiKeyDto {
  const live = liveDatasets(k.datasets, owner.role);
  return {
    id: k.id,
    name: k.name,
    clientId: k.clientId,
    secretLast4: k.secretLast4,
    datasets: k.datasets,
    universities: k.universityIds.map((id) => schools.get(id)).filter((u): u is NonNullable<typeof u> => Boolean(u)),
    allowedIps: k.allowedIps,
    status: keyStatus(k),
    expiresAt: k.expiresAt?.toISOString() ?? null,
    revokedAt: k.revokedAt?.toISOString() ?? null,
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    lastUsedIp: k.lastUsedIp,
    useCount: k.useCount,
    rotatedAt: k.rotatedAt?.toISOString() ?? null,
    createdAt: k.createdAt.toISOString(),
    owner: { id: owner.id, name: owner.name, email: owner.email, isAdmin: owner.role === 'ADMIN' },
    inactiveDatasets: (Object.keys(k.datasets) as ApiDatasetId[]).filter((id) => k.datasets[id]?.length && !live[id]),
  };
}

async function dtos(rows: KeyRow[]) {
  const ownerIds = [...new Set(rows.map((r) => r.ownerId))];
  const owners = ownerIds.length
    ? await db.select({ id: users.id, name: users.name, email: users.email, role: users.role }).from(users).where(inArray(users.id, ownerIds))
    : [];
  const byId = new Map(owners.map((o) => [o.id, o as Owner]));
  const schools = await schoolsById([...new Set(rows.flatMap((r) => r.universityIds))]);
  return rows.map((r) => toDto(r, byId.get(r.ownerId)!, schools));
}

async function me(userId: string): Promise<Owner> {
  const [u] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw ApiError.unauthorized();
  return u as Owner;
}

/** Personal data sets need an admin; checked when a key is made or edited, and again on every call. */
function checkDatasets(datasets: ApiKeyDatasets, role: Role) {
  const blocked = (Object.keys(datasets) as ApiDatasetId[]).filter((id) => API_DATASET_BY_ID[id].adminOnly && role !== 'ADMIN');
  if (blocked.length) {
    throw new ApiError(403, 'ADMIN_ONLY_DATASET', `Chỉ admin mới tạo được khoá đọc ${blocked.map((id) => API_DATASET_BY_ID[id].label.toLowerCase()).join(', ')} (dữ liệu cá nhân).`);
  }
}

async function checkSchools(ids: string[]) {
  if (!ids.length) return;
  const found = await schoolsById(ids);
  if (found.size !== new Set(ids).size) throw ApiError.badRequest('Có trường không tồn tại.', { universityIds: 'Có trường không tồn tại.' });
}

async function owned(userId: string, id: string, role: Role) {
  const [k] = await db.select().from(apiKeys).where(eq(apiKeys.id, id)).limit(1);
  // Someone else's key: admins may see and revoke it; to everyone else it does not exist.
  if (!k || (k.ownerId !== userId && role !== 'ADMIN')) throw ApiError.notFound('Không tìm thấy khoá.');
  return k;
}

export async function listMine(userId: string) {
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.ownerId, userId)).orderBy(desc(apiKeys.createdAt));
  return dtos(rows);
}

/** Admins: every key on Kaned, newest first. */
export async function listAll() {
  const rows = await db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt)).limit(500);
  return dtos(rows);
}

export async function create(userId: string, input: ApiKeyInput): Promise<ApiKeySecretDto> {
  const owner = await me(userId);
  checkDatasets(input.datasets, owner.role);
  await checkSchools(input.universityIds);
  const [{ n }] = await db
    .select({ n: count() })
    .from(apiKeys)
    .where(and(eq(apiKeys.ownerId, userId), isNull(apiKeys.revokedAt)));
  if (n >= API_KEYS_PER_USER) throw ApiError.conflict(`Mỗi tài khoản giữ tối đa ${API_KEYS_PER_USER} khoá đang dùng. Thu hồi bớt khoá cũ trước.`);
  const secret = newSecret();
  const [row] = await db
    .insert(apiKeys)
    .values({
      ownerId: userId,
      name: input.name,
      clientId: newClientId(),
      secretHash: hashSecret(secret),
      secretLast4: secret.slice(-4),
      datasets: input.datasets,
      universityIds: input.universityIds,
      allowedIps: input.allowedIps,
      expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null,
    })
    .returning();
  if (owner.role === 'ADMIN') void logActivity(userId, 'create', 'apiKey', row!.id, `Tạo khoá API “${input.name}” (${Object.keys(input.datasets).join(', ')})`);
  const [key] = await dtos([row!]);
  return { key: key!, clientId: row!.clientId, secret };
}

export async function update(userId: string, role: Role, id: string, input: ApiKeyUpdate) {
  const k = await owned(userId, id, role);
  if (k.ownerId !== userId) throw ApiError.forbidden('Chỉ người tạo khoá mới sửa được khoá.');
  if (k.revokedAt) throw ApiError.conflict('Khoá đã thu hồi, không sửa được.');
  checkDatasets(input.datasets, role);
  await checkSchools(input.universityIds);
  const [row] = await db
    .update(apiKeys)
    .set({ name: input.name, datasets: input.datasets, universityIds: input.universityIds, allowedIps: input.allowedIps })
    .where(eq(apiKeys.id, id))
    .returning();
  forgetKey(k.secretHash);
  if (role === 'ADMIN') void logActivity(userId, 'update', 'apiKey', id, `Sửa khoá API “${input.name}”`);
  return (await dtos([row!]))[0]!;
}

/** A new secret for the same key: the old one stops at once. Shown once, like at creation. */
export async function rotate(userId: string, role: Role, id: string): Promise<ApiKeySecretDto> {
  const k = await owned(userId, id, role);
  if (k.ownerId !== userId) throw ApiError.forbidden('Chỉ người tạo khoá mới tạo lại được secret.');
  if (k.revokedAt) throw ApiError.conflict('Khoá đã thu hồi.');
  const secret = newSecret();
  const [row] = await db
    .update(apiKeys)
    .set({ secretHash: hashSecret(secret), secretLast4: secret.slice(-4), rotatedAt: new Date() })
    .where(eq(apiKeys.id, id))
    .returning();
  forgetKey(k.secretHash);
  if (role === 'ADMIN') void logActivity(userId, 'update', 'apiKey', id, `Tạo lại secret của khoá API “${k.name}”`);
  const [key] = await dtos([row!]);
  return { key: key!, clientId: row!.clientId, secret };
}

export async function revoke(userId: string, role: Role, id: string) {
  const k = await owned(userId, id, role);
  if (k.revokedAt) return (await dtos([k]))[0]!;
  const [row] = await db.update(apiKeys).set({ revokedAt: new Date(), revokedBy: userId }).where(eq(apiKeys.id, id)).returning();
  forgetKey(k.secretHash);
  if (role === 'ADMIN') void logActivity(userId, 'remove', 'apiKey', id, `Thu hồi khoá API “${k.name}”${k.ownerId !== userId ? ' của người khác' : ''}`);
  return (await dtos([row!]))[0]!;
}

/** Deleting takes the key and its log away for good; a key still in use is revoked first. */
export async function remove(userId: string, role: Role, id: string) {
  const k = await owned(userId, id, role);
  if (!k.revokedAt) throw ApiError.conflict('Thu hồi khoá trước khi xoá.');
  await db.delete(apiKeys).where(eq(apiKeys.id, id));
  forgetKey(k.secretHash);
}

export async function log(userId: string, role: Role, id: string): Promise<ApiKeyLogDto> {
  const k = await owned(userId, id, role);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [items, [recent]] = await Promise.all([
    db.select().from(apiKeyRequests).where(eq(apiKeyRequests.keyId, id)).orderBy(desc(apiKeyRequests.createdAt)).limit(100),
    db
      .select({ n: count() })
      .from(apiKeyRequests)
      .where(and(eq(apiKeyRequests.keyId, id), gte(apiKeyRequests.createdAt, since))),
  ]);
  return {
    total: k.useCount,
    last30Days: recent?.n ?? 0,
    items: items.map((r) => ({ id: r.id, method: r.method, path: r.path, status: r.status, rows: r.rows, ip: r.ip, ms: r.ms, at: r.createdAt.toISOString() })),
  };
}

/** Call logs past API_LOG_DAYS, deleted for good. */
export async function sweepApiLogs() {
  const gone = await db
    .delete(apiKeyRequests)
    .where(lt(apiKeyRequests.createdAt, new Date(Date.now() - API_LOG_DAYS * 86_400_000)))
    .returning({ id: apiKeyRequests.id });
  return gone.length;
}

/** Counts a call on its key (throttled by the caller) and writes its log line. Never throws. */
export async function recordCall(keyId: string, line: { method: string; path: string; status: number; rows: number | null; ip: string | null; ms: number }, touch: boolean) {
  try {
    await db.insert(apiKeyRequests).values({ keyId, ...line, path: line.path.slice(0, 300) });
    await db
      .update(apiKeys)
      .set({ useCount: sql`${apiKeys.useCount} + 1`, ...(touch ? { lastUsedAt: new Date(), lastUsedIp: line.ip } : {}) })
      .where(eq(apiKeys.id, keyId));
  } catch (e) {
    console.warn(`  [api] could not log a call: ${(e as Error).message}`);
  }
}
