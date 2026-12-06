// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import { parseHistory, toLine } from "./history.mjs";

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
        errors.push(`line ${n}: ${e.instancePath || "/"} ${e.message}`);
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
  if (text && !text.endsWith("\n")) errors.push("missing trailing newline");
  return errors;
}
