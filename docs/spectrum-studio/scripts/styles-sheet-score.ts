// Copyright 2026 Adobe. All rights reserved.
// Reports how closely generated Styles match the sheet's color tab (lines 3-303).
// --strict exits 1 until every name and value matches without hand overrides.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import { modeSetDefaultMode } from "../src/features/modes/combinations";
import {
  canonicalAliasRows,
  completeAliasSource,
} from "../src/features/tokens/aliasTargets";
import { referenceSheetDirectory } from "./referenceSheet";
import {
  formatScore,
  isComplete,
  normalizeName,
  scoreStyles,
  type Mode,
  type StudioToken,
  type StudioTokens,
} from "./stylesSheetScore";

const snapshot = createDefaultSnapshot();
const defaults = Object.fromEntries(
  snapshot.modeSets.map((axis) => [
    axis.id,
    modeSetDefaultMode(axis)?.id ?? "",
  ]),
);
const colorScheme = snapshot.modeSets.find(
  (axis) => axis.key === "colorScheme",
);
const modeId = (key: Mode) =>
  colorScheme?.modes.find((mode) => mode.key === key)?.id;

const studio = {} as StudioTokens;
// One selection per call keeps the check within the bounded runner's memory.
for (const mode of ["light", "dark"] as const) {
  const tokens = new Map<string, StudioToken>();
  const id = modeId(mode);
  if (colorScheme && id) {
    const rows = canonicalAliasRows(
      completeAliasSource(snapshot),
      undefined,
      "preserve-for-review",
      { selections: [{ ...defaults, [colorScheme.id]: id }] },
    );
    for (const row of rows)
      if (!row.token.validationError)
        tokens.set(normalizeName(row.name), row.token);
  }
  studio[mode] = tokens;
}

const sheet = readFileSync(
  join(referenceSheetDirectory(), "color.csv"),
  "utf8",
);
const report = scoreStyles(sheet, studio);
console.log(formatScore(report));
if (process.argv.includes("--strict") && !isComplete(report))
  process.exitCode = 1;
