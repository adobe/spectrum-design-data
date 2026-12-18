// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import { designSystemDefaults } from "../src/data/defaults";
import {
  changeGroupsAtom,
  resetAllChangeDataAtom,
} from "../src/features/changelog/state";
import {
  applyChangeResetPlanAtom,
  itemResetPlan,
} from "../src/features/changelog/resetPlans";
import { editModeAtom } from "../src/state/view/editMode";
import {
  cancelEditAtom,
  enterEditModeAtom,
} from "../src/features/edit-session/state";
import {
  foundationImpactSummaryAtom,
  tokenImpactSummaryAtom,
} from "../src/features/impact/state";
import { SIZE_DEFAULTS } from "../src/features/size/defaults";
import {
  generateSizeScale,
  sizeScaleIssues,
} from "../src/features/size/generate";
import { isSizeDocument } from "../src/features/size/model";
import {
  addSizeScaleAtom,
  generatedSizeAtom,
  isSizeScaleNameTaken,
  removeSizeScaleAtom,
  restoreSizeScaleAtom,
  sizeDocumentAtom,
  updateSizeScaleAtom,
} from "../src/features/size/state";
import { addScaleTypeAtom } from "../src/features/logic/scaleTypeLibrary";
import {
  deleteScaleTypeAtom,
  removeScaleTypeWithFallbackAtom,
  scaleTypeConsumersAtom,
} from "../src/features/logic/scaleTypeReferences";
import { ruleConsumersAtom } from "../src/features/logic/state";
import { createScaleType } from "../src/features/scales/scaleType";
import { browserTokensAtom } from "../src/features/tokens/browserState";
import { componentsDocumentAtom } from "../src/features/components/documentState";
import { SPACING_DEFAULTS } from "../src/features/spacing/defaults";
import { generateSpacingScale } from "../src/features/spacing/generate";

const global = SIZE_DEFAULTS.scales[0];

// Defaults come from the dataset JSON.
assert.deepEqual(SIZE_DEFAULTS, designSystemDefaults.system.foundations.size);
assert.deepEqual(
  {
    name: global.name,
    scaleTypeId: global.scaleTypeId,
    base: global.base,
    below: global.below,
    above: global.above,
    startStep: global.startStep,
    parameters: global.parameters,
  },
  {
    name: "size",
    scaleTypeId: "scale-type-spacing",
    base: undefined,
    below: 4,
    above: 13,
    startStep: undefined,
    parameters: {},
  },
);
assert.ok(isSizeDocument(SIZE_DEFAULTS));

// Generation: the main size scale matches spacing at neutral component size.
const values = generateSizeScale(global);
assert.equal(values.length, global.below + 1 + global.above);
assert.deepEqual(
  values.map((value) => value.value),
  [1, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 80, 96, 120, 144],
);
assert.deepEqual(
  values.map(({ value }) => value),
  generateSpacingScale(SPACING_DEFAULTS.scales[0]).map(({ value }) => value),
);
// Step names match spacing and design-data (20px is 350; 56px is 750).
assert.deepEqual(
  values.map(({ step }) => step),
  generateSpacingScale(SPACING_DEFAULTS.scales[0]).map(({ step }) => step),
);
assert.deepEqual(
  values.map(({ step }) => step),
  [
    25, 50, 75, 85, 100, 200, 300, 350, 400, 500, 600, 700, 750, 800, 900, 1000,
    1100, 1200,
  ],
);
assert.equal(
  values.find((value) => value.index === 0)!.name,
  `size-${global.name}-100`,
);
assert.equal(values.find((value) => value.index === 0)!.value, 8);
assert.equal(
  generateSizeScale(global, undefined, undefined, {
    "size.componentSize": 2,
  }).find((value) => value.step === 100)!.value,
  16,
);
assert.ok(
  values.every((value) => value.name.startsWith(`size-${global.name}-`)),
);
assert.deepEqual(sizeScaleIssues(values), []);

// Scale editing, naming, and deletion.
{
  const store = createStore();
  store.set(updateSizeScaleAtom, { id: global.id, patch: { base: 16 } });
  assert.equal(
    store.get(generatedSizeAtom)[0].values.find((value) => value.index === 0)!
      .value,
    16,
  );
  assert.ok(
    isSizeScaleNameTaken(
      store.get(sizeDocumentAtom),
      ` ${global.name} `,
      "other",
    ),
  );
  assert.ok(
    !isSizeScaleNameTaken(
      store.get(sizeDocumentAtom),
      global.name.toUpperCase(),
      global.id,
    ),
  );

  const defaultCount = SIZE_DEFAULTS.scales.length;
  const addedId = store.set(addSizeScaleAtom);
  assert.equal(store.get(sizeDocumentAtom).scales.length, defaultCount + 1);
  const added = store
    .get(sizeDocumentAtom)
    .scales.find((scale) => scale.id === addedId)!;
  assert.ok(
    store
      .get(browserTokensAtom)
      .some((token) => token.type === "size" && token.groupId === added.id),
  );

  store.set(removeSizeScaleAtom, added.id);
  assert.equal(store.get(sizeDocumentAtom).scales.length, defaultCount);
  store.set(restoreSizeScaleAtom, { scale: added, index: defaultCount });
  assert.equal(store.get(sizeDocumentAtom).scales.length, defaultCount + 1);
}

// Tokens: size tokens are published in the browser unless the scale is hidden.
{
  const store = createStore();
  store.set(componentsDocumentAtom, { schemaVersion: 2, components: [] });
  const sizeTokens = () =>
    store
      .get(browserTokensAtom)
      .filter((token) => token.type === "size" && token.groupId === global.id);
  assert.equal(sizeTokens().length, values.length);
  assert.ok(sizeTokens().every((token) => token.unit === "px"));
  store.set(updateSizeScaleAtom, {
    id: global.id,
    patch: { hideFromPublishing: true },
  });
  assert.equal(sizeTokens().length, 0);
}

// Change log, impact, and revert.
{
  const store = createStore();
  assert.equal(store.get(changeGroupsAtom).length, 0);
  store.set(editModeAtom, true);
  store.set(updateSizeScaleAtom, { id: global.id, patch: { base: 28 } });
  const foundations = store
    .get(changeGroupsAtom)
    .find((group) => group.id === "foundations")!;
  const item = foundations.items.find(
    (candidate) => candidate.sourceKind === "size-scale",
  )!;
  assert.deepEqual(
    item.fields.map((field) => field.key),
    ["Base"],
  );
  const sizeEdits = store
    .get(foundationImpactSummaryAtom)
    .categories.find((category) => category.category === "size")!;
  assert.equal(sizeEdits.affected.count, 1, "one authored parameter edited");
  const sizeTokens = store
    .get(tokenImpactSummaryAtom)
    .categories.find((category) => category.category === "size")!;
  assert.ok(
    sizeTokens.affected.count > 0 && sizeTokens.affected.count <= values.length,
  );
  assert.equal(
    store
      .get(foundationImpactSummaryAtom)
      .categories.find((category) => category.category === "spacing")!.affected
      .count,
    0,
  );
  store.set(applyChangeResetPlanAtom, itemResetPlan(item));
  assert.deepEqual(store.get(sizeDocumentAtom).scales, SIZE_DEFAULTS.scales);
  assert.equal(store.get(changeGroupsAtom).length, 0);

  store.set(addSizeScaleAtom);
  // The new scale's unique name reuses an existing Number term, so the Registry is unchanged.
  assert.deepEqual(
    store
      .get(changeGroupsAtom)
      .map((group) => group.id)
      .sort(),
    ["foundations", "tokens"],
  );
  store.set(resetAllChangeDataAtom);
  assert.equal(
    store.get(sizeDocumentAtom).scales.length,
    SIZE_DEFAULTS.scales.length,
  );
}

// Cancel in edit mode restores size.
{
  const store = createStore();
  store.set(enterEditModeAtom);
  store.set(updateSizeScaleAtom, { id: global.id, patch: { base: 30 } });
  store.set(cancelEditAtom);
  assert.equal(store.get(sizeDocumentAtom).scales[0].base, undefined);
}

// Formulas and rules: size scales are consumers; a formula in use cannot be deleted, and reverting an addition restores the shipped formula.
{
  const store = createStore();
  const initialValues = store.get(generatedSizeAtom)[0].values;
  assert.ok(
    store
      .get(ruleConsumersAtom)
      .some((consumer) => consumer.label === `Size › ${global.name}`),
  );
  const custom = { ...createScaleType("geometric"), name: "Custom grid" };
  store.set(addScaleTypeAtom, custom);
  store.set(updateSizeScaleAtom, {
    id: global.id,
    patch: { scaleTypeId: custom.id },
  });
  assert.deepEqual(
    store
      .get(scaleTypeConsumersAtom)
      .filter((consumer) => consumer.scaleTypeId === custom.id)
      .map((consumer) => consumer.label),
    [`Size › ${global.name}`],
  );
  assert.equal(
    store.set(deleteScaleTypeAtom, custom.id),
    null,
    "a formula in use cannot be deleted",
  );
  assert.ok(store.set(removeScaleTypeWithFallbackAtom, custom.id));
  assert.equal(
    store.get(sizeDocumentAtom).scales[0].scaleTypeId,
    global.scaleTypeId,
  );
  assert.equal(store.get(sizeDocumentAtom).scales[0].below, 4);
  const fallbackValues = store.get(generatedSizeAtom)[0].values;
  assert.ok(fallbackValues.every(({ value }) => value >= 0));
  assert.equal(fallbackValues.find(({ step }) => step === 100)!.value, 8);
  assert.deepEqual(fallbackValues, initialValues);
}

console.log(
  "size: generation, scale editing, tokens, change log, impact, cancel, and references passed",
);
