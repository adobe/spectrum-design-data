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
  validateMeta(m);
  return { file: f, meta: m };
}

const str = (v) => typeof v === "string";
const optional = (o, k, ok) => o[k] === undefined || ok(o[k]);
const bad = (what, id, field) =>
  new FigmaError(
    4,
    `malformed variables response: ${what} ${JSON.stringify(String(id)).slice(0, 80)}: ${field}`,
  );

// Everything the snapshot (the VariablesMeta the Rust loader deserializes) and extract() rely on.
// A dangling alias target is allowed: remote-library variables are not in the response.
function checkValue(v, what, id, depth = 0) {
  if (typeof v === "number" && !Number.isFinite(v))
    throw bad(what, id, "non-finite number in valuesByMode");
  if (depth > 8) throw bad(what, id, "valuesByMode nested too deep");
  if (v && typeof v === "object")
    for (const x of Object.values(v)) checkValue(x, what, id, depth + 1);
}

export function validateMeta(m) {
  for (const [k, c] of Object.entries(m.variableCollections)) {
    if (!isObj(c)) throw bad("collection", k, "not an object");
    if (c.id !== k) throw bad("collection", k, "id differs from its map key");
    if (!str(c.name)) throw bad("collection", k, "name is not a string");
    if (
      !Array.isArray(c.modes) ||
      !c.modes.every((x) => isObj(x) && str(x.modeId) && str(x.name))
    )
      throw bad("collection", k, "modes is not a list of {modeId, name}");
    if (
      !optional(c, "key", str) ||
      !optional(c, "defaultModeId", str) ||
      !optional(c, "remote", (x) => typeof x === "boolean")
    )
      throw bad(
        "collection",
        k,
        "key, defaultModeId or remote has a wrong type",
      );
  }
  for (const [k, v] of Object.entries(m.variables)) {
    if (!isObj(v)) throw bad("variable", k, "not an object");
    if (v.id !== k) throw bad("variable", k, "id differs from its map key");
    for (const f of ["name", "resolvedType", "variableCollectionId"])
      if (!str(v[f])) throw bad("variable", k, `${f} is not a string`);
    if (!isObj(v.valuesByMode))
      throw bad("variable", k, "valuesByMode is not an object");
    if (
      !optional(v, "key", str) ||
      !optional(v, "remote", (x) => typeof x === "boolean") ||
      !optional(v, "hiddenFromPublishing", (x) => typeof x === "boolean") ||
      !optional(v, "codeSyntax", isObj)
    )
      throw bad(
        "variable",
        k,
        "key, remote, hiddenFromPublishing or codeSyntax has a wrong type",
      );
    if (
      !v.remote &&
      !Object.hasOwn(m.variableCollections, v.variableCollectionId)
    )
      throw bad("variable", k, "variableCollectionId names no collection");
    checkValue(v.valuesByMode, "variable", k);
  }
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
    // Build both files before writing either, so a failure leaves nothing half written.
    let out;
    let jsonText;
    if (jsonStale) {
      try {
        out = extract(meta, {
          platform: id,
          rule,
          source: {
            fileKey: key,
            fileName: file.name,
            version: file.version,
            lastModified: file.last_touched_at,
          },
        });
      } catch (e) {
        if (e instanceof FigmaError) throw e;
        throw new FigmaError(4, `${id}: unexpected variables response`);
      }
      // Format as the repo's prettier does, so a forced rerun of an unchanged file is byte-identical to the committed one.
      jsonText = await format(JSON.stringify(out), { ...cfg, filepath: path });
    }
    mkdirSync(outDir, { recursive: true });
    if (snapStale) writeAtomic(snapPath, snapText);
    if (!jsonStale) {
      log(`${id}: snapshot written (${stamp})`);
      continue;
    }
    writeAtomic(path, jsonText);
    const c = out.counts;
    log(
      `${id}: written ${c.names} names, ${c.unresolvedRemoteAliases} unresolved remote aliases (${stamp})`,
    );
  }
  return check && changed ? 2 : 0;
}
