import { eq } from 'drizzle-orm';
import { parseKagitUrl, type KagitGuideDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { kagitGuides } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { getHeadSha, getRepoMeta, GitHubError } from './engine/github.js';
import { guideOf } from './engine/manual.js';
import { analyzeRepo } from './engine/pipeline.js';

/** How long the newest commit of a branch is trusted before GitHub is asked again. */
const HEAD_TTL = 15 * 60_000;
const heads = new Map<string, { fullName: string; branch: string; sha: string; at: number }>();
const building = new Map<string, Promise<KagitGuideDto>>();

function fromGitHub(e: unknown): never {
  if (e instanceof ApiError) throw e;
  if (e instanceof GitHubError) {
    if (e.status === 404 || e.status === 451) throw new ApiError(404, 'KAGIT_REPO_NOT_FOUND', e.message);
    if (e.status === 429) {
      const retryAt = e.retryAt ? new Date(e.retryAt).toISOString() : '';
      throw new ApiError(429, 'KAGIT_RATE_LIMITED', e.message, retryAt ? { retryAt } : undefined);
    }
    throw new ApiError(503, 'KAGIT_GITHUB_UNAVAILABLE', e.message);
  }
  throw e;
}

/**
 * The setup guide for a public GitHub repository (optionally a branch and folder in it). Checks that it is a real,
 * public repository, uses its default branch unless the link names one, and caches the guide per repo + folder +
 * commit: the same commit is never analysed twice, and two people asking at once share one build.
 */
export async function guideFor(url: string): Promise<KagitGuideDto> {
  const ref = parseKagitUrl(url);
  if (!ref) throw ApiError.badRequest('Đây không phải địa chỉ kho mã GitHub. Ví dụ: https://github.com/owner/repo', { url: 'Địa chỉ GitHub không hợp lệ.' });
  const headKey = `${ref.owner}/${ref.repo}@${ref.ref ?? ''}`.toLowerCase();
  try {
    let head = heads.get(headKey);
    if (!head || Date.now() - head.at > HEAD_TTL) {
      const meta = await getRepoMeta({ owner: ref.owner, repo: ref.repo });
      if (meta.private) throw new GitHubError('Không tìm thấy kho mã này (hoặc kho đang để riêng tư).', 404);
      const branch = ref.ref ?? meta.defaultBranch;
      const [owner, name] = meta.fullName.split('/');
      const sha = await getHeadSha({ owner: owner!, repo: name! }, branch).catch((e) => {
        if (e instanceof GitHubError && (e.status === 429 || e.status === 503)) throw e;
        throw new ApiError(404, 'KAGIT_BRANCH_NOT_FOUND', `Không tìm thấy nhánh “${branch}” trong kho mã này.`);
      });
      head = { fullName: meta.fullName, branch, sha, at: Date.now() };
      heads.set(headKey, head);
      if (heads.size > 2000) heads.delete(heads.keys().next().value!);
    }
    const key = `${head.fullName.toLowerCase()}@${head.branch}:${ref.path}#${head.sha}`;
    const [row] = await db.select({ data: kagitGuides.data }).from(kagitGuides).where(eq(kagitGuides.key, key)).limit(1);
    if (row) return { ...row.data, cached: true };

    let job = building.get(key);
    if (!job) {
      const [owner, name] = head.fullName.split('/');
      const h = head;
      job = (async () => {
        const data = await analyzeRepo({ owner: owner!, repo: name!, ref: h.branch, path: ref.path });
        const guide = guideOf(data, ref.path, Date.now());
        await db
          .insert(kagitGuides)
          .values({ key, repo: h.fullName.toLowerCase(), path: ref.path, commitSha: h.sha, data: guide })
          .onConflictDoNothing();
        return { ...guide, cached: false };
      })().finally(() => building.delete(key));
      building.set(key, job);
    }
    return await job;
  } catch (e) {
    return fromGitHub(e);
  }
}

/** Ready the guide for a GitHub document in the background (an admin added or changed its link). */
export function prepareGuide(url: string | null | undefined) {
  if (!url || !parseKagitUrl(url)) return;
  void guideFor(url).catch(() => undefined);
}
