// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { packageMainReference } from "../scripts/packaged-analysis-reference";
import {
  reconstructPackagedReference,
  verifyPackagedReference,
  type MainPackagedReference,
  type EmbeddedPackagedReference,
} from "../src/features/design-data/packagedReference";
import { mainReferenceFromFiles } from "../scripts/main-reference";
import { referenceRecords } from "../src/features/design-data/referenceRecords";

const raw = {
  uuid: "fixture",
  name: { property: "size", density: "compact" },
  value: { value: 8, unit: "px" },
  lifecycle: { deprecatedIn: "1.0" },
};
const files = new Map([
  ["packages/design-data/package.json", '{"version":"1"}'],
  ["packages/design-data-spec/package.json", '{"version":"1"}'],
  ["packages/design-data/tokens/fixture.json", JSON.stringify([raw])],
  ["packages/design-data-spec/schemas/token.json", "{}"],
]);
const input = mainReferenceFromFiles("a".repeat(40), files);
const snapshot: MainPackagedReference = JSON.parse(packageMainReference(input));
assert.equal(snapshot.schemaVersion, 2);
const reference = await verifyPackagedReference(
  snapshot,
  [],
  "unrelated-branch-wasm",
);
assert.deepEqual(reference.records, input.records);
assert.equal(reference.source.referenceOrigin, "fetched-main");
assert.equal(reference.source.revision, "a".repeat(40));
assert(reference.limitations.some((issue) => issue.includes("build time")));
await assert.rejects(
  verifyPackagedReference(
    {
      ...snapshot,
      input: { ...snapshot.input, records: [] },
    },
    [],
    "",
  ),
  /fingerprint/,
);
assert.throws(
  () =>
    reconstructPackagedReference(
      {
        ...snapshot,
        input: {
          ...snapshot.input,
          source: {
            ...snapshot.input.source,
            referenceOrigin: "live-checkout",
          },
        },
      },
      [],
      "",
    ),
  /fetched main/,
);
assert.throws(
  () => packageMainReference({ ...input, inventoryStatus: "partial" }),
  /incomplete/,
);

const row = referenceRecords("tokens/fixture.json", [raw], ["density"])[0];
assert.deepEqual(row.context, { density: "compact" });
assert.equal(row.pointer, "/0");
assert.equal(row.unit, "px");
assert.equal(row.value, 8);
assert.equal(row.lifecycle?.deprecatedIn, "1.0");
assert.throws(
  () => referenceRecords("tokens/invalid.json", [null]),
  /expected an object/,
);
const embedded: EmbeddedPackagedReference = {
  schemaVersion: 1,
  wasmHash: "old-build",
  recordsHash: "",
  modeKeys: ["density"],
  input,
  records: [
    { embeddedToken: "fixture", source: "tokens/fixture.json", pointer: "/0" },
  ],
};
assert.equal(
  reconstructPackagedReference(
    embedded,
    [{ uuid: "fixture", raw }],
    "old-build",
  ).records[0].identity,
  "fixture",
);
assert.throws(
  () => reconstructPackagedReference(embedded, [], "old-build"),
  /missing/,
);
assert.throws(
  () =>
    reconstructPackagedReference(embedded, [{ uuid: "fixture", raw }], "wrong"),
  /different builds/,
);
console.log(
  "Packaged main reference: offline inventory, revision, tamper rejection and independent WASM passed.",
);
