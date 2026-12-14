// Adapted from gitmanual (https://github.com/zainudinnoori/gitmanual), lib/github.ts. MIT License,
// Copyright (c) 2026 gitmanual contributors. See THIRD_PARTY_NOTICES.md.
export type RepoRef = { owner: string; repo: string; ref?: string };

export type RepoMeta = {
  fullName: string;
  description: string | null;
  defaultBranch: string;
  language: string | null;
  stars: number;
  license: string | null;
  htmlUrl: string;
  pushedAt: string;
  openIssues: number;
  topics: string[];
  archived: boolean;
  homepage: string | null;
  private?: boolean; // read with a visitor's own GitHub access (lib/session.ts), never saved
  createdAt?: string; // missing on manuals saved before it was read
  ownerType?: "User" | "Organization";
};

export type TreeEntry = { path: string; size: number };

import { env } from '../../../env.js';

const MAX_FILE_BYTES = 200_000;

/** status: GitHub's answer; retryAt: when GitHub's rate limit resets (ms), for "try again at …". */
export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAt: number | null = null,
  ) {
    super(message);
  }
}

// Kaned's change: the token is the server's GITHUB_TOKEN only (no visitor tokens, no private repos). It is sent to
// api.github.com in a header and never logged, returned or stored.
function headers(accept = 'application/vnd.github+json'): Record<string, string> {
  const h: Record<string, string> = { Accept: accept, 'User-Agent': 'kaned-kagit' };
  if (env.GITHUB_TOKEN) h.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  return h;
}

// GitHub sometimes drops a connection or answers 502/503/504 for a moment. Try again twice, after a short pause,
// before failing the whole analysis; real answers (404, rate limits) come back right away.
async function fetchRetry(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
      if (attempt < 3 && [502, 503, 504].includes(res.status)) throw new Error(`GitHub answered ${res.status}`);
      return res;
    } catch (e) {
      if (attempt >= 3) throw new GitHubError('GitHub không phản hồi. Thử lại sau ít phút.', 503);
      await new Promise((r) => setTimeout(r, attempt * 600));
    }
  }
}

function resetAt(res: Response): number | null {
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) return reset * 1000;
  const after = Number(res.headers.get('retry-after'));
  return Number.isFinite(after) && after > 0 ? Date.now() + after * 1000 : null;
}

async function gh<T>(path: string): Promise<T> {
  const res = await fetchRetry(`https://api.github.com${path}`, { headers: headers() });
  if (!res.ok) {
    if (res.status === 404) throw new GitHubError('Không tìm thấy kho mã này (hoặc kho đang để riêng tư).', 404);
    if (res.status === 451) throw new GitHubError('GitHub đã chặn kho mã này.', 451);
    if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) {
      throw new GitHubError('GitHub đang giới hạn lượt đọc. Hãy thử lại sau.', 429, resetAt(res));
    }
    throw new GitHubError(`GitHub trả lỗi ${res.status}.`, res.status >= 500 ? 503 : 502);
  }
  return res.json() as Promise<T>;
}

export async function getRepoMeta({ owner, repo }: RepoRef): Promise<RepoMeta> {
  const r = await gh<any>(`/repos/${owner}/${repo}`);
  return {
    fullName: r.full_name,
    description: r.description,
    defaultBranch: r.default_branch,
    language: r.language,
    stars: r.stargazers_count,
    license: r.license?.spdx_id ?? null,
    htmlUrl: r.html_url,
    pushedAt: r.pushed_at,
    openIssues: r.open_issues_count ?? 0,
    topics: r.topics ?? [],
    archived: Boolean(r.archived),
    private: Boolean(r.private),
    createdAt: r.created_at,
    ownerType: r.owner?.type === "Organization" ? "Organization" : "User",
    homepage: r.homepage ? (/^https?:\/\//.test(r.homepage) ? r.homepage : `https://${r.homepage}`) : null,
  };
}

export async function getTree({ owner, repo }: RepoRef, ref: string): Promise<{ entries: TreeEntry[]; truncated: boolean }> {
  const t = await gh<any>(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
  const entries: TreeEntry[] = (t.tree ?? [])
    .filter((e: any) => e.type === "blob")
    .map((e: any) => ({ path: e.path as string, size: (e.size as number) ?? 0 }));
  return { entries, truncated: Boolean(t.truncated) };
}

// The commit a branch points at right now; guides are cached per commit.
export async function getHeadSha({ owner, repo }: RepoRef, branch: string): Promise<string> {
  const r = await gh<any>(`/repos/${owner}/${repo}/git/ref/heads/${branch.split("/").map(encodeURIComponent).join("/")}`);
  const sha = r?.object?.sha;
  if (typeof sha !== "string" || !/^[0-9a-f]{40}$/.test(sha)) throw new GitHubError(`Couldn't find the latest commit on ${branch}.`, 502);
  return sha;
}

// raw.githubusercontent.com does not count against the REST API rate limit (public repos only).
export async function getFiles(
  { owner, repo }: RepoRef,
  ref: string,
  entries: TreeEntry[],
  ): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(
    entries
      .filter((e) => e.size <= MAX_FILE_BYTES)
      .map(async (e) => {
        const path = e.path.split("/").map(encodeURIComponent).join("/");
        const url = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${path}`;
        // Kaned: a file that does not answer is left out rather than failing the guide.
        const res = await fetchRetry(url, {}).catch(() => null);
        if (res?.ok) out[e.path] = await res.text();
      }),
  );
  // In the order asked for, not the order the downloads finished: "the first .env example" or "the first Python
  // version" mustn't change from one re-read to the next with network timing.
  return Object.fromEntries(entries.filter((e) => e.path in out).map((e) => [e.path, out[e.path]]));
}

// Latest stable release that actually ships files; falls back to a pre-release with files.
export async function getLatestRelease({ owner, repo }: RepoRef): Promise<any | null> {
  const releases = await gh<any[]>(`/repos/${owner}/${repo}/releases?per_page=10`).catch((e) => {
    if (e instanceof GitHubError && e.status === 404) return [];
    throw e;
  });
  const published = releases.filter((r) => !r.draft);
  return (
    published.find((r) => !r.prerelease && r.assets?.length) ??
    published.find((r) => r.assets?.length) ??
    published.find((r) => !r.prerelease) ??
    null
  );
}

