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
  sortedUnique,
  stripComments,
} from "./common.mjs";

const DIR = "Sources/SpectrumTokens/GeneratedFiles";

export const IOS = {
  id: "ios",
  repo: "spectrum-tokens-ios",
  local: true,
  tagPattern: /^\d+\.\d+\.\d+$/,
  localDir: "spectrum-tokens-ios",
  paths: [DIR],
  extractor: { name: "usage-extract/ios", version: "1" },
  jumpLimit: 0.1,
  hasManifest: true,
};

const TOKEN_FILE = /^SP[A-Za-z]+Token\.generated\.swift$/;
const SUPPORT_FILES = ["SPTokenValues+Support.generated.swift"];
// The metadata switch of each token file carries one `.init(designName:)` per case.
const ENTRY =
  /case \.([A-Za-z0-9_`]+):\s*return \.init\(designName: "([^"\\\n]*)", deprecatedComment: (nil|"[^"\\\n]*"),/g;
const DESIGN_NAME = /designName:/g;
const DOC_NAME =
  /^\s*\/\/\/ Represents the design token, \*\*`([^`\n]+)`\*\*\./gm;
const METADATA_GUARD = /^#if !SPECTRUM_NO_METADATA$/m;

// `root` holds the generated Swift directory of spectrum-tokens-ios. Names are the `designName:` metadata, verbatim.
export function extractIos(root, { prev, forceJump } = {}) {
  const { files, tokens } = generatedFiles(
    root,
    DIR,
    ".swift",
    TOKEN_FILE,
    SUPPORT_FILES,
  );
  for (const s of SUPPORT_FILES)
    if (!files.includes(`${DIR}/${s}`))
      throw new UsageError(4, `unrecognized layout: ${DIR}/${s} is missing`);
  const all = [];
  const deprecated = [];
  for (const f of tokens) {
    const raw = read(root, f);
    const text = stripComments(raw, { line: true });
    if (!METADATA_GUARD.test(text))
      throw new UsageError(
        4,
        `${f}: no metadata block (#if !SPECTRUM_NO_METADATA)`,
      );
    const entries = [...text.matchAll(ENTRY)];
    const mentions = [...text.matchAll(DESIGN_NAME)].length;
    if (entries.length === 0 || entries.length !== mentions)
      throw new UsageError(
        4,
        `${f}: ${mentions} designName: uses but ${entries.length} readable entries`,
      );
    const cases = entries.map((m) => m[1]);
    if (new Set(cases).size !== cases.length)
      throw new UsageError(4, `${f}: a case appears twice in the metadata`);
    const docs = sortedUnique([...raw.matchAll(DOC_NAME)].map((m) => m[1]));
    const names = sortedUnique(entries.map((m) => m[2]));
    if (docs.join("\n") !== names.join("\n"))
      throw new UsageError(
        4,
        `${f}: the documented token names and the designName metadata disagree`,
      );
    for (const m of entries) {
      all.push(m[2]);
      if (m[3] !== "nil") deprecated.push(m[2]);
    }
  }
  if (all.length === 0)
    throw new UsageError(
      4,
      `unrecognized layout: no designName entries in ${DIR}`,
    );
  const { names, irregular } = designNames(DIR, all);
  checkJump(
    "designName entries",
    prev?.names?.length,
    names.length,
    IOS.jumpLimit,
    forceJump,
  );
  const structure = {
    dir: DIR,
    tokenFiles: tokens.map((f) => f.slice(DIR.length + 1)),
    supportFiles: SUPPORT_FILES,
    patterns: [TOKEN_FILE, ENTRY, DESIGN_NAME, DOC_NAME, METADATA_GUARD].map(
      String,
    ),
  };
  return {
    names,
    extra: {
      deprecated: sortedUnique(deprecated),
      irregularNames: irregular,
    },
    structureHash: sha256(structure),
  };
}
