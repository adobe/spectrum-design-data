// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import {
  UsageError,
  checkJump,
  designNames,
  generatedFiles,
  read,
  sha256,
} from "./common.mjs";

const DIR =
  "spectrum_tokens_core/src/main/java/com/adobe/spectrum/tokens/core/generated";

export const ANDROID = {
  id: "android",
  repo: "spectrum-tokens-android",
  local: true,
  tagPattern: /^v\d+\.\d+\.\d+$/,
  localDir: "spectrum-tokens-android",
  paths: [DIR],
  extractor: { name: "usage-extract/android", version: "1" },
  jumpLimit: 0.1,
  hasManifest: false,
};

const TOKEN_FILE = /^Spectrum[A-Za-z]+Token\.generated\.kt$/;
const SUPPORT_FILES = ["SpectrumUnaryToken.kt"];
const ENUM = /^(?:internal |public )?enum class (Spectrum[A-Za-z]+Token)\(/m;
// The KDoc of each enum entry names the design token; the entry is the first `name(` line at the enum body's indent after it.
const DOC = /^ {5}\* Design token `([^`\n]+)`\.$/gm;
const DOC_MENTION = /Design token/g;
const ENTRY = /^ {4}([A-Za-z_][A-Za-z0-9_]*)\(/gm;
const camel = (kebab) =>
  kebab.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

// `root` holds the generated Kotlin directory of spectrum-tokens-android. Names are the KDoc design names of the enum entries.
export function extractAndroid(root, { prev, forceJump } = {}) {
  const { files, tokens } = generatedFiles(
    root,
    DIR,
    ".kt",
    TOKEN_FILE,
    SUPPORT_FILES,
  );
  for (const s of SUPPORT_FILES)
    if (!files.includes(`${DIR}/${s}`))
      throw new UsageError(4, `unrecognized layout: ${DIR}/${s} is missing`);
  const all = [];
  const empty = [];
  for (const f of tokens) {
    const text = read(root, f);
    const base = f.slice(DIR.length + 1);
    const klass = text.match(ENUM)?.[1];
    if (klass !== base.replace(".generated.kt", ""))
      throw new UsageError(4, `${f}: no enum class named like the file`);
    const docs = [...text.matchAll(DOC)].map((m) => m[1]);
    const mentions = [...text.matchAll(DOC_MENTION)].length;
    const entries = [...text.matchAll(ENTRY)].map((m) => m[1]);
    if (docs.length !== mentions || docs.length !== entries.length)
      throw new UsageError(
        4,
        `${f}: ${mentions} KDoc mentions, ${docs.length} readable design names, ${entries.length} enum entries`,
      );
    docs.forEach((d, i) => {
      if (camel(d) !== entries[i])
        throw new UsageError(
          4,
          `${f}: KDoc name ${d} does not match enum entry ${entries[i]}`,
        );
    });
    if (docs.length === 0) empty.push(base);
    all.push(...docs);
  }
  if (all.length === 0)
    throw new UsageError(4, `unrecognized layout: no design tokens in ${DIR}`);
  const { names, irregular } = designNames(DIR, all);
  checkJump(
    "design token KDoc entries",
    prev?.names?.length,
    names.length,
    ANDROID.jumpLimit,
    forceJump,
  );
  const structure = {
    dir: DIR,
    tokenFiles: tokens.map((f) => f.slice(DIR.length + 1)),
    emptyFiles: empty,
    supportFiles: SUPPORT_FILES,
    patterns: [TOKEN_FILE, ENUM, DOC, DOC_MENTION, ENTRY].map(String),
  };
  return {
    names,
    extra: { irregularNames: irregular },
    structureHash: sha256(structure),
  };
}
