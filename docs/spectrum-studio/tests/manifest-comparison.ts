// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  buildManifestComparison,
  manifestMarkdown,
  manifestWithFreshness,
  withReferenceRecords,
  type PlatformDiffOutput,
} from "../src/features/design-data/manifestComparison";
import type { AnalysisInput } from "../src/features/design-data/comparison";
import {
  manifestSummary,
  selectComparisonGroup,
} from "../src/features/insights/comparisonSummary";

const red = "11111111-1111-4111-8111-111111111111";
const blue = "22222222-2222-4222-8222-222222222222";
const alias = "33333333-3333-4333-8333-333333333333";
const reference: AnalysisInput = {
  source: {
    kind: "reference",
    root: "fixture",
    version: "1.0.0",
    revision: "fixture-revision",
    hash: "fixture-hash",
    dirty: false,
    validator: "fixture",
  },
  records: [
    {
      id: red,
      identity: red,
      category: "tokens",
      name: "red",
      structuredName: { property: "color" },
      context: { colorScheme: "light" },
      source: "colors.json",
      pointer: "/0",
      classification: "authored",
      value: "rgb(255, 0, 0)",
    },
    {
      id: blue,
      identity: blue,
      category: "tokens",
      name: "blue",
      structuredName: { property: "color" },
      context: { colorScheme: "dark" },
      source: "colors.json",
      pointer: "/1",
      classification: "authored",
      value: "rgb(0, 0, 255)",
    },
    {
      id: alias,
      identity: alias,
      category: "tokens",
      name: "alias",
      structuredName: { property: "color" },
      context: { colorScheme: "light" },
      source: "colors.json",
      pointer: "/2",
      classification: "authored",
      reference: red,
    },
    {
      id: "mode-set",
      category: "mode-sets",
      name: "colorScheme",
      source: "modes.json",
      pointer: "",
      classification: "authored",
      value: {
        name: "colorScheme",
        modes: ["light", "dark"],
        default: "light",
      },
    },
  ],
  categories: ["tokens", "mode-sets"],
  schemas: [],
  errors: [],
  limitations: [],
  inventoryStatus: "complete",
};
const manifest = {
  specVersion: "1.0.0-draft",
  platform: "studio",
  foundationVersion: "1.0.0",
  overrides: [
    {
      target: red,
      value: "rgb(255, 100, 0)",
      reason: "Fixture formula.",
      basis: { value: "rgb(255, 0, 0)" },
    },
  ],
};
// The shape of `design-data platform diff --json` for the override above: the
// overridden token changes and its alias resolves to a new value.
const cliDiff = (changed: boolean): PlatformDiffOutput => ({
  diff: {
    changes: changed
      ? [
          {
            id: red,
            layer: "token",
            name: "red",
            change: "updated",
            fields: [{ field: "value" }],
            provenance: [{ entry: 0 }],
          },
        ]
      : [],
    resolved: changed ? [{ uuid: alias }] : [],
  },
  diagnostics: [],
});
const text = JSON.stringify(manifest);
const build = (
  overrides: Partial<Parameters<typeof buildManifestComparison>[0]> = {},
) =>
  buildManifestComparison({
    text,
    origin: "local-checkout",
    reference,
    platform: cliDiff(true),
    engine: "cli:fixture",
    ...overrides,
  });

const initial = await build();
assert.equal(initial.error, undefined);
assert.equal(initial.assessable, true);
assert.equal(initial.freshness, "current");
assert.equal(initial.source.engine, "cli:fixture");
const stale = manifestWithFreshness(initial, true);
assert.equal(stale.freshness, "stale");
assert.equal(stale.assessable, false);
assert.deepEqual(manifestSummary(stale), []);
assert.match(manifestMarkdown(stale), /Freshness: stale/);
assert.equal(manifestWithFreshness(stale, true), stale);
assert.equal(manifestWithFreshness(initial, false), initial);
assert.equal(initial.entryCount, 1);
assert.equal(initial.entries[0].basisChanged, false);
assert.equal(initial.entries[0].reason, "Fixture formula.");
assert(
  initial.changes.some((row) => row.id === red && row.change === "updated"),
);
assert.deepEqual(initial.changes[0].provenance, [{ entry: 0 }]);
assert(initial.resolvedIds.includes(alias));
assert.match(initial.source.hash, /^[a-f0-9]{64}$/);
assert.match(manifestMarkdown(initial), /Fixture formula/);
assert.match(manifestMarkdown(initial), /fixture-hash/);
const groups = manifestSummary(initial);
const color = selectComparisonGroup(groups, { foundation: "color" })!;
assert.deepEqual(color.counts, { changed: 2, inherited: 1 });
assert.equal(color.total, 3);
assert.deepEqual(
  selectComparisonGroup(groups, { modes: { colorScheme: "dark" } })!.counts,
  { changed: 0, inherited: 1 },
);
assert.equal(
  selectComparisonGroup(groups, { modes: { colorScheme: "light" } })!.total,
  2,
);
assert.deepEqual(
  manifestSummary(initial, true),
  [],
  "Stale evidence cannot display current totals.",
);

// A diff with no changes moves every token back to inherited, without
// touching the unrelated dark record.
const equal = await build({ platform: cliDiff(false) });
assert.deepEqual(
  selectComparisonGroup(manifestSummary(equal), { foundation: "color" })!
    .counts,
  { changed: 0, inherited: 3 },
);
assert.deepEqual(
  selectComparisonGroup(manifestSummary(equal), {
    modes: { colorScheme: "dark" },
  }),
  selectComparisonGroup(groups, { modes: { colorScheme: "dark" } }),
);
const changedReference = structuredClone(reference);
changedReference.source.hash = "changed-reference";
changedReference.records[0].value = "rgb(200, 0, 0)";
const moved = await build({ reference: changedReference });
assert.equal(moved.entries[0].basisChanged, true);
assert.equal(moved.source.reference.hash, "changed-reference");
const packaged = await build({ origin: "packaged" });
assert.equal(packaged.source.origin, "packaged");
assert.equal(packaged.source.hash, initial.source.hash);
const partial = await build({
  reference: { ...reference, inventoryStatus: "partial" },
});
assert.equal(partial.assessable, false);
assert.deepEqual(manifestSummary(partial), []);
const resolutionUnavailable = await build({
  reference: {
    ...reference,
    valueResolution: {
      datasetHash: reference.source.hash,
      engine: "fixture",
      error: "Reference resolution unavailable.",
    },
  },
});
assert.equal(resolutionUnavailable.assessable, false);
assert.deepEqual(manifestSummary(resolutionUnavailable), []);

// A CLI failure keeps the entries and diagnostics but is not assessable.
const failed = await build({
  platform: {
    diagnostics: [{ code: "MANIFEST-008" }],
    error: "platform diff failed",
  },
});
assert.equal(failed.assessable, false);
assert.equal(failed.error, "platform diff failed");
assert.deepEqual(failed.diagnostics, [{ code: "MANIFEST-008" }]);
assert.equal(failed.entries.length, 1);
assert.deepEqual(manifestSummary(failed), []);

const emptyDelta = await build({
  text: JSON.stringify({ ...manifest, overrides: [] }),
  platform: cliDiff(false),
});
assert.equal(emptyDelta.entryCount, 0);
const unknown = await build({
  text: JSON.stringify({
    ...manifest,
    overrides: [
      { target: "missing-target", value: "rgb(1, 2, 3)", reason: "Fixture." },
    ],
  }),
});
assert.equal(unknown.entries[0].reference, undefined);
await assert.rejects(build({ text: "{" }), SyntaxError);
await assert.rejects(
  build({ text: JSON.stringify({ ...manifest, extensionsDir: "extensions" }) }),
  /not supported/,
);
await assert.rejects(
  build({
    text: JSON.stringify({
      ...manifest,
      overrides: [{ target: red, value: "rgb(1, 2, 3)", $ref: blue }],
    }),
  }),
  /Invalid Studio manifest/,
);
await assert.rejects(
  build({
    platform: {
      diff: { changes: [{ id: red }], resolved: [] },
      diagnostics: [],
    },
  }),
  /Unreadable SDK platform change/,
);
await assert.rejects(
  build({ platform: { diff: { changes: [] }, diagnostics: [] } }),
  /Unreadable SDK platform diff/,
);

// The stored report drops token records; the app restores them.
const stripped = { ...initial, records: [] };
assert.deepEqual(manifestSummary(stripped), []);
assert.equal(withReferenceRecords(stripped, reference).records.length, 3);
assert.equal(withReferenceRecords(stripped, undefined), stripped);
console.log(
  "Manifest review from the CLI diff: inheritance, aliases, origin, basis, partial input, CLI failure and stored records pass.",
);
