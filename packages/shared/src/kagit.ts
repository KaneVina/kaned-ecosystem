import { z } from 'zod';

/**
 * KaGit: setup guides for public GitHub repositories, built by rules from the repository's own files (adapted from
 * gitmanual, MIT; see THIRD_PARTY_NOTICES.md). No AI, nothing runs from the repository.
 */
export type KagitOs = 'windows' | 'mac' | 'linux';
export const KAGIT_OS: KagitOs[] = ['windows', 'mac', 'linux'];
export const KAGIT_OS_LABEL: Record<KagitOs, string> = { windows: 'Windows', mac: 'macOS', linux: 'Linux' };

export interface KagitRepoRef {
  owner: string;
  repo: string;
  /** A branch from /tree/<branch>; null = the default branch. */
  ref: string | null;
  /** A folder inside the repo (/tree/<branch>/<path>), or ''. */
  path: string;
}

/**
 * Accepts "owner/repo", "github.com/owner/repo", full URLs, git@ addresses, .git suffixes and /tree/<branch>/<path>.
 * Adapted from gitmanual lib/github.ts parseRepoUrl (MIT).
 */
export function parseKagitUrl(input: string): KagitRepoRef | null {
  let s = String(input ?? '').trim();
  if (!s || s.length > 500) return null;
  s = s.replace(/^git@github\.com:/i, 'github.com/');
  s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const hostless = !/^[\w.-]+\.[a-z]{2,}\//i.test(s);
  if (/^github\.com\//i.test(s)) s = s.slice('github.com/'.length);
  else if (!hostless) return null; // another site
  const parts = s.split(/[?#]/)[0]!.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0]!;
  const repo = parts[1]!.replace(/\.git$/i, '');
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner) || !/^[\w.-]{1,100}$/.test(repo) || repo === '.' || repo === '..') return null;
  if (hostless && parts.length > 2 && parts[2] !== 'tree') return null;
  const ref = parts[2] === 'tree' && parts[3] ? decodeURIComponent(parts[3]) : null;
  const path = ref ? parts.slice(4).map((p) => decodeURIComponent(p)).filter((p) => p !== '.' && p !== '..').join('/') : '';
  return { owner, repo, ref, path };
}

/** The canonical link KaGit shares: github.com/owner/repo[/tree/ref/path]. */
export function kagitRepoUrl(r: KagitRepoRef): string {
  const base = `https://github.com/${r.owner}/${r.repo}`;
  return r.ref ? `${base}/tree/${r.ref}${r.path ? `/${r.path}` : ''}` : base;
}

export const kagitRequestSchema = z.object({ url: z.string().trim().min(3).max(500) });

export type KagitTone = 'yes' | 'maybe' | 'no';

export interface KagitStepDto {
  title: string;
  commands: string[];
  note?: string;
  /** The step is the README's own commands. */
  fromReadme: boolean;
}

export interface KagitSystemDto {
  verdict: KagitTone;
  headline: string;
  reasons: string[];
  downloads: { name: string; url: string; arch: string | null; recommended: boolean }[];
  downloadPage: string | null;
  installCommands: { method: string; command: string; kind: string }[];
  steps: KagitStepDto[];
  notes: string[];
}

export interface KagitGuideDto {
  repo: string;
  description: string | null;
  htmlUrl: string;
  readmeUrl: string | null;
  branch: string;
  commit: string;
  path: string;
  license: string | null;
  stars: number;
  archived: boolean;
  pushedAt: string;
  website: string | null;
  docs: string | null;
  /** The repo's own setup guide (Markdown, sanitized on display) and where it lives. */
  setupDoc: { path: string; label: string; url: string; markdown: string } | null;
  difficulty: string;
  beforeYouStart: { question: string; answer: string; detail: string; tone: KagitTone }[];
  systems: Record<KagitOs, KagitSystemDto>;
  parts: { runtimes: string[]; tools: string[]; packageManagers: string[]; services: string[] };
  envVars: { name: string; example: string; secret: boolean; optional: boolean; source: string }[];
  analyzedAt: string;
  /** Served from the cache (same commit). */
  cached: boolean;
}

/** Answer when GitHub says no: why, and when to try again (rate limit). */
export interface KagitErrorDetails {
  retryAt?: string | null;
}
