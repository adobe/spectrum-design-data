// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import type { ColorOpacityConcept } from "../src/features/design-data/colorOpacityAssessment";
import type { AnalysisRecord } from "../src/features/design-data/comparison";
import { normalizedOpacity } from "../src/features/design-data/colorOpacityAssessment";
import {
  buildStudioManifest,
  designDataColor,
  designDataOpacity,
  manifestText,
  parseIntentionalDivergence,
} from "../src/features/design-data/studioManifest";

// Opacity round-trips between Studio's numbers and design-data's strings.
for (const number of [0, 0.02, 0.4, 0.95, 1])
  assert.equal(normalizedOpacity(designDataOpacity(number)), number);
assert.equal(designDataOpacity("40%"), "0.4");
assert.equal(designDataOpacity(1.5), undefined);
assert.equal(designDataOpacity(""), undefined);

const record = (
  identity: string,
  extra: Partial<AnalysisRecord> = {},
): AnalysisRecord => ({
  id: identity,
  category: "tokens",
  name: identity,
  source: "test",
  pointer: "",
  classification: "generated",
  identity,
  ...extra,
});

type Row = ColorOpacityConcept["rows"][number];
const row = (
  verdict: Row["verdict"],
  appValue: unknown,
  referenceValue: unknown,
  options: {
    app?: Partial<AnalysisRecord>;
    reference?: Partial<AnalysisRecord>;
    identity?: string;
  } = {},
): Row => {
  const identity = options.identity ?? "uuid-a";
  return {
    id: identity,
    context: { colorScheme: "light" },
    verdict,
    issues: [],
    appChain: [],
    referenceChain: [],
    appValue,
    referenceValue,
    app: record(identity, { conceptId: "studio-a", ...options.app }),
    reference: record(identity, {
      value: referenceValue,
      ...options.reference,
    }),
  };
};
const concept = (
  rows: Row[],
  type: ColorOpacityConcept["type"] = "color",
): ColorOpacityConcept => ({
  id: "concept",
  label: "accent-100",
  type,
  verdict: rows[0].verdict,
  differences: [],
  rows,
});
const none = parseIntentionalDivergence({ schemaVersion: 1, concepts: {} });
const intent = parseIntentionalDivergence({
  schemaVersion: 1,
  concepts: { "studio-a": { reason: "Studio's warmer accent." } },
});
const version = "@adobe/spectrum-design-data@4.23.0";

// A generated near-miss is withheld, never written as an override.
{
  const result = buildStudioManifest(
    [concept([row("acceptable", "rgb(10, 20, 30)", "rgb(11, 20, 30)")])],
    none,
    version,
  );
  assert.deepEqual(result.manifest.overrides, []);
  assert.equal(result.withheld[0].reason, "generated-difference");
}

// Passing rows are neither exported nor withheld.
{
  const result = buildStudioManifest(
    [concept([row("pass", "rgb(1, 2, 3)", "rgb(1, 2, 3)")])],
    intent,
    version,
  );
  assert.deepEqual(result.manifest.overrides, []);
  assert.deepEqual(result.withheld, []);
}

// An intentional concept exports with its reason and the foundation value as basis.
{
  const result = buildStudioManifest(
    [concept([row("fail", "#ff0000", "rgb(0, 0, 255)")])],
    intent,
    version,
  );
  assert.deepEqual(result.manifest.overrides, [
    {
      target: "uuid-a",
      value: "rgb(255, 0, 0)",
      reason: "Studio's warmer accent.",
      basis: { value: "rgb(0, 0, 255)" },
    },
  ]);
  assert.deepEqual(result.unusedIntentional, []);
}

// A hand edit exports without an intentional entry.
{
  const result = buildStudioManifest(
    [
      concept([
        row("fail", "rgb(255, 0, 0)", "rgb(0, 0, 255)", {
          app: { overrides: { generatedValue: "rgb(0, 0, 250)" } },
        }),
      ]),
    ],
    none,
    version,
  );
  assert.equal(result.manifest.overrides.length, 1);
  assert.match(result.manifest.overrides[0].reason, /Edited by hand/);
}

// Unlinked rows and design-data aliases are withheld, not guessed.
{
  const result = buildStudioManifest(
    [
      concept([
        row("fail", "rgb(255, 0, 0)", "rgb(0, 0, 255)", {
          app: { identity: "studio-only" },
        }),
        row("fail", "rgb(255, 0, 0)", "rgb(0, 0, 255)", {
          identity: "uuid-b",
          reference: { reference: "uuid-palette" },
        }),
      ]),
    ],
    intent,
    version,
  );
  assert.deepEqual(result.manifest.overrides, []);
  assert.deepEqual(result.withheld.map((item) => item.reason).sort(), [
    "alias-in-design-data",
    "not-linked",
  ]);
}

// A value that rounds to the foundation value is redundant and skipped.
{
  const result = buildStudioManifest(
    [concept([row("acceptable", "rgb(0, 0, 255.2)", "rgb(0, 0, 255)")])],
    intent,
    version,
  );
  assert.deepEqual(result.manifest.overrides, []);
}

// Opacity is written as design-data's string form, whatever Studio stores.
{
  const result = buildStudioManifest(
    [
      concept(
        [
          row("fail", 0.4, "0.5", { identity: "uuid-number" }),
          row("fail", "0.40", "0.5", { identity: "uuid-text" }),
        ],
        "opacity",
      ),
    ],
    intent,
    version,
  );
  assert.deepEqual(
    result.manifest.overrides.map((item) => item.value),
    ["0.4", "0.4"],
  );
}

// An opacity equal to the foundation as a number is redundant and skipped.
{
  const result = buildStudioManifest(
    [concept([row("acceptable", 0.1, "0.10")], "opacity")],
    intent,
    version,
  );
  assert.deepEqual(result.manifest.overrides, []);
}

// Output is sorted, one entry per target, and byte-stable.
{
  const rows = [
    row("fail", "rgb(1, 1, 1)", "rgb(0, 0, 0)", { identity: "uuid-z" }),
    row("fail", "rgb(2, 2, 2)", "rgb(0, 0, 0)", { identity: "uuid-b" }),
    row("fail", "rgb(3, 3, 3)", "rgb(0, 0, 0)", { identity: "uuid-b" }),
  ];
  const first = buildStudioManifest([concept(rows)], intent, version);
  const second = buildStudioManifest([concept([...rows])], intent, version);
  assert.deepEqual(
    first.manifest.overrides.map((item) => item.target),
    ["uuid-b", "uuid-z"],
  );
  assert.equal(manifestText(first.manifest), manifestText(second.manifest));
  assert.equal(first.manifest.foundationVersion, version);
  assert.equal(first.manifest.platform, "studio");
}

// Unused intentional entries are reported; malformed files are rejected.
assert.deepEqual(buildStudioManifest([], intent, version).unusedIntentional, [
  "studio-a",
]);
assert.throws(() =>
  parseIntentionalDivergence({ schemaVersion: 1, concepts: { a: {} } }),
);
assert.equal(designDataColor("rgba(0, 0, 0, 0.5)"), "rgba(0, 0, 0, 0.5)");

console.log("Studio manifest checks passed.");
