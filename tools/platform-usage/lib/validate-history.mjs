// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import {
  parseHistory,
  parseHistoryLines,
  sortSnapshots,
  toLine,
  upsertHistory,
} from "./history.mjs";

export const HISTORY_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../platforms/metrics/history.jsonl",
);
export const SCHEMA_PATH = resolve(HISTORY_PATH, "../history.schema.json");

const validator = () =>
  new Ajv({ allErrors: true }).compile(
    JSON.parse(readFileSync(SCHEMA_PATH, "utf8")),
  );

/** Validate history text: schema per line, canonical form, unique snapshot keys. */
export function validateHistoryText(text) {
  const validate = validator();
  const errors = [];
  const seen = new Set();
  parseHistoryLines(text).forEach(({ entry, line: n, raw }) => {
    if (!validate(entry)) {
      for (const e of validate.errors) {
        const at = e.params?.missingProperty
          ? `${e.instancePath}/${e.params.missingProperty}`
          : e.instancePath || "/";
        errors.push(`line ${n}: field ${at} ${e.message}`);
      }
    }
    for (const [fid, x] of Object.entries(entry.figma ?? {})) {
      const at = `line ${n}: field /figma/${fid}`;
      if (x?.designDataOnly === null && fid === "web") {
        errors.push(
          `${at}/designDataOnly is null but the web file computes it`,
        );
      }
      if (!Number.isInteger(x?.compared)) continue;
      if (x.compared !== x.matched + x.valueMismatch + x.multiModeMismatch) {
        errors.push(
          `${at}/compared is not matched + valueMismatch + multiModeMismatch`,
        );
      }
      // share is 100 * matched / compared rounded to one decimal (0 when nothing was compared).
      const want = x.compared === 0 ? 0 : (100 * x.matched) / x.compared;
      if (typeof x.share === "number" && Math.abs(x.share - want) > 0.051) {
        errors.push(
          `${at}/share ${x.share} is not 100 * matched / compared (${Math.round(want * 10) / 10}, one decimal)`,
        );
      }
    }
    if (seen.has(entry.snapshot)) {
      errors.push(`line ${n}: duplicate snapshot ${entry.snapshot}`);
    }
    seen.add(entry.snapshot);
    if (toLine(entry) !== raw) {
      errors.push(`line ${n}: not in canonical sorted-key form`);
    }
  });
  const entries = parseHistory(text);
  const order = sortSnapshots(entries).map((e) => e.snapshot);
  if (entries.some((e, i) => e.snapshot !== order[i])) {
    errors.push("lines are not sorted by source date (oldest first)");
  }
  if (text && !text.endsWith("\n")) errors.push("missing trailing newline");
  return errors;
}

/** Read and validate the history file; every failure names the file. */
export function readHistoryText(file = HISTORY_PATH) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    throw new Error(
      `${file}: cannot read the platform metrics history (${e.code ?? e.message}). Create it with: node tools/platform-usage/report.mjs history`,
    );
  }
  if (!text.trim()) {
    throw new Error(`${file}: the platform metrics history is empty`);
  }
  let errors;
  try {
    errors = validateHistoryText(text);
  } catch (e) {
    throw new Error(`${file}: ${e.message}`);
  }
  if (errors.length) {
    throw new Error(
      `${file}: invalid platform metrics history:\n  ${errors.join("\n  ")}`,
    );
  }
  return text;
}

export const readHistory = (file = HISTORY_PATH) =>
  parseHistory(readHistoryText(file));

const FS = {
  readFileSync,
  mkdirSync,
  rmdirSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  openSync,
  closeSync,
  writeSync,
  statSync,
};
export const LOCK_STALE_MS = 60_000;

/**
 * Write through a temp file in the same directory, then rename. The target is
 * either the old file or the new one, never a partial write; the temp file is
 * removed if anything fails.
 */
export function writeHistory(file, text, io = {}) {
  const fs = { ...FS, ...io };
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // the temp file may not exist
    }
    throw e;
  }
}

const sleep = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const gone = (e) => e.code === "ENOENT";

/**
 * Exclusive lock file next to the history. It holds a random token; only the
 * owner removes it. A lock older than the stale age is taken over inside a
 * second mutex (an exclusively created directory), which re-checks the age
 * before removing anything, so two contenders can never both take it and a
 * fresh lock is never deleted.
 */
export function acquireLock(file, io = {}) {
  const fs = { ...FS, ...io };
  const lock = `${file}.lock`;
  const mutex = `${file}.lock.takeover`;
  const token = `${process.pid}:${randomBytes(8).toString("hex")}`;
  const staleMs = io.staleMs ?? LOCK_STALE_MS;
  const now = io.now ?? Date.now;
  const stale = () => {
    try {
      return now() - fs.statSync(lock).mtimeMs > staleMs;
    } catch (e) {
      if (gone(e)) return false;
      throw e;
    }
  };
  const create = () => {
    let fd;
    try {
      fd = fs.openSync(lock, "wx");
    } catch (e) {
      if (e.code === "EEXIST") return false;
      throw e;
    }
    fs.writeSync(fd, `${token}\n`);
    fs.closeSync(fd);
    return true;
  };
  const release = () => {
    try {
      if (fs.readFileSync(lock, "utf8").trim() === token) fs.unlinkSync(lock);
    } catch (e) {
      if (!gone(e)) throw e;
    }
  };
  const busy = () =>
    new Error(
      `${file}: another history write is in progress (lock file ${lock}). If no other run is active, delete the lock file.`,
    );

  for (let attempt = 0; attempt < 5; attempt++) {
    if (create()) return release;
    if (!stale()) {
      if (!existsSync(lock)) continue;
      throw busy();
    }
    try {
      fs.mkdirSync(mutex);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      sleep(50);
      continue;
    }
    try {
      if (stale()) {
        try {
          fs.unlinkSync(lock);
        } catch (e) {
          if (!gone(e)) throw e;
        }
      }
      if (create()) return release;
    } finally {
      try {
        fs.rmdirSync(mutex);
      } catch (e) {
        if (!gone(e)) throw e;
      }
    }
  }
  throw busy();
}

/**
 * Read-validate-modify-write the history under a lock. An existing file must
 * already be valid (the same errors as the page loader); a missing file is created.
 */
export function appendHistory(file, entry, io = {}) {
  mkdirSync(dirname(file), { recursive: true });
  const release = acquireLock(file, io);
  try {
    const text = existsSync(file) ? readHistoryText(file) : "";
    const next = upsertHistory(text, entry);
    const errors = validateHistoryText(next);
    if (errors.length) {
      throw new Error(
        `${file}: the new snapshot makes the history invalid, nothing written:\n  ${errors.join("\n  ")}`,
      );
    }
    writeHistory(file, next, io);
  } finally {
    release();
  }
}
