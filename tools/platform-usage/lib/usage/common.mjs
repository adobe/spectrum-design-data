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
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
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

// Remove comments without touching string contents. `line` also strips `//` comments (not CSS).
// shortcut: a `${...}` inside a template literal is treated as string text, and a quote inside a regex literal
// ends at the line break; upgrade to the TypeScript scanner if the style files start using either around helper calls.
export function stripComments(text, { line }) {
  let out = "";
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    const next = text[i + 1];
    if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      out += " ";
      i = end < 0 ? text.length : end + 2;
    } else if (line && c === "/" && next === "/") {
      const end = text.indexOf("\n", i);
      i = end < 0 ? text.length : end;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) {
        if (text[j] === "\\") j++;
        else if (c !== "`" && text[j] === "\n") break;
        j++;
      }
      out += text.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

// Scratch directories are removed on SIGINT and SIGTERM too, with the conventional exit code.
const scratchDirs = new Set();
let handlersInstalled = false;
export function scratch(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  scratchDirs.add(dir);
  if (!handlersInstalled) {
    handlersInstalled = true;
    for (const [sig, code] of [
      ["SIGINT", 130],
      ["SIGTERM", 143],
    ])
      process.on(sig, () => {
        for (const d of scratchDirs)
          rmSync(d, { recursive: true, force: true });
        process.exit(code);
      });
  }
  return dir;
}
export function release(dir) {
  scratchDirs.delete(dir);
  rmSync(dir, { recursive: true, force: true });
}

// Design names as written in the implementation's generated code. Whitespace, control characters or a repeated name mean the
// reader and the layout disagree. A name that is not plain kebab-case (one iOS name carries U+26D4) is kept verbatim and reported.
export function designNames(label, all) {
  const seen = new Set();
  for (const n of all) {
    if (!n || /[\s\x00-\x1f\x7f]/.test(n))
      throw new UsageError(
        4,
        `${label}: unreadable design name ${JSON.stringify(n)}`,
      );
    if (seen.has(n))
      throw new UsageError(4, `${label}: design name ${n} appears twice`);
    seen.add(n);
  }
  const names = sortedUnique(seen);
  return {
    names,
    irregular: names.filter((n) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n)),
  };
}

// The files of a generated directory, relative to root: each must match a token-file pattern or be a known support file.
export function generatedFiles(root, dir, ext, tokenFile, support) {
  const files = walk(root, dir, ext);
  const unknown = files.filter((f) => {
    const base = f.slice(dir.length + 1);
    return !(tokenFile.test(base) || support.includes(base));
  });
  if (unknown.length)
    throw new UsageError(
      4,
      `unrecognized file(s) in ${dir}: ${unknown.map((f) => f.slice(dir.length + 1)).join(", ")}`,
    );
  const tokens = files.filter((f) => tokenFile.test(f.slice(dir.length + 1)));
  if (tokens.length === 0)
    throw new UsageError(4, `unrecognized layout: no token files in ${dir}`);
  return { files, tokens };
}
