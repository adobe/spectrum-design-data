// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import {
  assertStoredSnapshot,
  authoringSnapshotAtom,
  cancelEditAtom,
  enterEditModeAtom,
} from "../src/features/edit-session/state";
import { browserTokenEditsAtom } from "../src/features/tokens/browserEdits";
import { browserTokensAtom } from "../src/features/tokens/browserState";
import { MISSING_VALUE_MESSAGE } from "../src/features/tokens/browserModel";
import {
  createNewTokenAtom,
  saveTokenDialogAtom,
  tokenDialogCatalogAtom,
} from "../src/features/tokens/dialogState";
import { createDialogDraft } from "../src/features/tokens/dialogModel";
import { compareAuthoring } from "../src/features/changelog/registry";
import {
  createNewTokenEdit,
  newTokenPreview,
  newTokenProperties,
  newTokenQuestions,
  newTokenSteps,
  newTokenValueKind,
  type NewTokenAnswers,
} from "../src/features/tokens/creationFlow";
import type { TaxonomyDocument } from "../src/features/taxonomy/model";
import { modeSetsAtom } from "../src/features/modes/state";
import { modeSetTokenTypes } from "../src/features/tokens/manualModeSets";
import { manualModeSourceAtom } from "../src/features/tokens/manualModeSetsState";

const store = createStore();
const before = store.get(authoringSnapshotAtom);
const taxonomy = before.taxonomy!;
const key = (id: string) =>
  taxonomy.categories.find((category) => category.id === id)!.key;
const keys = (
  tier: "primitive" | "semantic" | "component",
  type: "colors" | "spacing" | "size",
) =>
  newTokenQuestions(taxonomy, tier, type).map((question) =>
    key(question.category.id),
  );
const propertyId = (value: string) => {
  const category = taxonomy.categories.find((item) => item.key === "property")!;
  const match = taxonomy.terms.find(
    (item) => item.categoryId === category.id && item.value === value,
  );
  assert.ok(match, `Property has ${value}.`);
  return match.id;
};

// Questions follow scope, allowed tiers and the taxonomy's name order.
const rawColors = keys("primitive", "colors");
assert.ok(rawColors.includes("colorFamily"));
assert.ok(rawColors.includes("scaleIndex"));
assert.ok(
  !rawColors.includes("property"),
  "Property is asked on its own step.",
);
const purposeColors = keys("semantic", "colors");
for (const category of taxonomy.categories.filter(
  (item) =>
    item.scopes.includes("colors") &&
    item.allowedTokenTiers &&
    !item.allowedTokenTiers.includes("semantic"),
))
  assert.ok(
    !purposeColors.includes(category.key),
    `${category.name} is hidden for semantic tokens.`,
  );
assert.ok(
  !purposeColors.includes("structure"),
  "Structure does not apply to colors.",
);
assert.ok(keys("semantic", "spacing").includes("structure"));
const orderIndex = (id: string) => taxonomy.order.indexOf(id);
const rawIds = newTokenQuestions(taxonomy, "primitive", "colors").map(
  (question) => question.category.id,
);
assert.deepEqual(
  rawIds,
  [...rawIds].sort((a, b) => orderIndex(a) - orderIndex(b)),
);

// The property step offers Property terms by their token type and tier.
const semanticProperties = newTokenProperties(taxonomy, "semantic").map(
  (term) => term.value,
);
assert.ok(semanticProperties.includes("color"));
assert.ok(semanticProperties.includes("font-weight"));
assert.ok(
  !semanticProperties.includes("direction"),
  "Terms without a token type are not offered.",
);
assert.equal(
  newTokenValueKind(taxonomy, {
    tier: "primitive",
    property: propertyId("size"),
    terms: {},
  }),
  "dimension",
);

// A term's own scopes narrow where it is offered.
{
  const category = taxonomy.categories.find(
    (item) => item.key !== "property" && item.scopes.includes("size"),
  )!;
  const narrowed: TaxonomyDocument = {
    ...taxonomy,
    terms: taxonomy.terms.map((term) =>
      term.categoryId === category.id ? { ...term, scopes: ["colors"] } : term,
    ),
  };
  for (const tier of ["primitive", "semantic", "component"] as const)
    assert.ok(
      !newTokenQuestions(narrowed, tier, "size").some(
        (question) => question.category.id === category.id,
      ),
      `${category.name} terms scoped to colors are hidden for size.`,
    );
}

// A missing restriction allows every tier.
const structure = taxonomy.categories.find((item) => item.key === "structure")!;
const legacy: TaxonomyDocument = {
  ...taxonomy,
  categories: taxonomy.categories.map((category) => {
    if (category.id !== structure.id) return category;
    const rest = { ...category };
    delete rest.allowedTokenTiers;
    return rest;
  }),
};
assert.ok(
  newTokenQuestions(legacy, "primitive", "spacing").some(
    (question) => question.category.id === structure.id,
  ),
);

// Steps: tier, property, then the questions, mode sets and review.
assert.equal(newTokenSteps(taxonomy, { terms: {} }).length, 3);

// Primitive size asks which ordering to use, then only that category.
{
  const size: NewTokenAnswers = {
    tier: "primitive",
    property: propertyId("size"),
    terms: {},
  };
  const steps = newTokenSteps(taxonomy, size);
  const ordinal = steps.find((step) => step.kind === "ordinal");
  assert.ok(ordinal && ordinal.kind === "ordinal", "Size asks for an order.");
  assert.deepEqual(ordinal.categories.map((category) => category.key).sort(), [
    "number",
    "scaleIndex",
  ]);
  const scale = ordinal.categories.find((item) => item.key === "scaleIndex")!;
  const asked = newTokenSteps(taxonomy, { ...size, ordinal: scale.id })
    .filter((step) => step.kind === "category")
    .map((step) => step.kind === "category" && step.category.key);
  assert.ok(asked.includes("scaleIndex"));
  assert.ok(!asked.includes("number"), "Only the chosen order is asked.");
  assert.equal(steps.at(-2)?.kind, "modes");
}

const term = (categoryKey: string, value: string | number) => {
  const category = taxonomy.categories.find(
    (item) => item.key === categoryKey,
  )!;
  const match = taxonomy.terms.find(
    (item) => item.categoryId === category.id && item.value === value,
  );
  assert.ok(match, `${categoryKey} has ${value}.`);
  return [category.id, match.id] as const;
};
const scaleIndex = taxonomy.categories.find(
  (item) => item.key === "scaleIndex",
)!;
const answers: NewTokenAnswers = {
  tier: "primitive",
  property: propertyId("color"),
  ordinal: scaleIndex.id,
  terms: Object.fromEntries([
    term("colorFamily", "photoshop blue"),
    term("scaleIndex", 20),
  ]),
};
const preview = newTokenPreview(taxonomy, answers, []);
assert.deepEqual(preview.issues, []);
assert.ok(preview.name, "A name is generated.");
assert.deepEqual(
  newTokenPreview(taxonomy, { ...answers, terms: {} }, []).issues,
  ["Answer at least one question."],
);

// Answers outside the current questions are ignored.
const stray = newTokenPreview(
  taxonomy,
  { ...answers, terms: { ...answers.terms, [structure.id]: "x" } },
  [],
);
assert.equal(stray.name, preview.name);

// Duplicate names block creation.
const duplicate = newTokenPreview(taxonomy, answers, [
  { id: "existing", name: preview.name },
]);
assert.equal(duplicate.duplicate?.id, "existing");
assert.throws(
  () =>
    createNewTokenEdit(taxonomy, answers, {}, [
      { id: "existing", name: preview.name },
    ]),
  /already exists/,
);

// Creating needs edit mode.
assert.throws(
  () => store.set(createNewTokenAtom, { answers }),
  /Enter edit mode/,
);
store.set(enterEditModeAtom);
const existingNames = store.get(browserTokensAtom);
assert.ok(
  !existingNames.some((token) => token.name === preview.name),
  "The fixture name is unused.",
);
const id = store.set(createNewTokenAtom, { answers });
const edit = store.get(browserTokenEditsAtom)[id];
assert.equal(edit.authoring?.manual?.type, "colors");
assert.equal(edit.authoring?.manual?.targetId, undefined);
assert.equal(edit.authoring?.manual?.scope, undefined);

const created = store.get(browserTokensAtom).find((token) => token.id === id);
assert.ok(created, "The new draft is listed.");
assert.equal(created.name, preview.name);
assert.equal(created.status, "draft");
assert.equal(created.validationError, MISSING_VALUE_MESSAGE);

const working = store.get(authoringSnapshotAtom);
const restored: unknown = JSON.parse(JSON.stringify(working));
assertStoredSnapshot(restored);
assert.ok(
  JSON.stringify(compareAuthoring(before, working)).includes(id),
  "Changes lists the new token.",
);

// Changes lists tier restrictions as their own resettable field.
{
  const edited = structuredClone(before);
  assert.ok(edited.taxonomy);
  const category = edited.taxonomy.categories[0];
  category.allowedTokenTiers = ["primitive"];
  const field = compareAuthoring(before, edited)
    .groups.flatMap((group) => group.items)
    .flatMap((item) => item.fields)
    .find((entry) => entry.address?.path.at(-1) === "allowedTokenTiers");
  assert.ok(field, "Changes lists the tier restriction edit.");
  assert.equal(field.after, JSON.stringify(["primitive"]));
}

// Changes lists a term's token types and value kind.
{
  const edited = structuredClone(before);
  assert.ok(edited.taxonomy);
  const sizeTerm = edited.taxonomy.terms.find(
    (item) => item.id === propertyId("size"),
  )!;
  sizeTerm.valueKind = "number";
  sizeTerm.scopes = ["radius"];
  const paths = compareAuthoring(before, edited)
    .groups.flatMap((group) => group.items)
    .flatMap((item) => item.fields)
    .map((entry) => entry.address?.path.at(-1));
  assert.ok(paths.includes("valueKind"), "Changes lists the value kind.");
  assert.ok(paths.includes("scopes"), "Changes lists the term's token types.");
}

// The new color draft gets the color mode axes and accepts a value in the dialog.
const catalog = store.get(tokenDialogCatalogAtom);
if (catalog.status !== "ready") throw new Error(catalog.error);
const rows = catalog.rows.filter((row) => row.token.id === id);
assert.ok(rows.length > 1, "Color drafts vary by mode.");
const draft = createDialogDraft(rows[0].token, rows[0].context);
for (const row of rows)
  draft.assignments[row.context] = { kind: "literal", value: "#336699" };
store.set(saveTokenDialogAtom, { draft, expected: working });
const valued = store.get(browserTokensAtom).find((token) => token.id === id);
assert.equal(valued?.validationError, undefined);
assert.ok(valued?.value, "The saved value resolves.");

// Purpose-based drafts keep their real token type instead of a "structures" scope.
const purposeAnswers: NewTokenAnswers = {
  tier: "semantic",
  property: propertyId("gap"),
  terms: Object.fromEntries([term("structure", "list")]),
};
const purposeId = store.set(createNewTokenAtom, { answers: purposeAnswers });
const purposeManual = store.get(browserTokenEditsAtom)[purposeId].authoring
  ?.manual;
assert.equal(purposeManual?.scope, undefined);
assert.equal(purposeManual?.type, "spacing");
assert.equal(purposeManual?.unit, "px");
assert.deepEqual(newTokenPreview(taxonomy, purposeAnswers, []).issues, []);

// Chosen mode sets decide the rows: one set gives one row per mode, none gives one row.
{
  const modeSet = store.get(modeSetsAtom).find((set) => set.modes.length > 1)!;
  const question = newTokenQuestions(taxonomy, "semantic", "typography").find(
    (item) => item.terms.length > 1,
  )!;
  const weight = (index: number): NewTokenAnswers => ({
    tier: "semantic",
    property: propertyId("font-weight"),
    terms: { [question.category.id]: question.terms[index].id },
  });
  const rowCount = (tokenId: string) => {
    const current = store.get(tokenDialogCatalogAtom);
    if (current.status !== "ready") throw new Error(current.error);
    return current.rows.filter((row) => row.token.id === tokenId).length;
  };
  const varying = store.set(createNewTokenAtom, {
    answers: { ...weight(0), modeSetIds: [modeSet.id, modeSet.id] },
  });
  assert.deepEqual(
    store.get(browserTokenEditsAtom)[varying].authoring?.manual?.modeSetIds,
    [modeSet.id],
    "Repeated mode sets are stored once.",
  );
  assert.equal(rowCount(varying), modeSet.modes.length);
  assert.ok(
    modeSetTokenTypes(store.get(manualModeSourceAtom), modeSet.id).includes(
      "typography",
    ),
    "The mode set lists the token type that chose it.",
  );
  const single = store.set(createNewTokenAtom, {
    answers: { ...weight(1), modeSetIds: [] },
  });
  assert.equal(rowCount(single), 1);
}

// Cancelling the edit session discards the drafts.
store.set(cancelEditAtom);
assert.equal(store.get(browserTokenEditsAtom)[id], undefined);

console.log("Token creation flow checks passed.");
