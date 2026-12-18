// Copyright 2026 Adobe. All rights reserved.
// Auto padding shows the generated result for every size, read from the same
// rows the preview draws, and follows Foundation edits without a second calculation.
import assert from "node:assert/strict";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import { buildTshirtArtifacts } from "../src/features/design-data/tshirtArtifacts";
import { tshirtFixtureReferences } from "./fixtures/tshirt";
import {
  bindingSizeResultLine,
  bindingSizeResults,
} from "../src/features/structures/bindingSizeResults";
import { structureSlot } from "../src/features/structures/model";

function autoResults(snapshot: ReturnType<typeof createDefaultSnapshot>) {
  const base = snapshot.structures!.structures.find(
    (structure) => structure.name === "Base",
  )!;
  const binding = base.properties.find(
    (item) => structureSlot(item) === "paddingTop",
  )!;
  assert.ok(
    "value" in binding && binding.value.kind === "derived",
    "Base top padding is Auto",
  );
  const bundle = buildTshirtArtifacts(snapshot, "shipped");
  const references = tshirtFixtureReferences(snapshot);
  const results = bindingSizeResults(
    bundle,
    base.conceptId,
    binding.id,
    {},
    references,
  );
  const rows = bundle.semantics.filter(
    (row) =>
      row.structureId === base.conceptId &&
      row.bindingIds.includes(binding.id) &&
      !row.optionId,
  );
  return { results, rows };
}

const shipped = autoResults(createDefaultSnapshot());
assert.deepEqual(
  shipped.results.map((result) => result.size),
  ["xs", "s", "m", "l", "xl"],
);
for (const result of shipped.results) {
  const row = shipped.rows.find((item) => item.size === result.size)!;
  assert.equal(result.value, row.target.value, `${result.size} matches output`);
}
const line = bindingSizeResultLine(shipped.results[2]);
assert.match(line, /^M {2}.*\d+px$/);
assert.equal(
  bindingSizeResultLine({ size: "m", value: 7 }),
  "M  7px",
  "In-between values show only pixels",
);
assert.equal(
  bindingSizeResultLine({ size: "xl", target: "size-100", value: 8 }),
  "XL  size-100 · 8px",
);

// Changing Min height moves every Auto result, still matching the output.
{
  const edited = createDefaultSnapshot();
  const base = edited.structures!.structures.find(
    (structure) => structure.name === "Base",
  )!;
  const minHeight = base.properties.find(
    (item) => structureSlot(item) === "minHeight",
  )! as { $ref?: string };
  const references = tshirtFixtureReferences(edited);
  const current = references.find((item) => item.id === minHeight.$ref)!;
  const taller = references
    .filter(
      (item) =>
        item.family === current.family &&
        typeof item.value === "number" &&
        item.value > (current.value as number) + 8,
    )
    .sort((a, b) => (a.value as number) - (b.value as number))[0]!;
  minHeight.$ref = taller.id;
  const changed = autoResults(edited);
  assert.notDeepEqual(
    changed.results.map((result) => result.value),
    shipped.results.map((result) => result.value),
  );
  for (const result of changed.results) {
    const row = changed.rows.find((item) => item.size === result.size)!;
    assert.equal(result.value, row.target.value);
  }
}

// Unknown bindings give no lines rather than a guess.
{
  const snapshot = createDefaultSnapshot();
  const bundle = buildTshirtArtifacts(snapshot, "shipped");
  assert.deepEqual(
    bindingSizeResults(
      bundle,
      "missing",
      "missing",
      {},
      tshirtFixtureReferences(snapshot),
    ),
    [],
  );
}

console.log("structure-auto-results passed");
