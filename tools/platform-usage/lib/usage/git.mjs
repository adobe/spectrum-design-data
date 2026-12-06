// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { UsageError } from "./common.mjs";

const git = (args, opts = {}) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  });

const gitOrFail = (code, what, args, opts) => {
  try {
    return git(args, opts);
  } catch (e) {
    throw new UsageError(
      code,
      `${what}: ${
        String(e.stderr || e.message)
          .trim()
          .split("\n")[0]
      }`,
    );
  }
};

// A url or ref that starts with "-" would be read by git as an option (`--upload-pack=cmd` runs a command).
export function checkUrl(url) {
  if (/[\s\x00-\x1f\x7f]/.test(url) || !/^(https:\/\/|file:\/\/|\/)/.test(url))
    throw new UsageError(
      1,
      "a remote must be an https:// or file:// url or an absolute path, without whitespace",
    );
  return url;
}

export function checkRef(ref) {
  if (!/^[A-Za-z0-9._@+\/][A-Za-z0-9._@+\/-]*$/.test(ref) || ref.includes(".."))
    throw new UsageError(
      1,
      `not a usable tag or branch name: ${JSON.stringify(ref)}`,
    );
  return ref;
}

// The version in a tag like gen2-2.0.0-beta.7 or @react-spectrum/s2@1.9.0, or null when the tag carries none.
export function tagVersion(t) {
  const m = t.match(/(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  return (
    m && { core: m.slice(1, 4).map(Number), pre: m[4]?.split(".") ?? null }
  );
}

// Semver precedence for tags like gen2-2.0.0-beta.7 or @react-spectrum/s2@1.9.0.
export function compareTags(a, b) {
  const [x, y] = [tagVersion(a), tagVersion(b)];
  if (!x || !y) throw new UsageError(4, `tag is not a version: ${x ? b : a}`);
  for (let i = 0; i < 3; i++)
    if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (!x.pre || !y.pre) return x.pre ? -1 : y.pre ? 1 : 0;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const [pn, qn] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (pn && qn) {
      if (+p !== +q) return +p - +q;
    } else if (pn !== qn) return pn ? -1 : 1;
    else if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

// `show-ref` exits 1 with no output when the repository has no tags; that is an empty set, not a broken checkout.
function localTags(repo, label) {
  try {
    return git(["-C", repo, "show-ref", "--tags", "-d"]);
  } catch (e) {
    if (e.status === 1 && !String(e.stderr).trim() && !e.stdout) return "";
    throw new UsageError(
      1,
      label
        ? `clone for ${label} is not a git checkout`
        : `${repo} is not a git checkout: ${
            String(e.stderr || e.message)
              .trim()
              .split("\n")[0]
          }`,
    );
  }
}

// A working checkout (has .git) or a bare repository (HEAD and refs/ only).
export function isClone(repo) {
  if (existsSync(join(repo, ".git"))) return true;
  try {
    // A subdirectory of a bare repository reports a different git dir.
    return (
      git(["-C", repo, "rev-parse", "--is-bare-repository"]).trim() ===
        "true" &&
      realpathSync(
        git(["-C", repo, "rev-parse", "--absolute-git-dir"]).trim(),
      ) === realpathSync(repo)
    );
  } catch {
    return false;
  }
}

// Map of tag -> commit sha for tags matching `pattern`, from `git ls-remote` (remote url) or the local clone.
export function listTags({ repo, url }, pattern, label) {
  const out = url
    ? gitOrFail(3, `cannot read tags from ${url}`, [
        "ls-remote",
        "--tags",
        "--",
        checkUrl(url),
      ])
    : localTags(repo, label);
  const tags = new Map();
  for (const line of out.split("\n")) {
    const m = line.match(/^([0-9a-f]{40})\s+refs\/tags\/(.+?)(\^\{\})?$/);
    if (!m || !pattern.test(m[2])) continue;
    // Peeled lines (^{}) carry the commit for annotated tags and win over the tag object line.
    if (m[3] || !tags.has(m[2])) tags.set(m[2], m[1]);
  }
  return tags;
}

export function latestTag(tags) {
  if (tags.size === 0)
    throw new UsageError(
      1,
      "no release tag matches the platform's tag pattern (fetch the tags, or pass --ref)",
    );
  return [...tags.keys()].sort(compareTags).at(-1);
}

// Commit sha of a tag or branch, without reading any files.
export function resolveSha({ repo, url }, ref, tags) {
  if (tags?.has(ref)) return tags.get(ref);
  if (url) {
    const out = gitOrFail(3, `cannot read ${ref} from ${url}`, [
      "ls-remote",
      "--",
      checkUrl(url),
      checkRef(ref),
      `refs/heads/${checkRef(ref)}`,
    ]);
    const m = out.match(/^([0-9a-f]{40})\s+refs\/heads\//m);
    if (!m)
      throw new UsageError(
        1,
        `${ref} is not a branch or release tag of ${url}`,
      );
    return m[1];
  }
  return gitOrFail(1, `${ref} is not a ref of ${repo}`, [
    "-C",
    repo,
    "rev-parse",
    "--verify",
    `${checkRef(ref)}^{commit}`,
  ]).trim();
}

// Clone without a working tree, so `git archive` reads objects only. Shallow, blobs fetched on demand.
export function cloneBare(url, ref, dir) {
  gitOrFail(3, `cannot clone ${url}`, [
    "clone",
    "--quiet",
    "--depth",
    "1",
    "--filter=blob:none",
    "--no-checkout",
    "--branch",
    checkRef(ref),
    "--",
    checkUrl(url),
    dir,
  ]);
  return dir;
}

export const commitDate = (repo, sha) =>
  gitOrFail(1, `cannot read commit ${sha}`, [
    "-C",
    repo,
    "show",
    "-s",
    "--format=%cs",
    sha,
  ]).trim();

// Export `paths` of `sha` into `dir` without touching the checkout's working tree.
// A path the ref does not have is skipped here; the extractor then reports the ones it needs as missing.
export function materialize(repo, sha, wanted, dir) {
  const listed = spawnSync(
    "git",
    ["-C", repo, "ls-tree", "--name-only", sha, "--", ...wanted],
    { encoding: "utf8" },
  );
  if (listed.status !== 0)
    throw new UsageError(
      4,
      `unrecognized layout: cannot read ${sha}: ${String(listed.stderr).trim()}`,
    );
  const have = new Set(listed.stdout.split("\n").filter(Boolean));
  const paths = wanted.filter((p) => have.has(p));
  const ar = spawnSync("git", ["-C", repo, "archive", sha, "--", ...paths], {
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (ar.status !== 0)
    throw new UsageError(
      4,
      `unrecognized layout: git archive ${sha} ${paths.join(" ")} failed: ${String(ar.stderr).trim()}`,
    );
  const tar = spawnSync("tar", ["-x", "-C", dir], { input: ar.stdout });
  if (tar.status !== 0)
    throw new UsageError(1, `tar failed: ${String(tar.stderr).trim()}`);
}

const DAY = 86400000;
export const STALE_TAG_DAYS = 90;
export const STALE_FETCH_DAYS = 7;

// Warnings about a local clone, from its own files only (never a network call): the newest release tag is old, the clone
// was not fetched lately (mtime of FETCH_HEAD), or the release commit is on no default branch (a release branch is legitimate).
export function cloneWarnings(repo, sha, tagDate, now = Date.now()) {
  const out = [];
  const age = (now - Date.parse(tagDate)) / DAY;
  if (age > STALE_TAG_DAYS)
    out.push(
      `newest release tag is ${Math.floor(age)} days old (${tagDate}); fetch the clone's tags if a newer release exists`,
    );
  let fetched = null;
  try {
    const fh = git([
      "-C",
      repo,
      "rev-parse",
      "--git-path",
      "FETCH_HEAD",
    ]).trim();
    fetched = statSync(isAbsolute(fh) ? fh : join(repo, fh)).mtimeMs;
  } catch {}
  if (fetched === null)
    out.push(
      "the clone has no recorded fetch (no FETCH_HEAD): tags may be stale",
    );
  else if ((now - fetched) / DAY > STALE_FETCH_DAYS)
    out.push(
      `the clone was last fetched ${Math.floor((now - fetched) / DAY)} days ago: tags may be stale`,
    );
  const heads = [
    "refs/remotes/origin/HEAD",
    "refs/remotes/origin/main",
    "refs/remotes/origin/master",
    "refs/heads/main",
    "refs/heads/master",
  ].filter(
    (r) =>
      spawnSync("git", [
        "-C",
        repo,
        "rev-parse",
        "--verify",
        "--quiet",
        `${r}^{commit}`,
      ]).status === 0,
  );
  if (
    heads.length > 0 &&
    !heads.some(
      (r) =>
        spawnSync("git", ["-C", repo, "merge-base", "--is-ancestor", sha, r])
          .status === 0,
    )
  )
    out.push(
      `the release commit ${sha.slice(0, 9)} is not on the default branch`,
    );
  return out;
}
