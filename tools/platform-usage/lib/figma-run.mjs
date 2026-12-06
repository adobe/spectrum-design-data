// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { format, resolveConfig } from "prettier";
import { FILES, extract, inputHash, reduce } from "./figma.mjs";
import { FigmaError } from "./figma-http.mjs";

// Write beside the target and rename, so an interrupted run never leaves a truncated committed file.
export function writeAtomic(
  path,
  text,
  { write = writeFileSync, rename = renameSync } = {},
) {
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    write(tmp, text);
    rename(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function checkResponses(metaRes, varsRes) {
  const f = metaRes?.file;
  const m = varsRes?.meta;
  if (
    !isObj(f) ||
    typeof f.name !== "string" ||
    f.version == null ||
    typeof f.last_touched_at !== "string"
  )
    throw new FigmaError(4, "unexpected file metadata response");
  if (!isObj(m) || !isObj(m.variables) || !isObj(m.variableCollections))
    throw new FigmaError(4, "unexpected variables response");
  return { file: f, meta: m };
}

// Returns the exit code: 0 unchanged, 2 changed (--check). Throws FigmaError otherwise.
export async function run({
  request,
  ids,
  check,
  force,
  outDir,
  log = console.log,
}) {
  let changed = false;
  for (const id of ids) {
    const { key, rule } = FILES[id] ?? {};
    if (!key) throw new FigmaError(1, `unknown platform: ${id}`);
    const { file, meta } = checkResponses(
      await request(`/v1/files/${key}/meta`),
      await request(`/v1/files/${key}/variables/local`),
    );
    const path = join(outDir, `${id}.figma.json`);
    const prev = existsSync(path)
      ? JSON.parse(readFileSync(path, "utf8"))
      : null;
    const stamp = `version ${file.version} lastModified ${file.last_touched_at}`;
    // The reduced snapshot is compared by content, so a missing or stale one is rewritten
    // without bumping the version that stamps the committed figma.json.
    const snapPath = join(outDir, `${id}.snapshot.json`);
    const cfg = (await resolveConfig(path)) ?? {};
    const snapText = await format(JSON.stringify(reduce(meta)), {
      ...cfg,
      filepath: snapPath,
    });
    const snapStale =
      !existsSync(snapPath) || readFileSync(snapPath, "utf8") !== snapText;
    const jsonStale = force || prev?.contentHash !== inputHash(meta, rule);
    if (!jsonStale && !snapStale) {
      log(`${id}: unchanged (${stamp})`);
      continue;
    }
    changed = true;
    if (check) {
      log(`${id}: CHANGED (${stamp})`);
      continue;
    }
    mkdirSync(outDir, { recursive: true });
    if (snapStale) writeAtomic(snapPath, snapText);
    if (!jsonStale) {
      log(`${id}: snapshot written (${stamp})`);
      continue;
    }
    const out = extract(meta, {
      platform: id,
      rule,
      source: {
        fileKey: key,
        fileName: file.name,
        version: file.version,
        lastModified: file.last_touched_at,
      },
    });
    // Format as the repo's prettier does, so a forced rerun of an unchanged file is byte-identical to the committed one.
    writeAtomic(
      path,
      await format(JSON.stringify(out), { ...cfg, filepath: path }),
    );
    const c = out.counts;
    log(
      `${id}: written ${c.names} names, ${c.unresolvedRemoteAliases} unresolved remote aliases (${stamp})`,
    );
  }
  return check && changed ? 2 : 0;
}
