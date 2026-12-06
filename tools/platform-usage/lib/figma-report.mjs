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

import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FILES } from "./figma.mjs";
import { WEB_RULE } from "./figma-basis.mjs";
import { pct } from "./metrics.mjs";

export const MAX_FIGMA_BYTES = 20 * 1024 * 1024;
export const FIGMA_TIMEOUT_MS = 120_000;
export const FIGMA_MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

// Maps, not plain objects: an id or class such as "constructor" or "toString"
// must never match a prototype member.

/** `figma diff` flags per Figma file, beyond the snapshot, name rule and format. */
export const DIFF_FLAGS = new Map([
  ["web", []],
  [
    "ios",
    [
      "--manifest",
      "platforms/ios/manifest.json",
      "--mode-map",
      "ios",
      "--contrast",
      "regular",
    ],
  ],
  ["android", ["--mode-map", "android", "--contrast", "regular"]],
]);

const NAME_RULE_FLAGS = new Map([
  [WEB_RULE, []],
  ["codesyntax-web", ["--name-rule", "codesyntax-web"]],
]);

// The CLI's seven classes; the two uncovered ones share the `skipped` count.
const CLASS_KEY = new Map([
  ["match", "matched"],
  ["value-mismatch", "valueMismatch"],
  ["multi-mode-mismatch", "multiModeMismatch"],
  ["figma-only", "figmaOnly"],
  ["design-data-only", "designDataOnly"],
  ["skipped-uncovered", "skipped"],
  ["partially-uncovered", "skipped"],
]);
const COUNT_KEY = new Map([
  ["matched", "matched"],
  ["value_mismatch", "valueMismatch"],
  ["multi_mode_mismatch", "multiModeMismatch"],
  ["figma_only", "figmaOnly"],
  ["design_data_only", "designDataOnly"],
  ["skipped_uncovered", "skipped"],
]);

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
  if (!NAME_RULE_FLAGS.has(json.rule)) {
    bad(`rule ${JSON.stringify(json.rule)} is not a known name rule`);
  }
  return json;
}

/** The CLI arguments for one Figma file; `rule` is the file's name rule. */
export function diffArgs(id, rule) {
  if (!DIFF_FLAGS.has(id)) throw new Error(`no figma diff flags for ${id}`);
  if (!NAME_RULE_FLAGS.has(rule)) throw new Error(`unknown name rule ${rule}`);
  return [
    "figma",
    "diff",
    "--snapshot",
    snapRel(id),
    ...NAME_RULE_FLAGS.get(rule),
    ...DIFF_FLAGS.get(id),
    "--format",
    "json",
  ];
}

const clip = (v) => String(v).slice(0, 60);
const zero = () => ({
  matched: 0,
  valueMismatch: 0,
  multiModeMismatch: 0,
  figmaOnly: 0,
  designDataOnly: 0,
  skipped: 0,
});

/**
 * One `figma diff --format json` output: every entry needs a string name and a
 * known class, every `counts` figure must be an integer equal to the tally of
 * the entries. Returns the entries and the tallied counts.
 */
export function parseDiff(id, text) {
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
  const counts = zero();
  for (const e of json.entries) {
    if (!isObj(e) || typeof e.name !== "string") {
      bad("has an entry without a string name");
    }
    if (typeof e.class !== "string" || !CLASS_KEY.has(e.class)) {
      bad(`has an entry of unknown class ${JSON.stringify(clip(e.class))}`);
    }
    counts[CLASS_KEY.get(e.class)]++;
  }
  for (const [k, key] of COUNT_KEY) {
    const v = json.counts[k];
    if (!Number.isInteger(v) || v < 0) bad(`counts.${k} is not an integer`);
    if (v !== counts[key]) {
      bad(`counts.${k} is ${v} but its entries have ${counts[key]}`);
    }
  }
  return { entries: json.entries, counts };
}

const keyOf = (e) => `${e.name}\u0000${e.legacy_key ?? ""}`;

/**
 * Counts of a first run; with a second run, entries that differ between the
 * two runs are left out and counted as unstable names.
 */
export function stableCounts(first, second = null) {
  if (!second) return { counts: { ...first.counts }, unstableNames: null };
  const sig = (e) => `${keyOf(e)}\u0001${e.class}`;
  const a = new Set(first.entries.map(sig));
  const b = new Set(second.entries.map(sig));
  const unstable = new Set([
    ...first.entries.filter((e) => !b.has(sig(e))).map(keyOf),
    ...second.entries.filter((e) => !a.has(sig(e))).map(keyOf),
  ]);
  const kept = { ...first.counts };
  for (const e of first.entries) {
    if (unstable.has(keyOf(e))) kept[CLASS_KEY.get(e.class)]--;
  }
  return { counts: kept, unstableNames: unstable.size };
}

/**
 * Counts plus the share matched of the compared (matched + both mismatch
 * kinds; skipped entries are not compared). Design data only is null for a file
 * named by a rule other than the web one: the CLI skips that pass for it.
 */
export function summarize(file, counts, unstableNames = null) {
  const compared =
    counts.matched + counts.valueMismatch + counts.multiModeMismatch;
  return {
    fileName: file.fileName,
    fileKey: file.fileKey,
    version: file.version,
    lastModified: file.lastModified,
    counts: {
      ...counts,
      designDataOnly: file.rule === WEB_RULE ? counts.designDataOnly : null,
    },
    compared,
    matchedShare: pct(counts.matched, compared),
    unstableNames,
  };
}

const TOO_OLD =
  /unrecognized subcommand|unexpected argument|unrecognized option|unknown (option|argument|flag)/i;

/**
 * Runs the design-data CLI from `root` with a timeout and an output cap.
 * Failures say what happened (timed out, too much output, cannot run, stderr).
 */
export function makeExec(
  cli,
  root,
  { timeoutMs = FIGMA_TIMEOUT_MS, maxBytes = FIGMA_MAX_OUTPUT_BYTES } = {},
) {
  return (args) => {
    try {
      return execFileSync(cli, args, {
        cwd: root,
        timeout: timeoutMs,
        killSignal: "SIGKILL",
        maxBuffer: maxBytes,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (e) {
      if (e.code === "ETIMEDOUT") {
        throw new Error(
          `design-data figma diff timed out after ${timeoutMs} ms`,
        );
      }
      if (
        e.code === "ENOBUFS" ||
        e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
      ) {
        throw new Error(
          `design-data figma diff wrote more than ${maxBytes} bytes`,
        );
      }
      if (e.code === "ENOENT") throw new Error(`cannot run ${cli} (ENOENT)`);
      throw new Error(
        `design-data figma diff failed: ${e.stderr?.toString().trim() || e.message}`,
      );
    }
  };
}

/**
 * The Figma section for every platform that has a committed snapshot, keyed by
 * Figma file id; null when none has. `exec(args)` runs the design-data CLI from
 * the repo root and returns its stdout. A snapshot with no `<id>.figma.json`, a
 * malformed file or a failing CLI stops the run naming the file; a CLI that
 * does not know `figma diff --snapshot` is reported as too old.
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
        if (TOO_OLD.test(e.message)) {
          throw new Error(
            `the design-data CLI is too old: it has no \`figma diff --snapshot\` (build or pass a newer --cli): ${e.message.split("\n")[0]}`,
          );
        }
        throw new Error(`${snapRel(id)}: ${e.message}`);
      }
      return parseDiff(id, String(text));
    };
    const first = run();
    const { counts, unstableNames } = stableCounts(first, check ? run() : null);
    if (file.rule !== WEB_RULE && first.counts.designDataOnly > 0) {
      throw new Error(
        `${snapRel(id)}: figma diff reported design-data-only entries for a file that is not named by the web rule`,
      );
    }
    out[id] = summarize(file, counts, unstableNames);
  }
  return Object.keys(out).length ? out : null;
}
