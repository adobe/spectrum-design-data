// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { execFileSync, spawnSync } from "node:child_process";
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

// Semver precedence for tags like gen2-2.0.0-beta.7 or @react-spectrum/s2@1.9.0.
export function compareTags(a, b) {
  const parse = (t) => {
    const m = t.match(/(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
    return (
      m && { core: m.slice(1, 4).map(Number), pre: m[4]?.split(".") ?? null }
    );
  };
  const [x, y] = [parse(a), parse(b)];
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

// Map of tag -> commit sha for tags matching `pattern`, from `git ls-remote` (remote url) or the local clone.
export function listTags({ repo, url }, pattern) {
  const out = url
    ? gitOrFail(3, `cannot read tags from ${url}`, ["ls-remote", "--tags", url])
    : gitOrFail(1, `${repo} is not a git checkout`, [
        "-C",
        repo,
        "show-ref",
        "--tags",
        "-d",
      ]);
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
      4,
      "no release tag matches the platform's tag pattern",
    );
  return [...tags.keys()].sort(compareTags).at(-1);
}

// Commit sha of a tag or branch, without reading any files.
export function resolveSha({ repo, url }, ref, tags) {
  if (tags?.has(ref)) return tags.get(ref);
  if (url) {
    const out = gitOrFail(3, `cannot read ${ref} from ${url}`, [
      "ls-remote",
      url,
      ref,
      `refs/heads/${ref}`,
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
    `${ref}^{commit}`,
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
    ref,
    url,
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
export function materialize(repo, sha, paths, dir) {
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
