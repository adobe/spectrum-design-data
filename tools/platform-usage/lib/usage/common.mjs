// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { createHash } from "node:crypto";
import {
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

// Exit codes: 1 usage/config, 3 network, 4 unrecognized or malformed structure.
export class UsageError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const existsDir = (root, rel) => {
  try {
    return statSync(join(root, rel)).isDirectory();
  } catch {
    return false;
  }
};

export const sha256 = (v) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

export const sortedUnique = (it) => [...new Set(it)].sort();

export function read(root, rel) {
  try {
    return readFileSync(join(root, rel), "utf8");
  } catch {
    throw new UsageError(4, `unrecognized layout: ${rel} is missing`);
  }
}

// Files under `dir` (relative to root) whose name ends with `ext`, skipping node_modules and dot-directories.
export function walk(root, dir, ext) {
  const out = [];
  const go = (rel) => {
    let entries;
    try {
      entries = readdirSync(join(root, rel), { withFileTypes: true });
    } catch {
      throw new UsageError(4, `unrecognized layout: ${rel} is missing`);
    }
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = `${rel}/${e.name}`;
      if (e.isDirectory()) go(p);
      else if (e.name.endsWith(ext)) out.push(p);
    }
  };
  go(dir);
  return out;
}

// A count that moves by more than `max` (a fraction) from the previous run is a layout change until a human says otherwise.
export function checkJump(label, prev, next, max, force) {
  if (force || !prev || prev === 0) return;
  const jump = Math.abs(next - prev) / prev;
  if (jump > max)
    throw new UsageError(
      4,
      `${label}: ${prev} -> ${next} names (${Math.round(jump * 100)}% change, limit ${Math.round(max * 100)}%); rerun with --force-jump once the new layout is confirmed`,
    );
}

// Write beside the target and rename, so an interrupted run never leaves a truncated committed file.
export function writeAtomic(path, text) {
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}
