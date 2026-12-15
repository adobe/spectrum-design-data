// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { Dataset } from "@adobe/design-data-wasm";
import {
  createManifestComparison,
  manifestDataset,
  manifestMarkdown,
  manifestWithFreshness,
} from "../src/features/design-data/manifestComparison";
import type { AnalysisInput } from "../src/features/design-data/comparison";
import {
  manifestSummary,
  selectComparisonGroup,
} from "../src/features/insights/comparisonSummary";
import {
  LatestRequest,
  type DerivedState,
} from "../src/features/derived-work/LatestRequest";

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
let text = JSON.stringify(manifest);
let calls = 0;
let freed = 0;
const compare = createManifestComparison(
  async () => ({
    engine: "native-wasm-fixture",
    create: (input) => {
      calls++;
      const dataset = Dataset.fromSource(input);
      return {
        diffPlatform: (value, pin) => dataset.diffPlatform(value, pin),
        free: () => {
          freed++;
          dataset.free();
        },
      };
    },
  }),
  async () => text,
);
const request = {
  type: "manifest" as const,
  url: "fixture.json",
  packaged: false,
  reference,
};
const initial = await compare(request);
assert.equal(initial.error, undefined, JSON.stringify(initial.diagnostics));
assert.equal(initial.assessable, true);
assert.equal(initial.freshness, "current");
const stale = manifestWithFreshness(initial, true);
assert.equal(stale.freshness, "stale");
assert.equal(stale.assessable, false);
assert.deepEqual(manifestSummary(stale), []);
assert.match(manifestMarkdown(stale), /Freshness: stale/);
assert.equal(manifestWithFreshness(stale, true), stale);
assert.equal(manifestWithFreshness(initial, false), initial);
assert.equal(initial.entryCount, 1);
assert.equal(initial.entries[0].basisChanged, false);
assert(
  initial.changes.some((row) => row.id === red && row.change === "updated"),
);
assert(
  initial.resolvedIds.includes(alias),
  "The native SDK must report an unchanged alias whose value moved.",
);
assert.match(initial.source.hash, /^[a-f0-9]{64}$/);
assert.match(manifestMarkdown(initial), /Fixture formula/);
assert.match(manifestMarkdown(initial), /fixture-hash/);
assert.equal(calls, freed, "Every comparison dataset is released.");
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
assert.equal(await compare({ ...request, generation: 1 }), initial);
assert.equal(
  calls,
  1,
  "A refresh reads the file but reuses a same-content SDK result.",
);

// Mutating an upstream manifest value back to the foundation changes the chart,
// not an unrelated dark record or browser authoring.
text = JSON.stringify({
  ...manifest,
  overrides: [{ ...manifest.overrides[0], value: "rgb(255, 0, 0)" }],
});
const equal = await compare(request);
assert.notEqual(equal.source.hash, initial.source.hash);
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
text = JSON.stringify(manifest);
const changedReference = structuredClone(reference);
changedReference.source.hash = "changed-reference";
changedReference.records[0].value = "rgb(200, 0, 0)";
const moved = await compare({ ...request, reference: changedReference });
assert.equal(moved.entries[0].basisChanged, true);
assert.equal(moved.source.reference.hash, "changed-reference");
const packaged = await compare({ ...request, packaged: true });
assert.equal(packaged.source.origin, "packaged");
assert.equal(packaged.source.hash, initial.source.hash);
const partial = await compare({
  ...request,
  reference: { ...reference, inventoryStatus: "partial" },
});
assert.equal(partial.assessable, false);
assert.deepEqual(manifestSummary(partial), []);
await compare(request);
const resolutionUnavailable = await compare({
  ...request,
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

text = JSON.stringify({ ...manifest, overrides: [] });
const emptyDelta = await compare(request);
assert.equal(emptyDelta.entryCount, 0);
assert.deepEqual(
  selectComparisonGroup(manifestSummary(emptyDelta), { foundation: "color" })!
    .counts,
  { changed: 0, inherited: 3 },
);
text = JSON.stringify({
  ...manifest,
  overrides: [{ target: "missing-target", value: "rgb(1, 2, 3)" }],
});
const unknown = await compare(request);
assert(
  unknown.diagnostics.length > 0,
  "The SDK must diagnose an override matching no token.",
);
assert.equal(unknown.entries[0].reference, undefined);
text = "{";
await assert.rejects(compare(request), SyntaxError);
text = JSON.stringify({ ...manifest, extensionsDir: "extensions" });
await assert.rejects(compare(request), /not supported/);
text = JSON.stringify({
  ...manifest,
  overrides: [{ target: red, value: "rgb(1, 2, 3)", $ref: blue }],
});
await assert.rejects(compare(request), /Invalid Studio manifest/);
text = JSON.stringify(manifest);
const emptyReference = {
  ...reference,
  records: [],
  source: { ...reference.source, hash: "empty" },
};
const empty = await compare({ ...request, reference: emptyReference });
assert.deepEqual(manifestSummary(empty), []);
assert.equal(manifestDataset(reference).tokens.length, 3);

// The same LatestRequest controller used by the hook rejects superseded replies.
const replies: DerivedState<string, string>[] = [];
const pending = new Map<string, (value: string) => void>();
const latest = new LatestRequest<string, string>(
  async (input) => new Promise((resolve) => pending.set(input, resolve)),
  (state) => replies.push(state),
);
const started = () => new Promise((resolve) => setTimeout(resolve, 5));
latest.request("old", "visible");
await started();
latest.request("new", "visible");
await started();
pending.get("new")!("new-result");
await started();
pending.get("old")!("old-result");
await started();
assert.deepEqual(
  replies.filter((state) => state.status === "ready"),
  [{ status: "ready", input: "new", value: "new-result" }],
);
latest.cancel();
assert.equal(calls, freed);
console.log(
  "Manifest SDK diff, inheritance, aliases, refresh, origin, basis, partial input and superseded replies pass.",
);
