// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import { RADIUS_DEFAULTS } from "../src/features/radius/defaults";
import { generateRadiusScale } from "../src/features/radius/generate";
import {
  addRadiusScaleAtom,
  generatedRadiusAtom,
  radiusDocumentAtom,
  removeRadiusScaleAtom,
  restoreRadiusScaleAtom,
  updateRadiusScaleAtom,
  updateRadiusFormulaPartAtom,
} from "../src/features/radius/state";
import { scaleTypesAtom } from "../src/features/logic/scaleTypeLibrary";
import { dimensionIssues } from "../src/features/scales/issues";
import { buildDimensionComparisons } from "../src/features/scales/dimensionComparisons";
import { browserTokensAtom } from "../src/features/tokens/browserState";
import {
  browserTokenImpactRecordsAtom,
  savedBrowserConceptIdsAtom,
  savedBrowserTokensAtom,
} from "../src/features/tokens/browserSavedState";
import { browserTokenEditsAtom } from "../src/features/tokens/browserEdits";
import { modeSetsAtom } from "../src/features/modes/state";
import type { ModeSet } from "../src/features/modes/model";
import { resolveModeParameterValues } from "../src/features/modes/parameterResolution";
import {
  captureSnapshot,
  authoringSnapshotAtom,
  createDefaultSnapshot,
  assertStoredSnapshot,
  cancelEditAtom,
  enterEditModeAtom,
  saveEditAtom,
  restoreAuthoringSnapshotAtom,
} from "../src/features/edit-session/state";
import {
  AUTHORING_RECORD_VERSION,
  AUTHORING_STORAGE_KEY,
  readAuthoringRecord,
  writeAuthoringRecord,
} from "../src/features/edit-session/storage";
import { upgradeRadiusSnapshot } from "../src/features/edit-session/radiusUpgrade";
import { upgradeTshirtSnapshot } from "../src/features/edit-session/tshirtUpgrade";
import { editFoundationNameAtom } from "../src/features/taxonomy/sourceState";
import { taxonomyDocumentAtom } from "../src/features/taxonomy/state";
import { spacingDocumentAtom } from "../src/features/spacing/state";
import {
  generatedSizeAtom,
  sizeDocumentAtom,
} from "../src/features/size/state";
import {
  scaleTypeConsumers,
  deleteScaleTypeAtom,
} from "../src/features/logic/scaleTypeReferences";
import {
  ruleConsumers,
  reassignConsumers,
} from "../src/features/logic/consumers";
import { RADIUS_SCALE_TYPE_ID } from "../src/features/scales/scaleType";
import { changeGroupsAtom } from "../src/features/changelog/state";
import { dimensionFoundationParameters } from "../src/features/impact/sources/spacingFoundation";
import {
  buildDimensionArtifacts,
  captureDimensionSource,
  DIMENSION_PROFILE,
  validateDimensionBundle,
} from "../src/features/design-data/dimensionArtifacts";
import {
  projectBrowserTokens,
  resolveBrowserTokens,
  tokenValueText,
} from "../src/features/tokens/browserModel";
import { browserSourcesFromOutputs } from "../src/features/tokens/browserSources";
import { buildSpacingPrimitiveTable } from "../src/features/tokens/view/tokenPrimitiveAdapters";
import {
  defaultsAnalysisInput,
  projectAuthoringDataset,
} from "../src/features/design-data/projection";
import { designSystemDefaults } from "../src/data/defaults";
import { EMPTY_STRUCTURES } from "../src/features/structures/model";
import { createLegacyIdentitySnapshot } from "./fixtures/legacyIdentity";
import { inlineFixtureReferences } from "./fixtures/componentReferences";
import {
  decodeStructureSource,
  encodeStructureSource,
} from "../src/features/edit-session/structureSourceCodec";

const snapshot = inlineFixtureReferences(
  createDefaultSnapshot(),
  (target) =>
    target.kind === "semantic" ||
    (target.kind === "primitive" &&
      RADIUS_DEFAULTS.scales.some((scale) => scale.id === target.ownerId)),
);
snapshot.structures = structuredClone(EMPTY_STRUCTURES);
snapshot.components.components = snapshot.components.components.map(
  ({ editor, ...component }) => (void editor, component),
);
function radiusStore() {
  const store = createStore();
  store.set(restoreAuthoringSnapshotAtom, structuredClone(snapshot));
  return store;
}
const scale = RADIUS_DEFAULTS.scales[0];
const values = generateRadiusScale(scale);
assert.deepEqual(
  values.map((value) => value.value),
  [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
);
assert.deepEqual(
  values.map((value) => value.step),
  [50, 75, 100, 200, 300, 400, 500, 600, 700, 800],
);
assert.deepEqual(scale.parameters, {});
assert.equal(scale.base, undefined);
assert.equal(scale.bindings, undefined);
const zero = values.map((value, index) => ({
  ...value,
  raw: index,
  value: index,
}));
assert.deepEqual(dimensionIssues(zero, "non-negative").issues, []);
assert(
  dimensionIssues(zero).issues.includes("non-positive"),
  "other dimension domains still warn about zero",
);
const negative = [{ ...values[0], raw: -0.1, value: 0 }, ...values.slice(1)];
assert.equal(
  dimensionIssues(negative, "non-negative").variant,
  "negative",
  "negative raw radii are errors even if rounded to zero",
);
assert.equal(
  dimensionIssues([{ ...values[0], raw: NaN }], "non-negative").variant,
  "negative",
);
assert.equal(
  dimensionIssues([{ ...values[0], value: Infinity }], "non-negative").variant,
  "negative",
);
assert.equal(
  dimensionIssues([], "non-negative").variant,
  "negative",
  "missing Radius output is an explicit calculation error",
);
assert.equal(
  dimensionIssues([values[0], values[0]], "non-negative").variant,
  "informative",
);
const input = {
  scale,
  values,
  rules: snapshot.rules!,
  scaleTypes: snapshot.scaleTypes!,
  documents: { color: snapshot.colorSystem, typography: snapshot.typography },
  modeSets: snapshot.modeSets,
  current: {},
  valuePolicy: "non-negative" as const,
};
assert.equal(buildDimensionComparisons(input).range.settings.length, 1);
assert.throws(
  () => buildDimensionComparisons({ ...input, values: negative }),
  /non-negative/,
);
const bound = {
  ...scale,
  bindings: {
    base: {
      modeParameterId: "typography.textZoom",
      method: "linear" as const,
      points: [
        { at: -4, value: 8 },
        { at: 0, value: 10 },
        { at: 8, value: 14 },
      ],
    },
  },
};
assert.deepEqual(
  buildDimensionComparisons({ ...input, scale: bound }).parameterIds,
  ["typography.textZoom"],
);

const legacySeed = createLegacyIdentitySnapshot();
const removedOwners = new Set([
  ...legacySeed.radius!.scales.map((source) => source.id),
  ...legacySeed.spacing!.scales.slice(1).map((source) => source.id),
]);
const legacy = inlineFixtureReferences(
  legacySeed,
  (target) => target.kind === "semantic" || removedOwners.has(target.ownerId),
);
legacy.structures = structuredClone(EMPTY_STRUCTURES);
legacy.components.components = legacy.components.components.map(
  ({ editor, ...component }) => (void editor, component),
);
delete legacy.radius;
legacy.scaleTypes = legacy.scaleTypes!.filter(
  (formula) => formula.id !== RADIUS_SCALE_TYPE_ID,
);
legacy.taxonomy!.categories.forEach((category) => {
  category.scopes = category.scopes.filter((scope) => scope !== "radius");
});
legacy.taxonomy!.terms = legacy.taxonomy!.terms.filter(
  (term) => term.value !== "radius",
);
legacy.spacing!.scales = legacy.spacing!.scales.slice(0, 1);
legacy.spacing!.scales[0].base = 9;
legacy.taxonomy!.terms.find(
  (term) => term.id === scale.nameRef!.termId,
)!.value = "My shared scale";
const original = structuredClone(legacy);
const upgraded = upgradeRadiusSnapshot(legacy);
assertStoredSnapshot(upgraded);
assert.deepEqual(legacy, original, "upgrade never mutates its input");
assert.deepEqual(
  upgraded.spacing,
  legacy.spacing,
  "older spacing examples are not merged",
);
assert.equal(upgraded.radius!.scales[0].name, "My shared scale");
assert.deepEqual(
  upgradeRadiusSnapshot(upgraded),
  upgraded,
  "migration is idempotent",
);
assert.equal(upgraded.radius!.scales[0].nameRef!.termId, scale.nameRef!.termId);
const conflict = structuredClone(legacy);
conflict.taxonomy!.terms = conflict.taxonomy!.terms.filter(
  (term) => term.id !== scale.nameRef!.termId,
);
conflict.taxonomy!.terms[0].value = "corner radius";
assert.throws(() => upgradeRadiusSnapshot(conflict), /different identity/);
assert.throws(
  () => assertStoredSnapshot(legacy),
  /incomplete/,
  "current-format snapshots cannot silently omit Radius",
);

const memory = new Map<string, string>();
const priorWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
let failWrites = false;
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    localStorage: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (failWrites) throw new Error("Storage denied");
        memory.set(key, value);
      },
    },
  },
});
try {
  const record = {
    version: 1 as const,
    working: legacy,
    saved: {
      ...legacy,
      spacing: {
        ...legacy.spacing!,
        scales: [{ ...legacy.spacing!.scales[0], base: 8 }],
      },
    },
    isEditing: true,
    attachments: {},
    savedAttachments: {},
  };
  const upgradeRecord = (value: unknown, version: number) => {
    assert.equal(version, record.version, "This fixture upgrades a v1 record.");
    return upgradeTshirtSnapshot(value, record.version);
  };
  memory.set(AUTHORING_STORAGE_KEY, JSON.stringify(record));
  const migrated = readAuthoringRecord(assertStoredSnapshot, upgradeRecord)!;
  assert.equal(migrated.version, AUTHORING_RECORD_VERSION);
  assert.equal(migrated.working.spacing!.scales[0].base, 9);
  assert.equal(migrated.saved.spacing!.scales[0].base, 8);
  assert.equal(
    memory.get(AUTHORING_STORAGE_KEY),
    JSON.stringify(record),
    "reading/upgrading does not write before all record checks",
  );
  failWrites = true;
  assert.throws(() => writeAuthoringRecord(migrated), /Storage denied/);
  assert.equal(memory.get(AUTHORING_STORAGE_KEY), JSON.stringify(record));
  failWrites = false;
  writeAuthoringRecord(migrated);
  assert.deepEqual(
    readAuthoringRecord(assertStoredSnapshot, upgradeRecord),
    {
      ...migrated,
      working: decodeStructureSource(encodeStructureSource(migrated.working)),
      saved: decodeStructureSource(encodeStructureSource(migrated.saved)),
    },
    "Portable storage normalizes the legacy empty Structures independently.",
  );

  const store = radiusStore();
  const radiusConcepts = new Set(
    store
      .get(browserTokensAtom)
      .filter((token) => token.type === "radius")
      .map((token) => token.id),
  );
  const sizingAxis = store
    .get(modeSetsAtom)
    .find((set) => set.authoringCapabilities?.includes("size.componentSize"))!;
  assert.ok(sizingAxis);
  assert.equal(store.get(generatedRadiusAtom).length, 1);
  assert.equal(
    store.get(browserTokensAtom).filter((token) => token.type === "radius")
      .length,
    10,
  );
  assert.equal(
    store
      .get(browserTokenImpactRecordsAtom)
      .filter((token) => token.category === "radius").length,
    10,
  );
  assert.equal(
    store
      .get(browserTokenImpactRecordsAtom)
      .filter((token) => token.category === "radius")
      .flatMap((token) => token.modeValues).length,
    10 * sizingAxis.modes.length,
    "Radius rows retain every owned component-size context.",
  );
  assert.deepEqual(
    new Set(
      [...store.get(savedBrowserConceptIdsAtom)].filter((id) =>
        radiusConcepts.has(id),
      ),
    ),
    radiusConcepts,
    "Saved radius concepts use their published identities, not source prefixes.",
  );
  assert.equal(
    dimensionFoundationParameters(
      "radius",
      RADIUS_DEFAULTS,
      store.get(radiusDocumentAtom),
    ).filter((record) => record.edited).length,
    0,
  );
  const scoped = radiusStore();
  const combinations = scoped.get(savedBrowserTokensAtom);
  const primitive = combinations[0].tokens.find(
    (token) => token.type === "radius",
  )!;
  const baselineModeCount = scoped
    .get(browserTokenImpactRecordsAtom)
    .find((token) => token.tokenId === primitive.id)!.modeValues.length;
  const scopedEdits = scoped.get(browserTokenEditsAtom);
  scoped.set(browserTokenEditsAtom, {
    ...scopedEdits,
    [primitive.id]: {
      ...scopedEdits[primitive.id],
      values: Object.fromEntries(
        combinations
          .slice(0, 2)
          .map(({ modeKey }) => [
            modeKey,
            { value: primitive.value, baseline: primitive.value },
          ]),
      ),
    },
  });
  assert.equal(
    scoped
      .get(browserTokenImpactRecordsAtom)
      .find((token) => token.tokenId === primitive.id)!.modeValues.length,
    baselineModeCount + 2,
    "Two equal-valued explicit assignments retain their full contexts alongside the owned baseline.",
  );
  scoped.set(browserTokenEditsAtom, scopedEdits);
  const sets = scoped.get(modeSetsAtom);
  const textAxis = sets.find((set) => set.key === "textScaling")!;
  scoped.set(
    modeSetsAtom,
    sets.map(
      (set): ModeSet => ({
        ...set,
        authoringCapabilities:
          set.id === textAxis.id
            ? ["typography.textZoom"]
            : (set.authoringCapabilities ?? []).filter(
                (capability) => capability !== "typography.textZoom",
              ),
      }),
    ),
  );
  scoped.set(radiusDocumentAtom, {
    ...RADIUS_DEFAULTS,
    scales: [
      {
        ...bound,
        bindings: {
          base: {
            ...bound.bindings.base,
            points: [
              { at: -4, value: 4 },
              { at: 8, value: 4 },
            ],
          },
        },
      },
    ],
  });
  const boundCounts = scoped
    .get(browserTokenImpactRecordsAtom)
    .filter((token) => token.category === "radius");
  assert.equal(
    boundCounts.flatMap((token) => token.modeValues).length,
    10 * textAxis.modes.length * sizingAxis.modes.length,
    "bindings count only owner-axis identities, even when outputs are equal",
  );
  assert(
    boundCounts.every((token) =>
      token.modeValues.every((value) => !value.changed),
    ),
    "equal-value bindings add scoped identities without inventing changes",
  );
  const broken = radiusStore();
  const beforeInvalid = broken.get(authoringSnapshotAtom);
  const invalidScale = { ...scale, base: 0 };
  assert.throws(
    () =>
      broken.set(radiusDocumentAtom, {
        ...RADIUS_DEFAULTS,
        scales: [invalidScale],
      }),
    /Invalid generated radius/,
  );
  assert.deepEqual(broken.get(authoringSnapshotAtom), beforeInvalid);
  const invalidOutput = [
    { scale: invalidScale, values: generateRadiusScale(invalidScale) },
  ];
  const invalidSources = browserSourcesFromOutputs(
    [],
    [],
    [],
    [],
    undefined,
    {
      document: snapshot.colorSystem,
      registry: snapshot.taxonomy!,
      rules: snapshot.rules,
    },
    invalidOutput,
  );
  const invalidToken = projectBrowserTokens(
    resolveBrowserTokens(invalidSources, {}, "[]"),
    snapshot.taxonomy!,
  )[0];
  assert.match(tokenValueText(invalidToken), /Unavailable radius/);
  assert(
    invalidToken.projection!.issues.some((issue) =>
      issue.includes("non-negative"),
    ),
  );
  const table = buildSpacingPrimitiveTable(invalidOutput, "radius");
  assert.match(table.groups[0].rows[0].cells.value.text, /Unavailable radius/);
  const sharedFormula = radiusStore();
  sharedFormula.set(radiusDocumentAtom, {
    ...RADIUS_DEFAULTS,
    scales: [{ ...bound, base: 10, parameters: { step: 4 } }],
  });
  sharedFormula.set(addRadiusScaleAtom);
  sharedFormula.set(sizeDocumentAtom, {
    ...sharedFormula.get(sizeDocumentAtom),
    scales: sharedFormula.get(sizeDocumentAtom).scales.map((scale) => {
      const inherited = {
        ...scale,
        scaleTypeId: RADIUS_SCALE_TYPE_ID,
        parameters: {},
        startStep: 0,
      };
      delete inherited.base;
      delete inherited.bindings;
      return inherited;
    }),
  });
  const beforeSharedEdit = captureSnapshot(sharedFormula.get);
  sharedFormula.set(enterEditModeAtom);
  sharedFormula.set(updateRadiusFormulaPartAtom, {
    scaleId: scale.id,
    parameterId: "base",
    value: 12,
  });
  assert(
    sharedFormula
      .get(radiusDocumentAtom)
      .scales.every((scale) => scale.base === undefined),
    "editing the shared base clears that part's Radius overrides, rather than creating new ones",
  );
  assert.deepEqual(
    sharedFormula
      .get(radiusDocumentAtom)
      .scales.find((item) => item.id === scale.id)!.bindings!.base.points,
    [
      { at: -4, value: 8 },
      { at: 0, value: 12 },
      { at: 8, value: 14 },
    ],
    "binding connections survive with the edited neutral point",
  );
  assert.equal(
    sharedFormula
      .get(generatedSizeAtom)[0]
      .values.find((value) => value.index === 0)!.value,
    12,
    "other foundations inheriting the selected formula see the shared edit",
  );
  sharedFormula.set(updateRadiusFormulaPartAtom, {
    scaleId: scale.id,
    parameterId: "step",
    value: 3,
  });
  assert(
    sharedFormula
      .get(radiusDocumentAtom)
      .scales.every((scale) => Object.keys(scale.parameters).length === 0),
  );
  assert.deepEqual(
    sharedFormula
      .get(radiusDocumentAtom)
      .scales.map((scale) => [scale.id, scale.nameRef]),
    beforeSharedEdit.radius!.scales.map((scale) => [scale.id, scale.nameRef]),
  );
  assert.throws(
    () =>
      sharedFormula.set(updateRadiusFormulaPartAtom, {
        scaleId: scale.id,
        parameterId: "step",
        value: NaN,
      }),
    /finite/,
  );
  assert.throws(
    () =>
      sharedFormula.set(updateRadiusFormulaPartAtom, {
        scaleId: scale.id,
        parameterId: "missing",
        value: 3,
      }),
    /no longer available/,
  );
  sharedFormula.set(cancelEditAtom);
  assert.deepEqual(
    captureSnapshot(sharedFormula.get),
    beforeSharedEdit,
    "Cancel restores both the formula and pre-existing Radius overrides",
  );
  sharedFormula.set(
    scaleTypesAtom,
    sharedFormula
      .get(scaleTypesAtom)
      .map((formula) =>
        formula.id === RADIUS_SCALE_TYPE_ID
          ? { ...formula, locked: true }
          : formula,
      ),
  );
  const lockedSnapshot = captureSnapshot(sharedFormula.get);
  assert.throws(
    () =>
      sharedFormula.set(updateRadiusFormulaPartAtom, {
        scaleId: scale.id,
        parameterId: "base",
        value: 12,
      }),
    /read-only/,
  );
  assert.deepEqual(
    captureSnapshot(sharedFormula.get),
    lockedSnapshot,
    "locked formula edits cannot create partial changes",
  );
  store.set(enterEditModeAtom);
  store.set(updateRadiusScaleAtom, { id: scale.id, patch: { base: 12 } });
  assert.equal(
    store.get(generatedRadiusAtom)[0].values.find((value) => value.index === 0)!
      .value,
    12,
  );
  assert(
    store
      .get(changeGroupsAtom)
      .flatMap((group) => group.items)
      .some((item) => item.sourceKind === "radius-scale"),
  );
  store.set(saveEditAtom);
  store.set(updateRadiusScaleAtom, { id: scale.id, patch: { base: 16 } });
  store.set(cancelEditAtom);
  assert.equal(store.get(radiusDocumentAtom).scales[0].base, 12);
  store.set(enterEditModeAtom);
  const ids = store
    .get(browserTokensAtom)
    .filter((token) => token.type === "radius")
    .map((token) => token.id);
  store.set(editFoundationNameAtom, {
    id: `radius:${scale.id}`,
    value: "Shared layout",
  });
  assert.equal(
    store.get(radiusDocumentAtom).scales[0].name,
    scale.name,
    "dimension scale names come from their classification, not typed text",
  );
  assert.equal(
    store.get(spacingDocumentAtom).scales[0].name,
    designSystemDefaults.system.foundations.spacing.scales[0].name,
    "each foundation's scale has its own name term",
  );
  assert.equal(
    store.get(sizeDocumentAtom).scales[0].name,
    designSystemDefaults.system.foundations.size.scales[0].name,
  );
  assert.equal(
    store.get(radiusDocumentAtom).scales[0].nameRef!.termId,
    scale.nameRef!.termId,
  );
  assert.deepEqual(
    store
      .get(browserTokensAtom)
      .filter((token) => token.type === "radius")
      .map((token) => token.id),
    ids,
  );
  assert.equal(
    store
      .get(taxonomyDocumentAtom)
      .terms.find((term) => term.id === scale.nameRef!.termId)!.categoryId,
    scale.nameRef!.categoryId,
  );
  store.set(removeRadiusScaleAtom, scale.id);
  assert.equal(store.get(radiusDocumentAtom).scales.length, 1);
  const addedId = store.set(addRadiusScaleAtom);
  const added = store
    .get(radiusDocumentAtom)
    .scales.find((scale) => scale.id === addedId)!;
  store.set(removeRadiusScaleAtom, addedId);
  store.set(restoreRadiusScaleAtom, { scale: added, index: 1 });
  assert.equal(store.get(radiusDocumentAtom).scales[1].id, addedId);
  store.set(updateRadiusScaleAtom, {
    id: addedId,
    patch: { hideFromPublishing: true },
  });
  assert.equal(store.get(generatedRadiusAtom).length, 2);
  assert.equal(
    store.get(browserTokensAtom).filter((token) => token.type === "radius")
      .length,
    10,
  );
  assert.equal(store.set(deleteScaleTypeAtom, RADIUS_SCALE_TYPE_ID), null);
  assertStoredSnapshot(captureSnapshot(store.get));
} finally {
  if (priorWindow) Object.defineProperty(globalThis, "window", priorWindow);
  else Reflect.deleteProperty(globalThis, "window");
}
const consumers = ruleConsumers({
  typography: snapshot.typography,
  spacing: snapshot.spacing!,
  size: snapshot.size,
  radius: snapshot.radius,
});
const radiusConsumer = consumers.find(
  (consumer) => consumer.slot.foundation === "radius",
)!;
assert(radiusConsumer);
assert.equal(
  reassignConsumers(
    {
      typography: snapshot.typography,
      spacing: snapshot.spacing!,
      radius: snapshot.radius,
    },
    [radiusConsumer],
    "another-rule",
  ).radius!.scales[0].roundingRuleId,
  "another-rule",
);
assert(
  scaleTypeConsumers(
    snapshot.spacing!,
    snapshot.size,
    snapshot.typography,
    snapshot.radius,
  ).some((consumer) => consumer.id === `radius/${scale.id}`),
);
const bundle = await buildDimensionArtifacts(captureDimensionSource(snapshot));
assert.equal(bundle.profileId, DIMENSION_PROFILE);
const radiusAxis = snapshot.modeSets.find((set) =>
  set.authoringCapabilities?.includes("size.componentSize"),
)!;
const radiusLineage = bundle.lineage.filter((row) => row.domain === "radius");
assert.deepEqual(
  radiusLineage
    .filter((row) => row.step === 800)
    .map((row) => row.generatedValue)
    .sort((a, b) => a - b),
  [11, 14],
  "the 800 step follows the formula in every mode, scaled by the larger platform",
);
assert.equal(
  radiusLineage.length,
  values.length * radiusAxis.modes.length,
  "Radius emits exactly its owned Scale contexts, not unrelated Cartesian samples.",
);
for (const mode of radiusAxis.modes) {
  const selected = snapshot.modeSets.map((set) =>
    set.id === radiusAxis.id
      ? mode
      : set.modes.find((mode) => mode.id === set.defaultModeId)!,
  );
  const expected = generateRadiusScale(
    scale,
    snapshot.rules,
    snapshot.scaleTypes,
    resolveModeParameterValues(
      {
        color: snapshot.colorSystem,
        typography: snapshot.typography,
        componentSizing: snapshot.componentSizing,
      },
      selected,
      undefined,
      { modeSets: snapshot.modeSets },
    ),
  );
  const rows = radiusLineage.filter(
    (row) => row.selection[radiusAxis.id] === mode.id,
  );
  assert.deepEqual(
    [...rows]
      .sort((left, right) => left.step - right.step)
      .map((row) => [row.step, row.generatedValue]),
    expected.map((row) => [row.step, row.value]),
    "Every owned context retains the shared generator's steps and values.",
  );
  assert.ok(
    rows.every((row) =>
      snapshot.modeSets.every(
        (set) =>
          set.id === radiusAxis.id ||
          row.selection[set.id] === set.defaultModeId,
      ),
    ),
  );
}
assert.deepEqual(await validateDimensionBundle(bundle), bundle);
const invalid = structuredClone(snapshot);
invalid.radius!.scales[0].base = 0;
await assert.rejects(
  buildDimensionArtifacts(captureDimensionSource(invalid)),
  /Invalid generated radius/,
);
const invalidDataset = structuredClone(designSystemDefaults);
invalidDataset.system.structures = structuredClone(EMPTY_STRUCTURES);
invalidDataset.system.foundations.radius.scales[0].base = 0;
const invalidProjection = projectAuthoringDataset(
  invalidDataset,
  defaultsAnalysisInput().source,
);
assert(
  invalidProjection.errors.some((error) =>
    error.includes("Invalid Radius scale"),
  ),
);
assert.equal(
  invalidProjection.inventoryStatus,
  "partial",
  "invalid radii cannot appear as complete native output",
);
console.log(
  "Radius defaults, validation, migration, storage, identity, lifecycle, consumers, accounting and artifacts passed.",
);
