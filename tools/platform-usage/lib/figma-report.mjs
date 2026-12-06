// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// The Figma alignment section: the committed platforms/figma/<id>.snapshot.json
// run through `design-data figma diff`. Offline: no token, no network.

import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FILES } from "./figma.mjs";
import { pct } from "./metrics.mjs";

export const MAX_FIGMA_BYTES = 20 * 1024 * 1024;

/** `figma diff` flags per Figma file, beyond the snapshot, name rule and format. */
export const DIFF_FLAGS = {
  web: [],
  ios: [
    "--manifest",
    "platforms/ios/manifest.json",
    "--mode-map",
    "ios",
    "--contrast",
    "regular",
  ],
  android: ["--mode-map", "android", "--contrast", "regular"],
};

const NAME_RULE_FLAGS = {
  "strip-first-segment": [],
  "codesyntax-web": ["--name-rule", "codesyntax-web"],
};

const CLASSES = {
  match: "matched",
  "value-mismatch": "valueMismatch",
  "multi-mode-mismatch": "multiModeMismatch",
  "figma-only": "figmaOnly",
  "design-data-only": "designDataOnly",
};
const COUNT_KEYS = {
  matched: "matched",
  value_mismatch: "valueMismatch",
  multi_mode_mismatch: "multiModeMismatch",
  figma_only: "figmaOnly",
  design_data_only: "designDataOnly",
};

const isStr = (v) => typeof v === "string" && v.length > 0;
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const snapRel = (id) => `platforms/figma/${id}.snapshot.json`;
const jsonRel = (id) => `platforms/figma/${id}.figma.json`;

/** Read a committed JSON file; undefined when it does not exist, else loud failures naming it. */
function readCommitted(root, rel) {
  const p = join(root, rel);
  let st;
  try {
    st = lstatSync(p);
  } catch (e) {
    if (e.code === "ENOENT") return undefined;
    throw new Error(`${rel}: cannot be read (${e.code ?? e.name})`);
  }
  if (st.isSymbolicLink()) throw new Error(`${rel}: is a symlink`);
  if (!st.isFile()) throw new Error(`${rel}: is not a regular file`);
  if (st.size > MAX_FIGMA_BYTES) {
    throw new Error(`${rel}: is larger than ${MAX_FIGMA_BYTES} bytes`);
  }
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    throw new Error(`${rel}: not valid JSON (${e.name})`);
  }
}

/** Shape check of a snapshot: what `figma diff --snapshot` reads. */
function checkSnapshot(id, json) {
  const bad = (why) => {
    throw new Error(`${snapRel(id)}: ${why}`);
  };
  if (!isObj(json)) bad("not a JSON object");
  if (!isObj(json.variables)) bad("variables is not an object");
  if (!isObj(json.variableCollections)) {
    bad("variableCollections is not an object");
  }
}

function checkFile(id, json) {
  const bad = (why) => {
    throw new Error(`${jsonRel(id)}: ${why}`);
  };
  if (!isObj(json)) bad("not a JSON object");
  for (const k of ["fileName", "fileKey", "version", "lastModified"]) {
    if (!isStr(json[k])) bad(`${k} is missing or not a non-empty string`);
  }
  if (!(json.rule in NAME_RULE_FLAGS)) {
    bad(`rule ${JSON.stringify(json.rule)} is not a known name rule`);
  }
  return json;
}

/** The CLI arguments for one Figma file; `rule` is the file's name rule. */
export function diffArgs(id, rule) {
  if (!(id in DIFF_FLAGS)) throw new Error(`no figma diff flags for ${id}`);
  return [
    "figma",
    "diff",
    "--snapshot",
    snapRel(id),
    ...NAME_RULE_FLAGS[rule],
    ...DIFF_FLAGS[id],
    "--format",
    "json",
  ];
}

function parseDiff(id, text) {
  const bad = (why) => {
    throw new Error(`${snapRel(id)}: figma diff output ${why}`);
  };
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    bad("is not valid JSON");
  }
  if (!isObj(json) || !Array.isArray(json.entries) || !isObj(json.counts)) {
    bad("has no entries and counts");
  }
  for (const e of json.entries) {
    if (!isObj(e) || !(e.class in CLASSES)) {
      bad(`has an entry of unknown class ${JSON.stringify(e?.class)}`);
    }
  }
  return json;
}

const keyOf = (e) => `${e.name}\u0000${e.legacy_key ?? ""}`;

/**
 * Counts of one diff output. With a second run, entries that differ between
 * the two runs are left out and counted as unstable names.
 */
export function tally(id, first, second = null) {
  const out = {
    matched: 0,
    valueMismatch: 0,
    multiModeMismatch: 0,
    figmaOnly: 0,
    designDataOnly: 0,
  };
  for (const e of first.entries) out[CLASSES[e.class]]++;
  for (const [k, v] of Object.entries(first.counts)) {
    if (k in COUNT_KEYS && out[COUNT_KEYS[k]] !== v) {
      throw new Error(
        `${snapRel(id)}: figma diff counts.${k} is ${v} but its entries have ${out[COUNT_KEYS[k]]}`,
      );
    }
  }
  if (!second) return { counts: out, unstableNames: null };
  const sig = (e) => `${keyOf(e)}\u0001${e.class}`;
  const a = new Set(first.entries.map(sig));
  const b = new Set(second.entries.map(sig));
  const unstable = new Set([
    ...first.entries.filter((e) => !b.has(sig(e))).map(keyOf),
    ...second.entries.filter((e) => !a.has(sig(e))).map(keyOf),
  ]);
  const kept = { ...out };
  for (const e of first.entries) {
    if (unstable.has(keyOf(e))) kept[CLASSES[e.class]]--;
  }
  return { counts: kept, unstableNames: unstable.size };
}

/** Counts plus the share matched of the compared (matched + both mismatch kinds). */
export function summarize(file, counts, unstableNames = null) {
  const compared =
    counts.matched + counts.valueMismatch + counts.multiModeMismatch;
  return {
    fileName: file.fileName,
    fileKey: file.fileKey,
    version: file.version,
    lastModified: file.lastModified,
    counts,
    compared,
    matchedShare: pct(counts.matched, compared),
    unstableNames,
  };
}

/**
 * The Figma section for every platform that has a committed snapshot, keyed by
 * Figma file id; null when none has. `exec(args)` runs the design-data CLI from
 * the repo root and returns its stdout. A snapshot with no `<id>.figma.json`, a
 * malformed file or a failing CLI stops the run naming the file.
 */
export function loadFigma({ root, exec, check = true }) {
  const out = {};
  for (const id of Object.keys(FILES).sort()) {
    const snapshot = readCommitted(root, snapRel(id));
    if (snapshot === undefined) continue;
    checkSnapshot(id, snapshot);
    const raw = readCommitted(root, jsonRel(id));
    if (raw === undefined) {
      throw new Error(`${jsonRel(id)}: missing (needed with ${snapRel(id)})`);
    }
    const file = checkFile(id, raw);
    const args = diffArgs(id, file.rule);
    const run = () => {
      let text;
      try {
        text = exec(args);
      } catch (e) {
        throw new Error(`${snapRel(id)}: ${e.message}`);
      }
      return parseDiff(id, String(text));
    };
    const first = run();
    const { counts, unstableNames } = tally(id, first, check ? run() : null);
    out[id] = summarize(file, counts, unstableNames);
  }
  return Object.keys(out).length ? out : null;
}
