// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { format, resolveConfig } from "prettier";
import {
  UsageError,
  release,
  scratch,
  sortedUnique,
  writeAtomic,
} from "./common.mjs";
import {
  checkRef,
  cloneBare,
  cloneWarnings,
  commitDate,
  latestTag,
  listTags,
  materialize,
  resolveSha,
} from "./git.mjs";
import { ANDROID, extractAndroid } from "./android.mjs";
import { IOS, extractIos } from "./ios.mjs";
import { RSP, TOKENS_PACKAGE, extractRsp, tokensPin } from "./rsp.mjs";
import { SWC, extractSwc } from "./swc.mjs";

export const PLATFORMS = {
  [SWC.id]: SWC,
  [RSP.id]: RSP,
  [IOS.id]: IOS,
  [ANDROID.id]: ANDROID,
};
export const SCHEMA_VERSION = 1;

// Without --only: a remote run covers the platforms that can be read remotely; local-only platforms (private repositories) are left out.
export const defaultIds = (remote) =>
  Object.keys(PLATFORMS).filter((id) => !(remote && PLATFORMS[id].local));

export function outPath(platformsDir, p, kind) {
  return join(
    platformsDir,
    p.id,
    kind === "next" ? "usage.next.json" : "usage.json",
  );
}

const readPrev = (path) => {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new UsageError(4, `${path} is not valid JSON`);
  }
};

// ref + kind + sha, resolved without reading any file contents (the --check path).
export function resolveSource(p, { repo, url, ref, kind }) {
  const tags = listTags({ repo, url }, p.tagPattern);
  const theRef = ref === undefined ? latestTag(tags) : checkRef(ref);
  const theKind = kind ?? (tags.has(theRef) ? "release" : "next");
  if (!["release", "next"].includes(theKind))
    throw new UsageError(1, `--kind must be release or next, not ${theKind}`);
  if (theKind === "next" && tags.has(theRef))
    throw new UsageError(
      1,
      `${theRef} is a release tag: --kind next is for branch snapshots`,
    );
  if (theKind === "release" && !tags.has(theRef))
    throw new UsageError(1, `${theRef} is not a release tag of ${p.repo}`);
  return {
    ref: theRef,
    kind: theKind,
    sha: resolveSha({ repo, url }, theRef, tags),
  };
}

// Scripts of the fetched package must never run.
export const packArgs = (version) => [
  "pack",
  `${TOKENS_PACKAGE}@${version}`,
  "--silent",
  "--ignore-scripts",
];

// The pinned variables.json: a local file, else `npm pack` of the exact version into a scratch dir.
export function loadTokens(version, file) {
  const read = (path) => {
    try {
      return JSON.parse(readFileSync(path, "utf8"));
    } catch {
      throw new UsageError(4, `${path} is not a readable variables.json`);
    }
  };
  if (file) return read(file);
  const dir = scratch("usage-tokens-");
  try {
    try {
      execFileSync("npm", packArgs(version), {
        cwd: dir,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      throw new UsageError(
        3,
        `cannot fetch ${TOKENS_PACKAGE}@${version} (offline?); pass --tokens-json <variables.json>`,
      );
    }
    execFileSync(
      "tar",
      [
        "-xzf",
        readdirSync(dir).find((f) => f.endsWith(".tgz")),
        "package/dist/json/variables.json",
        "package/package.json",
      ],
      { cwd: dir },
    );
    const pkg = read(join(dir, "package/package.json"));
    if (pkg.version !== version)
      throw new UsageError(
        4,
        `packed ${TOKENS_PACKAGE} is ${pkg.version}, expected ${version}`,
      );
    return read(join(dir, "package/dist/json/variables.json"));
  } finally {
    release(dir);
  }
}

// Build the usage document for one platform. Reads only the pinned paths of the ref, via git archive.
export function build(p, src, { repo, url, tokensJson, prev, forceJump }) {
  const work = scratch("usage-src-");
  try {
    let from = repo;
    if (url) from = cloneBare(url, src.ref, join(work, "clone"));
    const root = join(work, "tree");
    mkdirSync(root);
    materialize(from, src.sha, p.paths, root);
    const opts = { prev, forceJump };
    const r =
      p.id === SWC.id
        ? extractSwc(root, opts)
        : p.id === IOS.id
          ? extractIos(root, opts)
          : p.id === ANDROID.id
            ? extractAndroid(root, opts)
            : extractRsp(root, loadTokens(tokensPin(root), tokensJson), opts);
    return {
      schemaVersion: SCHEMA_VERSION,
      source: {
        repo: p.repo,
        ref: src.ref,
        sha: src.sha,
        kind: src.kind,
        date: commitDate(from, src.sha),
      },
      extractor: p.extractor,
      structureHash: r.structureHash,
      names: r.names,
      ...r.extra,
    };
  } finally {
    release(work);
  }
}

export async function render(doc, path) {
  const cfg = (await resolveConfig(path)) ?? {};
  return format(JSON.stringify(doc), { ...cfg, filepath: path });
}

const diffSets = (a, b) => ({
  added: b.filter((n) => !a.has(n)),
  removed: [...a].filter((n) => !new Set(b).has(n)).sort(),
});

// Legacy names `design-data platform names <id>` applies: its token keys, plus the legacyKey of each applied
// relationship uuid (looked up in the foundation dump). Records the platform adds itself are not in either list.
export function appliedNames(cli, id, root) {
  const call = (args) => {
    try {
      return JSON.parse(
        execFileSync(cli, args, {
          cwd: root,
          encoding: "utf8",
          maxBuffer: 256 * 1024 * 1024,
          stdio: ["ignore", "pipe", "pipe"],
        }),
      );
    } catch (e) {
      throw new UsageError(
        1,
        `${cli} ${args.join(" ")} failed: ${
          String(e.stderr || e.message)
            .trim()
            .split("\n")[0]
        }`,
      );
    }
  };
  const applied = call(["platform", "names", id]);
  const wanted = new Set(applied.relationships);
  const keys = call(["dump-legacy-keys", "packages/design-data/tokens"]);
  const rel = keys.filter(
    (k) => k.source === "relationship" && wanted.has(k.uuid),
  );
  const live = new Set([
    ...applied.tokens,
    ...rel.filter((k) => !k.deprecated).map((k) => k.legacyKey),
  ]);
  return {
    names: sortedUnique([...live, ...rel.map((k) => k.legacyKey)]),
    deprecatedOnly: sortedUnique(
      rel.map((k) => k.legacyKey).filter((n) => !live.has(n)),
    ),
  };
}

// A platform with no manifest (Android) is compared with the foundation itself: names that no foundation record or relationship carries.
export function foundationNames(cli, root) {
  let keys;
  try {
    keys = JSON.parse(
      execFileSync(cli, ["dump-legacy-keys", "packages/design-data/tokens"], {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
  } catch (e) {
    throw new UsageError(
      1,
      `${cli} dump-legacy-keys failed: ${
        String(e.stderr || e.message)
          .trim()
          .split("\n")[0]
      }`,
    );
  }
  const live = new Set(
    keys.filter((k) => !k.deprecated).map((k) => k.legacyKey),
  );
  const all = new Set(keys.map((k) => k.legacyKey));
  return { live, all };
}

export function foundationLines(doc, f) {
  const notLive = doc.names.filter((n) => !f.live.has(n));
  const unknown = notLive.filter((n) => !f.all.has(n));
  const lines = [
    `vs foundation (${f.live.size} live legacy names): ${doc.names.length - notLive.length} live, ${notLive.length - unknown.length} only in deprecated records, ${unknown.length} not foundation tokens`,
  ];
  for (const n of notLive)
    lines.push(
      `  ${f.all.has(n) ? "~ deprecated" : "? not in foundation"} ${n}`,
    );
  return lines;
}

// legacyKey of every record in platforms/<id>/extensions/tokens/*.json: names the platform adds itself.
export function extensionNames(platformsDir, id) {
  const dir = join(platformsDir, id, "extensions/tokens");
  if (!existsSync(dir)) return [];
  const names = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    for (const rec of JSON.parse(readFileSync(join(dir, f), "utf8"))) {
      const n = rec?.name?.legacyKey ?? rec?.name?.property;
      if (n) names.push(n);
    }
  }
  return sortedUnique(names);
}

// name -> sorted file names of platforms/<id>/extensions/tokens that define it (unique names, not records).
export function extensionSources(platformsDir, id) {
  const dir = join(platformsDir, id, "extensions/tokens");
  const out = new Map();
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()) {
    for (const rec of JSON.parse(readFileSync(join(dir, f), "utf8"))) {
      const n = rec?.name?.legacyKey ?? rec?.name?.property;
      if (n) out.set(n, [...new Set([...(out.get(n) ?? []), f])].sort());
    }
  }
  return out;
}

// Report-only comparison; changes nothing. Returns lines and whether the committed file would change.
export function diffReport(
  doc,
  prev,
  applied,
  extension,
  unshipped = false,
  sources = new Map(),
) {
  const lines = [];
  const cur = doc.names;
  let changed = false;
  if (prev) {
    const d = diffSets(new Set(prev.names), cur);
    changed =
      d.added.length + d.removed.length > 0 ||
      prev.structureHash !== doc.structureHash;
    lines.push(
      `vs committed usage.json (${prev.source.ref}): +${d.added.length} -${d.removed.length}`,
    );
    for (const n of d.added) lines.push(`  + ${n}`);
    for (const n of d.removed) lines.push(`  - ${n}`);
    if (prev.structureHash !== doc.structureHash)
      lines.push("  structure fingerprint CHANGED: run the AI structure check");
  } else {
    // A missing committed file means every name is new: the same exit code as --check.
    changed = true;
    lines.push(
      `no committed usage.json: all ${cur.length} names would be added`,
    );
  }
  if (applied) {
    const ext = new Set(extension);
    const dep = new Set(applied.deprecatedOnly);
    const d = diffSets(new Set(applied.names), cur);
    const unusedDep = d.removed.filter((n) => dep.has(n));
    d.removed = d.removed.filter((n) => !dep.has(n));
    const own = d.added.filter((n) => ext.has(n));
    const gap = d.added.filter((n) => !ext.has(n));
    lines.push(
      `vs applied manifest names (${applied.names.length}, foundation only): ${gap.length} used but not applied, ${own.length} platform-owned extension names (expected, not in 'platform names'), ${d.removed.length} applied but not used, ${unusedDep.length} more applied but not used that only a deprecated relationship record carries`,
    );
    for (const n of gap) lines.push(`  + ${n}`);
    for (const n of d.removed) lines.push(`  - ${n}`);
    // Records the platform keeps for its recipes (stopgaps, legacy lists) that the package does not generate.
    const shipped = new Set(cur);
    const stop = extension.filter((n) => !shipped.has(n));
    if (unshipped) {
      lines.push(
        `platform-owned extension names the package does not ship: ${stop.length} of ${extension.length}`,
      );
      const by = new Map();
      for (const n of stop) {
        const k = (sources.get(n) ?? ["?"]).join(" + ");
        by.set(k, (by.get(k) ?? 0) + 1);
      }
      for (const [k, c] of [...by].sort())
        lines.push(`  by source file: ${k}: ${c}`);
      for (const n of stop) lines.push(`  ! ${n}`);
    }
  }
  return { lines, changed };
}

// Returns the exit code: 0 unchanged, 2 changed (--check/--diff). Throws UsageError otherwise.
export async function run({
  ids,
  platformsDir,
  check,
  diff,
  force,
  forceJump,
  repoFor,
  urlFor,
  ref,
  kind,
  cli,
  tokensJson,
  outFile,
  skipMissing = false,
  now,
  log = console.log,
}) {
  let changed = false;
  let ran = 0;
  for (const id of ids) {
    const p = PLATFORMS[id];
    if (!p) throw new UsageError(1, `unknown platform: ${id}`);
    const where = { repo: repoFor(p), url: urlFor(p) };
    if (skipMissing && p.local && !existsSync(join(where.repo, ".git"))) {
      log(`${id}: skipped: no local clone at ${where.repo}`);
      continue;
    }
    ran++;
    const src = resolveSource(p, { ...where, ref, kind });
    if (p.local && !where.url)
      for (const w of cloneWarnings(
        where.repo,
        src.sha,
        commitDate(where.repo, src.sha),
        now,
      ))
        log(`${id}: warning: ${w}`);
    const path = outFile ?? outPath(platformsDir, p, src.kind);
    const prev = readPrev(path);
    const stamp = `${src.ref} ${src.sha.slice(0, 9)} ${src.kind}`;
    const same =
      prev &&
      ["repo", "ref", "sha", "kind"].every(
        (k) => prev.source?.[k] === (k === "repo" ? p.repo : src[k]),
      );
    if (check) {
      log(`${id}: ${same ? "unchanged" : "CHANGED"} (${stamp})`);
      changed ||= !same;
      continue;
    }
    if (!diff && !force && same) {
      log(`${id}: unchanged (${stamp})`);
      continue;
    }
    const doc = build(p, src, { ...where, tokensJson, prev, forceJump });
    if (diff) {
      const root = dirname(platformsDir);
      const applied =
        cli && p.hasManifest !== false ? appliedNames(cli, id, root) : null;
      const r = diffReport(
        doc,
        prev,
        applied,
        extensionNames(platformsDir, id),
        p.local,
        extensionSources(platformsDir, id),
      );
      if (cli && p.hasManifest === false)
        r.lines.push(...foundationLines(doc, foundationNames(cli, root)));
      log(`${id}: ${doc.names.length} names at ${stamp}`);
      for (const l of r.lines) log(l);
      changed ||= r.changed;
      continue;
    }
    changed = true;
    mkdirSync(dirname(path), { recursive: true });
    writeAtomic(path, await render(doc, path));
    log(
      `${id}: written ${doc.names.length} names (${stamp})${prev && prev.structureHash !== doc.structureHash ? "; structure fingerprint changed: run the AI structure check" : ""}`,
    );
  }
  if (ran === 0)
    throw new UsageError(1, "no platform could run: no local clone found");
  return (check || diff) && changed ? 2 : 0;
}
