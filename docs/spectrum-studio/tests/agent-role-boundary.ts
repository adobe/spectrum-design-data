// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  findBoundaryViolations,
  tokenEditsFile,
} from "../scripts/agentRoleBoundary";

const paths = (
  role: Parameters<typeof findBoundaryViolations>[0],
  ...files: string[]
) =>
  findBoundaryViolations(
    role,
    files.map((path) => ({ path })),
  ).map((v) => v.path);

// Both roles: design-data, generated copies, answer key and rules are off limits.
for (const role of ["system-builder", "alignment-analyst"] as const)
  assert.deepEqual(
    paths(
      role,
      "packages/design-data/tokens/color-aliases.tokens.json",
      "docs/spectrum-studio/data/design-data/tokens/primitives/opacity.tokens.json",
      "docs/spectrum-studio/data/semantic-tokens-sheet/color.csv",
      "docs/spectrum-studio/data/opacity-answer-key.json",
      "docs/spectrum-studio/AGENTS.md",
      ".github/agents/studio-system-builder.agent.md",
      "docs/spectrum-studio/docs/ROADMAP.md",
    ).length,
    7,
  );

// Builder: Studio source, defaults and its platform manifest are allowed;
// other packages and platforms are not.
assert.deepEqual(
  paths(
    "system-builder",
    "docs/spectrum-studio/src/data/opacity.ts",
    "docs/spectrum-studio/data/studio/foundations/opacity.json",
    ".changeset/opacity.md",
    "platforms/studio/manifest.json",
    "platforms/ios/manifest.json",
    "sdk/core/src/lib.rs",
  ),
  ["platforms/ios/manifest.json", "sdk/core/src/lib.rs"],
);

// Analyst: reports only, outside the token links file.
assert.deepEqual(
  paths(
    "alignment-analyst",
    "docs/spectrum-studio/reports/opacity-links.md",
    "docs/spectrum-studio/data/studio/foundations/opacity.json",
    "platforms/studio/manifest.json",
  ),
  [
    "docs/spectrum-studio/data/studio/foundations/opacity.json",
    "platforms/studio/manifest.json",
  ],
);

const link = { sourceId: "s", conceptId: "c" };
const edits = (entries: object) => JSON.stringify(entries);
const check = (
  role: "system-builder" | "alignment-analyst",
  before: object,
  after: object,
) =>
  findBoundaryViolations(role, [
    { path: tokenEditsFile, before: edits(before), after: edits(after) },
  ]).map((v) => v.reason);

const unlinked = { a: { values: {}, authoring: { assignments: {} } } };
const linked = {
  a: { values: {}, authoring: { assignments: {}, identity: link } },
};

// Analyst may add a link, to an existing entry or as a new link-only entry.
assert.deepEqual(check("alignment-analyst", unlinked, linked), []);
assert.deepEqual(check("alignment-analyst", {}, linked), []);
// ...but not change values, or change or remove an existing link.
assert.match(
  check("alignment-analyst", linked, {
    a: { values: { x: 1 }, authoring: { assignments: {}, identity: link } },
  })[0],
  /values or assignments on a/,
);
assert.match(check("alignment-analyst", linked, unlinked)[0], /link on a/);

// Builder may change values but must carry existing links through unchanged.
assert.deepEqual(
  check("system-builder", linked, {
    a: { values: { x: 1 }, authoring: { assignments: {}, identity: link } },
  }),
  [],
);
assert.match(
  check("system-builder", linked, {
    a: {
      values: {},
      authoring: { assignments: {}, identity: { ...link, conceptId: "d" } },
    },
  })[0],
  /link on a/,
);
assert.match(check("system-builder", linked, {})[0], /link on a/);

console.log("Agent role boundary checks passed.");
