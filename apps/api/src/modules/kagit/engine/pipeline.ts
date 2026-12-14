// Adapted from gitmanual (https://github.com/zainudinnoori/gitmanual), lib/pipeline.ts (analyzeRepo only; no
// database, views, search-engine pings or AI summary). MIT License, Copyright (c) 2026 gitmanual contributors.
// See THIRD_PARTY_NOTICES.md. Reads files over HTTP only: nothing from the repository is ever run.
import { analyze, inFolder, mainSubfolder, presentPaths, selectFiles, type Analysis } from "./detect.js";
import { getFiles, getHeadSha, getLatestRelease, getRepoMeta, getTree, GitHubError, type RepoMeta, type RepoRef } from "./github.js";
import { findDocsLink, findDownloadPage, findSetupDocs, findSetupScripts, type Guides, type SetupDoc } from "./guides.js";
import { parseRelease, readmeInstallCommands, type InstallOptions } from "./install.js";
import { OS_LIST } from "./os.js";
import { declaredPlatforms, mentions } from "./platforms.js";
import { hardwareDocs } from "./hardware.js";
import { platformFiles, platformOnly } from "./platform.js";

export type RepoData = {
  meta: RepoMeta & { branch: string; fileCount: number; treeTruncated: boolean; commit?: string };
  analysis: Analysis;
  install: InstallOptions;
  guides: Guides;
  files: Record<string, string>;
};

export async function analyzeRepo(ref: RepoRef & { path?: string }): Promise<RepoData> {
  const meta = await getRepoMeta(ref);
  // Kaned: public repositories only.
  if (meta.private) throw new GitHubError('Không tìm thấy kho mã này (hoặc kho đang để riêng tư).', 404);
  const branch = ref.ref ?? meta.defaultBranch;
  const [{ entries, truncated }, rawRelease, commit] = await Promise.all([
    getTree(ref, branch),
    getLatestRelease(ref),
    getHeadSha(ref, branch).catch(() => undefined),
  ]);
  const docs = findSetupDocs(entries);
  const docEntry = docs[0] && entries.find((e) => e.path === docs[0].path);
  const rootFiles = await getFiles(ref, branch, [...selectFiles(entries), ...(docEntry ? [docEntry] : [])]);
  // A project kept whole in one folder (src/Cargo.toml and nothing at the root): its files are read as the root's,
  // and the steps start in that folder. The root's README and workflows stay.
  // Kaned: a link to a folder (/tree/<branch>/<path>) makes that folder the project's home.
  const workdir = ref.path && entries.some((e) => e.path.startsWith(`${ref.path}/`)) ? ref.path : mainSubfolder(entries);
  const sub = workdir ? inFolder(entries, workdir) : [];
  const subPicked = selectFiles(sub).filter((e) => !/^readme(\.\w+)?$/i.test(e.path) && !(e.path in rootFiles));
  const subFiles = subPicked.length
    ? await getFiles(ref, branch, subPicked.map((e) => ({ ...e, path: `${workdir}/${e.path}` })))
    : {};
  const files = { ...rootFiles, ...subFiles }; // real paths, as listed under "Files we read"
  const asRoot = { ...rootFiles, ...Object.fromEntries(Object.entries(subFiles).map(([p, t]) => [p.slice(workdir!.length + 1), t])) };
  // Project files that say which system the code is written for: read only for that check, not kept with the manual.
  const platformExtra = await getFiles(ref, branch, platformFiles(entries).filter((e) => !(e.path in files))).catch(() => ({}) as Record<string, string>);
  const [owner, name] = meta.fullName.split("/");
  const treePaths = entries.map((e) => e.path);
  const analysis = workdir
    ? analyze(
        { owner, repo: name },
        asRoot,
        new Set([...presentPaths(entries), ...presentPaths(sub)]),
        [...treePaths.filter((p) => !p.includes("/")), ...sub.map((e) => e.path)],
        meta.language,
        meta.description,
        { workdir, treePaths },
      )
    : analyze({ owner, repo: name }, files, presentPaths(entries), treePaths, meta.language, meta.description);

  const readme = Object.entries(files).find(([p]) => /^readme(\.\w+)?$/i.test(p))?.[1];
  const release = parseRelease(rawRelease);
  const text = `${meta.description ?? ""}\n${readme ?? ""}`;
  const declared = declaredPlatforms(meta.description, readme);
  // A ready-made download for a system beats a sentence saying it's unsupported (the README may be out of date).
  if (declared) declared.unsupported = declared.unsupported.filter((os) => !release?.assets.some((a) => a.os === os));
  const commands = readmeInstallCommands(readme, { owner, name })
    .filter((c) => !/compose/.test(c.command) || composeRunsApp(files, readme, name))
    .map((c) => ({
      ...c,
      // Homebrew, Nix and install scripts also run on Linux, but only count there when the project mentions Linux.
      os: c.os.filter(
        (os) =>
          !declared?.unsupported.includes(os) &&
          (os !== "linux" || !/^(Homebrew|Nix|install script)$/.test(c.method) || mentions(text, "linux") || Boolean(release?.assets.some((a) => a.os === "linux"))),
      ),
    }))
    .filter((c) => c.os.length);
  const downloadPage = findDownloadPage(readme, { name, website: meta.homepage });
  const install: InstallOptions = {
    release,
    commands,
    declared: declared?.unsupported.length ? declared : null,
    platforms: OS_LIST.filter(
      (os) =>
        release?.assets.some((a) => a.os === os) || commands.some((c) => c.kind === "app" && c.os.includes(os)) || downloadPage?.platforms.includes(os),
    ),
    downloadPage,
  };
  // Made for one system: unless the README already says which ones aren't supported.
  if (!install.declared)
    install.only = platformOnly({
      description: meta.description,
      readme,
      paths: entries.map((e) => e.path),
      files: { ...platformExtra, ...Object.fromEntries(Object.entries(files).filter(([p]) => /^\.github\/workflows\/|(^|\/)(Cargo\.toml|Package\.swift|meson\.build|CMakeLists\.txt|configure\.ac)$|\.(cs|vb|fs)proj$/.test(p))) },
      release,
      language: meta.language,
    });
  const docsLink = findDocsLink(readme, { name, website: meta.homepage });
  const guides: Guides = {
    website: meta.homepage,
    docs: docsLink && docsLink !== meta.homepage ? docsLink : null,
    doc: usableDoc(docs[0], files),
    otherDocs: docs.slice(1),
    scripts: findSetupScripts(entries),
    devcontainer: entries.some((e) => e.path === ".devcontainer/devcontainer.json" || e.path === ".devcontainer.json"),
  };

  // Pages about hardware (docs/gpu.mdx…), for the Hardware tab only: read after the analysis, so they can't change the
  // steps, and best effort (raw files, which don't count against GitHub's API limit).
  const hwPicked = hardwareDocs(entries).filter((e) => !(e.path in files));
  const hwFiles = hwPicked.length ? await getFiles(ref, branch, hwPicked).catch(() => ({}) as Record<string, string>) : {};
  return {
    meta: { ...meta, branch, fileCount: entries.length, treeTruncated: truncated, ...(commit && { commit }) },
    analysis,
    install,
    guides,
    files: { ...files, ...hwFiles },
  };
}

// A CONTRIBUTING file only counts as a setup guide when it actually has a setup section.
function usableDoc(doc: SetupDoc | undefined, files: Record<string, string>): Guides["doc"] {
  const text = doc && files[doc.path];
  if (!doc || !text) return null;
  if (doc.label === "Contributing guide") {
    if (!/^#{1,4}\s.*\b(set ?up|install|getting started|prerequisites|development environment|build(ing)?|local development)\b/im.test(text)) return null;
    return { ...doc, label: "Development setup", markdown: text.slice(0, 20000) };
  }
  return { ...doc, markdown: text.slice(0, 20000) };
}

// "docker compose up" starts the app itself only if a compose file builds or pulls this project, not just its databases.
function composeRunsApp(files: Record<string, string>, readme: string | undefined, name: string): boolean {
  const own = (text: string | undefined) =>
    Boolean(text) && (/^\s*build:/m.test(text!) || new RegExp(`^\\s*image:.*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "im").test(text!));
  const compose = ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"].map((p) => files[p]).find(Boolean);
  return own(compose) || own(readme);
}
