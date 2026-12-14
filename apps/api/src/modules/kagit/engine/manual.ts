// Adapted from gitmanual (https://github.com/zainudinnoori/gitmanual), lib/manual.ts. MIT License,
// Copyright (c) 2026 gitmanual contributors. See THIRD_PARTY_NOTICES.md.
import { beforeYouStart, asked } from "./facts.js";
import { fitCheck } from "./fit.js";
import { OS_LIST, type OS } from "./os.js";
import type { RepoData } from "./pipeline.js";
import type { KagitGuideDto, KagitOs } from "@kaned/shared";

// Kaned: gitmanual's manualFacts, reshaped into KaGit's guide (no votes, setup scripts, flowcharts or Markdown
// export). Same rules: every step comes from the repository's files; nothing is written by a model.
export function guideOf(d: RepoData, path: string, analyzedAt: number): Omit<KagitGuideDto, "cached"> {
  const { meta, analysis: a, install, guides } = d;
  const systems = {} as KagitGuideDto["systems"];
  for (const os of OS_LIST as OS[]) {
    const fit = fitCheck(a, install, os, null, meta.archived);
    systems[os as KagitOs] = {
      verdict: fit.status,
      headline: fit.headline,
      reasons: fit.reasons,
      downloads: (install.release?.assets ?? [])
        .filter((x) => x.os === os)
        .map((x) => ({ name: x.name, url: x.url, arch: x.arch, recommended: x.recommended })),
      downloadPage: install.downloadPage?.urls[os] ?? null,
      installCommands: install.commands.filter((c) => c.os.includes(os)).map((c) => ({ method: c.method, command: c.command, kind: c.kind })),
      steps: a.steps[os].map((s) => ({ title: s.title, commands: s.commands, ...(s.note ? { note: s.note } : {}), fromReadme: s.from === "readme" })),
      notes: a.osNotes[os] ?? [],
    };
  }
  const readmePath = Object.keys(d.files).find((p) => /^readme(\.\w+)?$/i.test(p)) ?? null;
  const blob = (p: string) => `${meta.htmlUrl}/blob/${encodeURIComponent(meta.branch)}/${p.split("/").map(encodeURIComponent).join("/")}`;
  return {
    repo: meta.fullName,
    description: meta.description,
    htmlUrl: meta.htmlUrl,
    readmeUrl: readmePath ? blob(readmePath) : null,
    branch: meta.branch,
    commit: meta.commit ?? "",
    path,
    license: meta.license,
    stars: meta.stars,
    archived: meta.archived,
    pushedAt: meta.pushedAt,
    website: guides.website,
    docs: guides.docs,
    setupDoc: guides.doc ? { path: guides.doc.path, label: guides.doc.label, url: blob(guides.doc.path), markdown: guides.doc.markdown } : null,
    difficulty: a.difficulty.label,
    beforeYouStart: beforeYouStart(d).map((f) => ({ question: asked(f, meta.fullName), answer: f.a, detail: f.why, tone: f.tone })),
    systems,
    parts: {
      runtimes: a.runtimes.map((r) => (r.detail ? `${r.name} ${r.detail}` : r.name)),
      tools: a.tools,
      packageManagers: a.packageManagers.map((p) => p.name),
      services: a.services.map((s) => s.name),
    },
    envVars: a.envVars.map((e) => ({ name: e.name, example: e.example, secret: e.secret, optional: Boolean(e.optional), source: e.source })),
    analyzedAt: new Date(analyzedAt).toISOString(),
  };
}
