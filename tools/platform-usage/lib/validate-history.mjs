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
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import {
  parseHistory,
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
  const rawLines = text.split("\n").filter((l) => l.trim());
  parseHistory(text).forEach((entry, i) => {
    const n = i + 1;
    if (!validate(entry)) {
      for (const e of validate.errors) {
        const at = e.params?.missingProperty
          ? `${e.instancePath}/${e.params.missingProperty}`
          : e.instancePath || "/";
        errors.push(`line ${n}: field ${at} ${e.message}`);
      }
    }
    if (seen.has(entry.snapshot)) {
      errors.push(`line ${n}: duplicate snapshot ${entry.snapshot}`);
    }
    seen.add(entry.snapshot);
    if (toLine(entry) !== rawLines[i]) {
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

/** Exclusive lock file next to the history; a lock older than the stale age is replaced. */
export function acquireLock(file, io = {}) {
  const fs = { ...FS, ...io };
  const lock = `${file}.lock`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lock, "wx");
      fs.writeSync(fd, `${process.pid}\n`);
      fs.closeSync(fd);
      return () => {
        try {
          fs.unlinkSync(lock);
        } catch {
          // already gone
        }
      };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const age = (io.now ?? Date.now)() - fs.statSync(lock).mtimeMs;
      if (attempt === 0 && age > (io.staleMs ?? LOCK_STALE_MS)) {
        fs.unlinkSync(lock);
        continue;
      }
      throw new Error(
        `${file}: another history write is in progress (lock file ${lock}). If no other run is active, delete the lock file.`,
      );
    }
  }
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
