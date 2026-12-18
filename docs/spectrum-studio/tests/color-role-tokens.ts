// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import {
  buildStylesForSource,
  styleContexts,
} from "../src/features/styles/artifacts";
import {
  canonicalAliasRows,
  completeAliasSource,
} from "../src/features/tokens/aliasTargets";
import { ORDERED_CATEGORY_IDS } from "../src/features/taxonomy/orderedVocabulary";
import { canonicalTaxonomyValue } from "../src/features/taxonomy/export";
import { modeSelections } from "../src/features/modes/combinations";
import { colorRolePublications } from "../src/features/styles/generation";
import { isStylesDocument } from "../src/features/styles/model";

const snapshot = createDefaultSnapshot();
const styles = snapshot.styles!;
const taxonomy = snapshot.taxonomy!;
const scales = snapshot.colorSystem!.scales;
const accentTerm = taxonomy.terms.find(
  (term) =>
    term.categoryId === ORDERED_CATEGORY_IDS.colorRole &&
    term.value === "accent",
)!;
assert(accentTerm, "The default Registry defines the Accent role.");
const accent = styles.colorRoles.find(
  (role) => role.roleTermId === accentTerm.id,
)!;
assert(accent, "The default Styles assign the Accent color role.");

// One mode selection keeps this check within the bounded runner's memory.
const selections = modeSelections(snapshot.modeSets).slice(0, 1);
const contexts = styleContexts(snapshot, selections);
function scaleSteps(scaleId: string) {
  return contexts[0].references.filter(
    (reference) =>
      reference.property === "color" &&
      reference.familyId === scaleId &&
      reference.index !== undefined,
  );
}
function build(source: typeof snapshot) {
  return buildStylesForSource(source, selections);
}
function roleRows(output: ReturnType<typeof build>) {
  return output.rows.filter((row) => row.recipeId === accent.id);
}

// Accent aliases every step of its assigned scale, named by the role.
const blueSteps = scaleSteps(accent.scaleId);
assert(blueSteps.length > 1, "The assigned scale exposes its steps.");
const original = build(snapshot);
// Any Styles issue marks the whole migration analysis incomplete, so the
// default Registry must let style tokens use their sources' categories.
assert.deepEqual(original.issues, []);
const before = roleRows(original);
assert.equal(before.length, blueSteps.length);
const firstMode = before;
for (const step of blueSteps) {
  const row = firstMode.find((row) => row.scaleIndex === step.index)!;
  assert(row, `Accent aliases step ${step.index}.`);
  // Role tokens are not primitives, so they keep the color Property term.
  assert.equal(row.name, `accent-color-${step.index}`);
  assert.equal(row.token.$ref, step.uuid);
  assert.equal(row.value, step.value);
}

// Re-pointing the role keeps identities and swaps every alias target.
const other = scales.find(
  (scale) =>
    scale.id !== accent.scaleId &&
    scaleSteps(scale.id).length === blueSteps.length,
)!;
assert(other, "Another scale with matching steps is available.");
const swapped = structuredClone(snapshot);
swapped.styles!.colorRoles = swapped.styles!.colorRoles.map((role) =>
  role.id === accent.id ? { ...role, scaleId: other.id } : role,
);
const swappedOutput = build(swapped);
const after = roleRows(swappedOutput);
assert.deepEqual(
  after.map((row) => [row.conceptId, row.token.uuid, row.name]),
  before.map((row) => [row.conceptId, row.token.uuid, row.name]),
);
const otherSteps = scaleSteps(other.id);
for (const row of after)
  assert.equal(
    row.token.$ref,
    otherSteps.find((step) => step.index === row.scaleIndex)!.uuid,
  );

// Styles that use the Accent role keep their aliases and follow its new
// values; every other style output is unaffected by the role change.
const roleTokens = new Set(before.map((row) => row.token.uuid));
const usesAccent = (output: ReturnType<typeof build>) =>
  output.rows.filter((row) => roleTokens.has(row.token.$ref ?? ""));
assert(usesAccent(original).length, "Role Styles reference the Accent role.");
// Taxonomy export resolves a Style's reference to exactly one emitted role row.
const exported = canonicalAliasRows(
  completeAliasSource(snapshot),
  undefined,
  "preserve-for-review",
  { selections },
);
for (const row of usesAccent(original)) {
  const style = exported.find((entry) => entry.rowId === row.token.uuid)!;
  assert(style, `${row.name} reaches the token catalog.`);
  assert.deepEqual(canonicalTaxonomyValue(style, exported), {
    $ref: row.token.$ref,
  });
}
assert.deepEqual(
  usesAccent(swappedOutput).map((row) => [row.token.uuid, row.token.$ref]),
  usesAccent(original).map((row) => [row.token.uuid, row.token.$ref]),
);
for (const row of usesAccent(swappedOutput))
  assert.equal(
    row.value,
    after.find((role) => role.token.uuid === row.token.$ref)!.value,
  );
const unrelated = (output: ReturnType<typeof build>) =>
  output.rows.filter(
    (row) =>
      row.recipeId !== accent.id && !roleTokens.has(row.token.$ref ?? ""),
  );
assert.deepEqual(unrelated(swappedOutput), unrelated(original));

// Role tokens reach the token catalog and keep per-token overrides when their
// role is re-pointed.
const target = before[0];
const retargeted = after.find((row) => row.conceptId === target.conceptId)!;
const overridden = canonicalAliasRows(
  completeAliasSource({
    ...swapped,
    browserTokenEdits: {
      ...swapped.browserTokenEdits,
      [target.conceptId]: {
        name: "brand-highlight",
        description: "Primary emphasis.",
        values: {},
      },
    },
  }),
  undefined,
  "preserve-for-review",
  { selections },
).find((row) => row.id === target.conceptId && row.context === target.rowKey)!;
assert(overridden, "The role token reaches the token catalog.");
assert.equal(overridden.token.name, "brand-highlight");
assert.equal(overridden.token.description, "Primary emphasis.");
assert.equal(overridden.token.referenceId, retargeted.referenceId);

// An unavailable scale is a diagnostic, never a failure.
const missing = structuredClone(snapshot);
missing.styles!.colorRoles = missing.styles!.colorRoles.map((role) =>
  role.id === accent.id ? { ...role, scaleId: "missing-scale" } : role,
);
const diagnostics = build(missing);
assert.equal(roleRows(diagnostics).length, 0);
assert(
  diagnostics.issues.some(
    (issue) =>
      issue.recipeId === accent.id &&
      issue.message.includes("has no available steps"),
  ),
);

// Roles generate output even when no style recipes exist.
const rolesOnly = structuredClone(snapshot);
rolesOnly.styles!.recipes = [];
rolesOnly.styles!.publications = [];
assert.equal(roleRows(build(rolesOnly)).length, before.length);

// A role step is one alias row for every mode, as in design-data: its value
// follows the scale in each mode, but it has one ID, no mode in its name, and
// exports one row whose $ref is the scale step's concept.
const twoSelections = modeSelections(snapshot.modeSets).slice(0, 2);
assert.equal(twoSelections.length, 2, "The default system has two modes.");
const twoContexts = styleContexts(rolesOnly, twoSelections);
const moded = roleRows(buildStylesForSource(rolesOnly, twoSelections));
for (const step of blueSteps) {
  const evaluations = moded.filter((row) => row.scaleIndex === step.index);
  assert.equal(evaluations.length, 2, "Each mode evaluates the step.");
  assert.equal(new Set(evaluations.map((row) => row.token.uuid)).size, 1);
  for (const row of evaluations) {
    assert.equal(row.rowKey, "[]");
    assert.deepEqual(
      Object.keys(row.token.name).filter((key) => key in row.context),
      [],
    );
    const context = twoContexts.find(
      (context) =>
        JSON.stringify(context.modes) === JSON.stringify(row.context),
    )!;
    const scaleStep = context.references.find(
      (reference) =>
        reference.property === "color" &&
        reference.familyId === accent.scaleId &&
        reference.index === step.index,
    )!;
    assert.equal(row.value, scaleStep.value, "Previews follow each mode.");
  }
}
const modedCatalog = canonicalAliasRows(
  completeAliasSource(rolesOnly),
  undefined,
  "preserve-for-review",
  { selections: twoSelections },
);
const roleCatalog = modedCatalog.filter((row) =>
  moded.some((role) => role.conceptId === row.id),
);
assert.equal(roleCatalog.length, blueSteps.length, "One row per step.");
for (const row of roleCatalog) {
  assert.equal(row.context, "[]");
  const targetConcepts = new Set(
    modedCatalog
      .filter((entry) => entry.token.id === row.token.referenceId)
      .map((entry) => entry.id),
  );
  assert.equal(targetConcepts.size, 1);
  assert.deepEqual(canonicalTaxonomyValue(row, modedCatalog), {
    $ref: [...targetConcepts][0],
  });
}

// Saving every role step's current IDs changes no output.
const roleIds = new Set(styles.colorRoles.map((role) => role.id));
assert(isStylesDocument(snapshot.styles), "Shipped role IDs are valid.");
// The shipped data already stores role IDs; drop them before saving new ones.
const withoutRoleIds = () => {
  const copy = structuredClone(snapshot);
  copy.styles!.publications = copy.styles!.publications.filter(
    (publication) => !roleIds.has(publication.recipeId),
  );
  return copy;
};
const resaved = withoutRoleIds();
resaved.styles!.publications.push(
  ...colorRolePublications(original.rows, roleIds, new Map()),
);
assert(isStylesDocument(resaved.styles));
assert.deepEqual(build(resaved), original);

// A design-data link replaces the step's concept ID and its single row ID.
// Styles that use the step alias the new row, and other steps keep theirs.
const aliasedIds = new Set(original.rows.map((row) => row.token.$ref));
const linked = before.find((row) => aliasedIds.has(row.token.uuid))!;
assert(linked, "A Style uses an Accent step.");
const defaultRowId = "5d2e8f1a-3c4b-4a6d-8e9f-1a2b3c4d5e6f";
const designData = {
  conceptId: "0b6a7c2e-6f1d-4d8e-9a3b-2c5e7f9a1b4d",
  rows: { [linked.token.uuid]: defaultRowId },
};
// Every mode's evaluation shares the row, so the publication has one key.
const otherMode = {
  ...linked,
  context: { colorScheme: "dark" },
  modeKey: "dark",
};
const modePublication = colorRolePublications(
  [linked, otherMode],
  roleIds,
  new Map([[linked.conceptId, designData]]),
).find((publication) => publication.key === linked.key)!;
assert.equal(modePublication.id, designData.conceptId);
assert.deepEqual(modePublication.rows, { "[]": defaultRowId });
const adopted = withoutRoleIds();
adopted.styles!.publications.push(
  ...colorRolePublications(
    original.rows,
    roleIds,
    new Map([[linked.conceptId, designData]]),
  ),
);
assert(isStylesDocument(adopted.styles));
const adoptedOutput = build(adopted);
assert.deepEqual(adoptedOutput.issues, []);
const adoptedRoles = roleRows(adoptedOutput);
const adoptedStep = adoptedRoles.find(
  (row) => row.scaleIndex === linked.scaleIndex,
)!;
assert.equal(adoptedStep.conceptId, designData.conceptId);
assert.equal(adoptedStep.token.uuid, defaultRowId);
assert.deepEqual(
  adoptedRoles
    .filter((row) => row !== adoptedStep)
    .map((row) => [row.conceptId, row.token.uuid]),
  before
    .filter((row) => row.scaleIndex !== linked.scaleIndex)
    .map((row) => [row.conceptId, row.token.uuid]),
);
const aliasing = original.rows.filter(
  (row) => row.token.$ref === linked.token.uuid,
);
assert(aliasing.length, "A Style uses the linked role step.");
for (const row of aliasing)
  assert.equal(
    adoptedOutput.rows.find((entry) => entry.token.uuid === row.token.uuid)
      ?.token.$ref,
    defaultRowId,
  );

// Recipe Styles (such as accent-background-color) link the same way.
const recipeIds = new Set(styles.recipes.map((recipe) => recipe.id));
const recipeRow = original.rows.find(
  (row) => recipeIds.has(row.recipeId) && !Object.keys(row.context).length,
)!;
assert(recipeRow, "A recipe Style has a default-mode row.");
const recipeLinked = structuredClone(snapshot);
const recipeFresh = colorRolePublications(
  original.rows,
  recipeIds,
  new Map([
    [
      recipeRow.conceptId,
      {
        conceptId: designData.conceptId,
        rows: { [recipeRow.token.uuid]: defaultRowId },
      },
    ],
  ]),
);
recipeLinked.styles!.publications = recipeLinked.styles!.publications.map(
  (publication) =>
    recipeFresh.find(
      (entry) =>
        entry.recipeId === publication.recipeId &&
        entry.key === publication.key,
    ) ?? publication,
);
const recipeOutput = build(recipeLinked);
assert.deepEqual(recipeOutput.issues, []);
const recipeAdopted = recipeOutput.rows.find(
  (row) => row.recipeId === recipeRow.recipeId && row.key === recipeRow.key,
)!;
assert.equal(recipeAdopted.conceptId, designData.conceptId);
assert.equal(recipeAdopted.token.uuid, defaultRowId);
assert.equal(
  recipeOutput.rows.filter((row) => row.conceptId === designData.conceptId)
    .length,
  original.rows.filter((row) => row.conceptId === recipeRow.conceptId).length,
  "Only the linked Style's rows take the design-data concept ID.",
);

console.log("Color role tokens checks passed.");
