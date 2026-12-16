// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import { TYPOGRAPHY_DEFAULTS } from "../src/features/typography/defaults";
import { TEXT_ZOOM_MAX, TEXT_ZOOM_MIN } from "../src/features/typography/model";
import { textZoomMultiplier } from "../src/features/typography/typeScale";
import { SCALE_TYPE_DEFAULTS } from "../src/features/scales/scaleType";
import { ICONS_DEFAULTS } from "../src/features/icons/defaults";
import {
  WORKFLOW_ICON_SCALE_ID,
  iconTextLineHeight,
  isIconScale,
  isIconsDocument,
  publishedIconScales,
  type IconScale,
  type IconsDocument,
} from "../src/features/icons/model";
import {
  MISSING_ICON_LINE_HEIGHT,
  explainIconScale,
  explainLineHeightIconScale,
  generateIconScale,
  iconScaleRange,
  iconTokenScales,
  iconsGenerationIssues,
  workflowIconSizes,
} from "../src/features/icons/generate";
import {
  splitTypographyIconography,
  upgradeIconsSnapshot,
} from "../src/features/icons/upgrade";
import {
  addIconScaleAtom,
  generatedIconsAtom,
  iconsDocumentAtom,
  patchIconScale,
  removeIconScaleAtom,
  restoreIconScaleAtom,
  updateIconScaleAtom,
  updateIconsSettingsAtom,
} from "../src/features/icons/state";
import { buildIconScaleComparisons } from "../src/features/icons/comparisons";
import {
  SPECTRUM_ICON_OPTIONS,
  filterSpectrumIcons,
  spectrumIconLabel,
} from "../src/features/icons/iconSearch";
import {
  addLineHeightAtom,
  lineHeightConsumers,
  removeLineHeightAtom,
  restoreLineHeightAtom,
  typographyDocumentAtom,
} from "../src/features/typography/state";
import {
  createDefaultSnapshot,
  enterEditModeAtom,
} from "../src/features/edit-session/state";
import { browserTokensAtom } from "../src/features/tokens/browserState";
import { typographyTokenGroups } from "../src/features/typography/typographyTokens";

const near = (actual: number, expected: number, message?: string) =>
  assert.ok(
    Math.abs(actual - expected) < 1e-6,
    message ?? `${actual} ≈ ${expected}`,
  );
const workflow = ICONS_DEFAULTS.scales.find(
  (scale) => scale.id === WORKFLOW_ICON_SCALE_ID,
)!;
const withWorkflow = (patch: Parameters<typeof patchIconScale>[1]) => ({
  ...ICONS_DEFAULTS,
  scales: [patchIconScale(workflow, patch)],
});

// Shipped defaults are valid and Workflow keeps the line height alignment it had under Typography.
assert.ok(isIconsDocument(ICONS_DEFAULTS));
assert.equal(workflow.source, "line-height");
assert.equal(workflow.lineHeightId, "component");
for (let zoom = TEXT_ZOOM_MIN; zoom <= TEXT_ZOOM_MAX; zoom++)
  assert.equal(
    workflowIconSizes(ICONS_DEFAULTS, TYPOGRAPHY_DEFAULTS, zoom).length,
    TYPOGRAPHY_DEFAULTS.smallSizes + TYPOGRAPHY_DEFAULTS.largeSizes + 1,
    "Workflow publishes one icon size per type step",
  );

// Document rules.
assert.ok(
  !isIconsDocument({ ...ICONS_DEFAULTS, scales: [] }),
  "Workflow is required",
);
assert.ok(
  !isIconsDocument({
    ...ICONS_DEFAULTS,
    scales: [
      workflow,
      { ...workflow, id: "other", name: workflow.name.toUpperCase() },
    ],
  }),
  "scale names are unique ignoring case",
);
assert.ok(
  !isIconsDocument({
    ...ICONS_DEFAULTS,
    scales: [{ ...workflow, roundingRuleId: "another-rule" }],
  }),
  "every scale uses the document rounding rule",
);
assert.ok(
  !isIconsDocument({
    ...ICONS_DEFAULTS,
    scales: [{ ...workflow, lineHeightId: undefined }],
  }),
  "line height scales name a line height",
);
assert.ok(
  !isIconsDocument({ ...ICONS_DEFAULTS, minIconSize: 40, maxIconSize: 20 }),
);

// Changing the size source starts from that source's own settings.
const followed = patchIconScale(workflow, {
  source: "follow-typography",
  base: 20,
});
assert.equal(followed.lineHeightId, undefined);
assert.equal(followed.base, 20);
assert.ok(isIconsDocument({ ...ICONS_DEFAULTS, scales: [followed] }));
const geometric = SCALE_TYPE_DEFAULTS[1];
const formula = patchIconScale(followed, {
  source: "formula",
  scaleTypeId: geometric.id,
});
assert.equal(formula.scaleTypeId, geometric.id);
assert.deepEqual(formula.parameters, {}, "a new formula drops old parameters");
assert.equal(
  patchIconScale(formula, { source: "line-height" }, "body").lineHeightId,
  "body",
  "switching to Line height picks the fallback line height",
);
assert.equal(
  patchIconScale(formula, { below: -3, above: 2 }).below,
  0,
  "ranges are clamped",
);

// Generation for each size source.
// View mode's "How it works" reproduces each formula scale's raw sizes; Line height scales have no formula.
assert.equal(
  explainIconScale(ICONS_DEFAULTS, workflow, TYPOGRAPHY_DEFAULTS),
  null,
);
for (const scale of [followed, formula, { ...followed, startStep: 1 }])
  for (const zoom of [TEXT_ZOOM_MIN, 0, TEXT_ZOOM_MAX]) {
    const explanation = explainIconScale(
      ICONS_DEFAULTS,
      scale,
      TYPOGRAPHY_DEFAULTS,
      zoom,
    )!;
    for (const value of generateIconScale(
      ICONS_DEFAULTS,
      scale,
      TYPOGRAPHY_DEFAULTS,
      zoom,
    ))
      near(
        explanation.rawAt(value.index + (scale.startStep ?? 0)),
        value.raw,
        `${scale.source} step ${value.step} at zoom ${zoom}`,
      );
  }
// Line height scales explain both steps: the type scale's font size, then font size × multiplier.
for (const scale of [followed, formula])
  assert.equal(
    explainLineHeightIconScale(ICONS_DEFAULTS, scale, TYPOGRAPHY_DEFAULTS),
    null,
  );
for (const zoom of [TEXT_ZOOM_MIN, 0, TEXT_ZOOM_MAX]) {
  const explanation = explainLineHeightIconScale(
    ICONS_DEFAULTS,
    workflow,
    TYPOGRAPHY_DEFAULTS,
    zoom,
  )!;
  const generated = generateIconScale(
    ICONS_DEFAULTS,
    workflow,
    TYPOGRAPHY_DEFAULTS,
    zoom,
  );
  assert.equal(explanation.steps.length, generated.length);
  for (const value of generated) {
    const step = explanation.steps.find((item) => item.index === value.index)!;
    assert.equal(step.value, value.value, `step ${value.step} at zoom ${zoom}`);
    near(step.product, step.fontSize * step.multiplier);
    near(
      explanation.typeScale.rawAt(step.index),
      step.fontSizeRaw,
      `font size at step ${value.step}, zoom ${zoom}`,
    );
  }
}
{
  const fixed = {
    ...TYPOGRAPHY_DEFAULTS,
    lineHeights: TYPOGRAPHY_DEFAULTS.lineHeights.map((card) =>
      card.id === workflow.lineHeightId
        ? { ...card, isAdaptive: false, defaultValue: 2 }
        : card,
    ),
  };
  const before = explainLineHeightIconScale(
    ICONS_DEFAULTS,
    workflow,
    TYPOGRAPHY_DEFAULTS,
  )!;
  const after = explainLineHeightIconScale(ICONS_DEFAULTS, workflow, fixed)!;
  assert.deepEqual(after.multiplier, { kind: "fixed", value: 2 });
  assert.ok(after.steps.every((step) => step.multiplier === 2));
  assert.notDeepEqual(
    after.steps.map((step) => step.product),
    before.steps.map((step) => step.product),
    "a line height change reaches the explanation",
  );
  assert.deepEqual(
    after.steps.map((step) => step.value),
    generateIconScale(ICONS_DEFAULTS, workflow, fixed).map(
      (value) => value.value,
    ),
    "the explanation agrees with the generated sizes",
  );
}
for (let zoom = TEXT_ZOOM_MIN; zoom <= TEXT_ZOOM_MAX; zoom++) {
  const small = generateIconScale(
    ICONS_DEFAULTS,
    patchIconScale(workflow, { source: "follow-typography", base: 16 }),
    TYPOGRAPHY_DEFAULTS,
    zoom,
  );
  const large = generateIconScale(
    ICONS_DEFAULTS,
    patchIconScale(workflow, { source: "follow-typography", base: 32 }),
    TYPOGRAPHY_DEFAULTS,
    zoom,
  );
  near(
    large.find((value) => value.index === 0)!.raw /
      small.find((value) => value.index === 0)!.raw,
    2,
    "Follow Typography scales its base with the type scale",
  );
}
const custom: IconScale = {
  ...patchIconScale(workflow, {
    source: "formula",
    scaleTypeId: geometric.id,
    base: 20,
    parameters: { ratio: 1.5 },
  }),
  id: "custom",
  name: "Large",
  below: 2,
  above: 3,
};
const customDocument: IconsDocument = {
  ...ICONS_DEFAULTS,
  scales: [workflow, custom],
};
assert.ok(isIconsDocument(customDocument));
assert.deepEqual(iconScaleRange(custom, TYPOGRAPHY_DEFAULTS), {
  below: 2,
  above: 3,
});
assert.deepEqual(iconScaleRange(workflow, TYPOGRAPHY_DEFAULTS), {
  below: TYPOGRAPHY_DEFAULTS.smallSizes,
  above: TYPOGRAPHY_DEFAULTS.largeSizes,
});
for (const zoom of [TEXT_ZOOM_MIN, 0, TEXT_ZOOM_MAX]) {
  const values = generateIconScale(
    customDocument,
    custom,
    TYPOGRAPHY_DEFAULTS,
    zoom,
  );
  assert.equal(values.length, 6);
  near(
    values.find((value) => value.index === 0)!.raw /
      textZoomMultiplier(TYPOGRAPHY_DEFAULTS, zoom),
    20,
    "Formula scales follow Typography text zoom",
  );
  assert.ok(
    values.every(
      (value, index) => index === 0 || value.raw > values[index - 1].raw,
    ),
  );
}
const clamped = generateIconScale(
  { ...customDocument, minIconSize: 18, maxIconSize: 24 },
  custom,
  TYPOGRAPHY_DEFAULTS,
  0,
);
assert.ok(clamped.every((value) => value.value >= 18 && value.value <= 24));

// Formula scales can opt in to component size; other sources drop the option.
const desktop = generateIconScale(customDocument, custom, TYPOGRAPHY_DEFAULTS);
const mobileModes = { modeValues: { "size.componentSize": 1.25 } };
assert.deepEqual(
  generateIconScale(
    customDocument,
    custom,
    TYPOGRAPHY_DEFAULTS,
    undefined,
    mobileModes,
  ),
  desktop,
  "Component size is ignored unless the scale follows it",
);
const sized: IconScale = patchIconScale(custom, {
  componentSizeScaling: true,
});
const sizedDocument = { ...customDocument, maxIconSize: 1000 };
const mobile = generateIconScale(
  sizedDocument,
  sized,
  TYPOGRAPHY_DEFAULTS,
  undefined,
  mobileModes,
);
desktop.forEach((value, index) =>
  near(mobile[index].raw, value.raw * 1.25, "Raw sizes follow component size"),
);
near(
  explainIconScale(
    sizedDocument,
    sized,
    TYPOGRAPHY_DEFAULTS,
    undefined,
    mobileModes,
  )!.rawAt(0),
  mobile.find((value) => value.index === 0)!.raw,
  "How it works uses the same multiplier",
);
assert.ok(isIconScale(sized));
assert.ok(!isIconScale({ ...workflow, componentSizeScaling: true }));
assert.equal(
  patchIconScale(sized, { source: "follow-typography" }).componentSizeScaling,
  undefined,
);

// Only scales with a Registry name that are not hidden publish Icons tokens.
const nameRef = { categoryId: "category", termId: "term" };
assert.ok(isIconScale({ ...custom, nameRef }));
assert.ok(!isIconScale({ ...custom, nameRef: { categoryId: 1 } }));
assert.deepEqual(
  publishedIconScales({
    ...customDocument,
    scales: [
      workflow,
      { ...custom, nameRef },
      { ...custom, id: "hidden", nameRef, hideFromPublishing: true },
    ],
  }).map((scale) => scale.id),
  [WORKFLOW_ICON_SCALE_ID, "custom"],
  "every named scale publishes, whatever its size source",
);

// The UI scale moved from Size: a named Formula scale that follows component size and text zoom.
const ui = ICONS_DEFAULTS.scales.find(
  (scale) => scale.name === "ui-icon size",
)!;
assert.ok(ui?.nameRef && ui.source === "formula" && ui.componentSizeScaling);
const uiSizes = (
  modeValues: Record<string, number> = {},
  zoom = TYPOGRAPHY_DEFAULTS.textZoom,
) =>
  iconTokenScales(ICONS_DEFAULTS, TYPOGRAPHY_DEFAULTS, zoom, { modeValues })
    .find(({ scale }) => scale.id === ui.id)!
    .values.map((value) => value.value);
assert.deepEqual(uiSizes(), [8, 10, 12, 14]);
assert.deepEqual(uiSizes(mobileModes.modeValues), [10, 12, 16, 18]);
assert.ok(uiSizes({}, TEXT_ZOOM_MAX).at(-1)! > 14, "text zoom scales UI icons");
assert.ok(
  iconTokenScales(ICONS_DEFAULTS, TYPOGRAPHY_DEFAULTS).every(({ values }) =>
    values.every((value) => value.name.startsWith("icons-")),
  ),
  "Workflow and UI icon tokens belong to the Icons family",
);

// Icons is the only foundation that publishes icon sizes (DEBT-085 guard).
{
  assert.ok(
    !typographyTokenGroups(TYPOGRAPHY_DEFAULTS).some((group) =>
      /icon/i.test(`${group.id} ${group.label}`),
    ),
    "Typography publishes no icon groups",
  );
  const iconStore = createStore();
  const tokens = iconStore.get(browserTokensAtom);
  const iconTokens = tokens.filter((token) => /icon-size/.test(token.name));
  assert.ok(iconTokens.length > 0);
  assert.deepEqual(
    [...new Set(iconTokens.map((token) => token.type))],
    ["icons"],
    "Every icon size token is an Icons token",
  );
  const workflow100 = tokens.find(
    (token) => token.name === "workflow-icon-size-100",
  )!;
  assert.equal(workflow100.type, "icons");
  assert.equal(
    workflow100.id,
    "c343b8c1-3fa0-4db5-9164-69b8ef22f7c2",
    "Workflow tokens keep the IDs they had under Typography",
  );
  const workflowValues = generateIconScale(
    ICONS_DEFAULTS,
    workflow,
    TYPOGRAPHY_DEFAULTS,
  );
  assert.equal(
    Number(workflow100.value),
    workflowValues.find((value) => value.step === 100)!.value,
    "Published Workflow values match the Icons generator",
  );
}

// Missing line heights are reported instead of producing broken sizes.
const missing = withWorkflow({ lineHeightId: "missing" });
assert.deepEqual(iconsGenerationIssues(missing, TYPOGRAPHY_DEFAULTS), [
  `${workflow.name}: ${MISSING_ICON_LINE_HEIGHT}`,
]);
assert.throws(
  () => workflowIconSizes(missing, TYPOGRAPHY_DEFAULTS),
  new RegExp(MISSING_ICON_LINE_HEIGHT),
);
assert.deepEqual(
  iconsGenerationIssues(customDocument, TYPOGRAPHY_DEFAULTS),
  [],
);

// Typography schema 11 moves its Iconography settings into Icons.
for (const iconography of [
  { alignment: "text", baseSize: 20 },
  { alignment: "line-height", baseSize: 16, lineHeightId: "body" },
] as const) {
  const legacy = { ...TYPOGRAPHY_DEFAULTS, schemaVersion: 11, iconography };
  const split = splitTypographyIconography(legacy);
  assert.equal(split.typography.schemaVersion, 12);
  assert.ok(!("iconography" in split.typography));
  assert.ok(isIconsDocument(split.icons));
  const scale = split.icons!.scales[0];
  assert.equal(scale.base, iconography.baseSize);
  assert.equal(
    scale.source,
    iconography.alignment === "text" ? "follow-typography" : "line-height",
  );
  assert.equal(
    scale.lineHeightId,
    "lineHeightId" in iconography ? iconography.lineHeightId : undefined,
  );
  const snapshot = upgradeIconsSnapshot({ typography: legacy }) as {
    typography: { schemaVersion: number };
    icons: IconsDocument;
  };
  assert.equal(snapshot.typography.schemaVersion, 12);
  assert.deepEqual(snapshot.icons, split.icons);
  const kept = upgradeIconsSnapshot({
    typography: legacy,
    icons: customDocument,
  }) as { icons: IconsDocument };
  assert.strictEqual(kept.icons, customDocument, "existing Icons are kept");
}
const current = { typography: TYPOGRAPHY_DEFAULTS, icons: ICONS_DEFAULTS };
assert.strictEqual(upgradeIconsSnapshot(current), current);
assert.strictEqual(
  splitTypographyIconography(TYPOGRAPHY_DEFAULTS).typography,
  TYPOGRAPHY_DEFAULTS,
);

// Analysis compares every text zoom setting through the shared generator.
const { modeSets } = createDefaultSnapshot();
const comparisons = buildIconScaleComparisons(
  customDocument,
  custom,
  TYPOGRAPHY_DEFAULTS,
  modeSets,
);
assert.equal(comparisons.zoom.metrics.length, 1);
assert.equal(comparisons.zoom.metrics[0].label, "Large");
assert.equal(comparisons.zoom.steps.length, 6);
assert.ok(comparisons.zoom.steps.some((step) => step.isRequired));
comparisons.zoom.settings.forEach((setting, index) => {
  assert.deepEqual(
    comparisons.zoom.metrics[0].rows[index].map((point) => point.value),
    generateIconScale(
      customDocument,
      custom,
      { ...TYPOGRAPHY_DEFAULTS, textSize: setting.textSize },
      setting.textZoom,
    ).map((value) => value.value),
  );
});
assert.throws(
  () =>
    buildIconScaleComparisons(
      missing,
      missing.scales[0],
      TYPOGRAPHY_DEFAULTS,
      modeSets,
    ),
  /could not be calculated/,
);

// Icon search.
assert.equal(spectrumIconLabel("ChevronDownSmall"), "Chevron Down Small");
assert.ok(SPECTRUM_ICON_OPTIONS.length > 0);
assert.strictEqual(
  filterSpectrumIcons(SPECTRUM_ICON_OPTIONS, "  "),
  SPECTRUM_ICON_OPTIONS,
);
const sample = SPECTRUM_ICON_OPTIONS[0];
assert.ok(
  filterSpectrumIcons(SPECTRUM_ICON_OPTIONS, sample.label.toUpperCase()).some(
    (option) => option.id === sample.id,
  ),
  "search ignores case and spaces",
);
assert.deepEqual(
  filterSpectrumIcons(SPECTRUM_ICON_OPTIONS, "zzzz-not-an-icon"),
  [],
);

// Authoring through state.
const store = createStore();
assert.throws(
  () => store.set(addIconScaleAtom),
  /edit mode/,
  "Icons changes need edit mode",
);
store.set(enterEditModeAtom);
const addedId = store.set(addIconScaleAtom);
let document = store.get(iconsDocumentAtom);
const shippedIconScaleIds = document.scales
  .filter((scale) => scale.id !== addedId)
  .map((scale) => scale.id);
assert.equal(document.scales.length, shippedIconScaleIds.length + 1);
const added = document.scales.find((scale) => scale.id === addedId)!;
assert.equal(added.name, `Scale ${document.scales.length}`);
assert.equal(added.source, workflow.source, "new scales copy Workflow");
assert.equal(store.get(generatedIconsAtom).length, document.scales.length);
assert.ok(store.get(generatedIconsAtom).every((scale) => !scale.issue));
assert.equal(
  store.set(updateIconScaleAtom, {
    id: addedId,
    patch: { name: workflow.name.toUpperCase() },
  }),
  false,
  "a taken name is refused",
);
assert.equal(store.get(iconsDocumentAtom), document);
assert.equal(
  store.set(updateIconScaleAtom, {
    id: addedId,
    patch: { name: " Large ", source: "follow-typography", base: 24 },
  }),
  true,
);
document = store.get(iconsDocumentAtom);
const large = document.scales.find((scale) => scale.id === addedId)!;
assert.equal(large.name, "Large");
assert.equal(large.lineHeightId, undefined);
store.set(updateIconsSettingsAtom, { minIconSize: 10, maxIconSize: 120 });
assert.equal(store.get(iconsDocumentAtom).maxIconSize, 120);
assert.throws(() =>
  store.set(updateIconsSettingsAtom, { roundingRuleId: "missing-rule" }),
);
assert.throws(() =>
  store.set(updateIconsSettingsAtom, { minIconSize: 200, maxIconSize: 10 }),
);
assert.equal(
  store.set(removeIconScaleAtom, WORKFLOW_ICON_SCALE_ID),
  undefined,
  "Workflow cannot be removed",
);
const removed = store.set(removeIconScaleAtom, addedId)!;
assert.equal(
  store.set(updateIconScaleAtom, { id: ui.id, patch: { name: "Other" } }),
  false,
  "Registry-named scales take their name from the Registry",
);
assert.equal(
  store.set(updateIconScaleAtom, {
    id: ui.id,
    patch: { source: "follow-typography" },
  }),
  false,
  "Registry-named scales stay Formula scales",
);
assert.deepEqual(
  store.get(iconsDocumentAtom).scales.map((scale) => scale.id),
  shippedIconScaleIds,
);
store.set(restoreIconScaleAtom, removed);
assert.deepEqual(
  store.get(iconsDocumentAtom).scales.map((scale) => scale.id),
  [...shippedIconScaleIds, addedId],
);

// Removing a line height that Icons uses moves those scales to the replacement, and undo moves them back.
const iconLineHeight = store.set(addLineHeightAtom);
store.set(updateIconScaleAtom, {
  id: WORKFLOW_ICON_SCALE_ID,
  patch: { source: "line-height", lineHeightId: iconLineHeight },
});
assert.deepEqual(
  lineHeightConsumers(
    store.get(typographyDocumentAtom),
    iconLineHeight,
    store.get(iconsDocumentAtom),
  ),
  [`Icons › ${workflow.name}`],
);
assert.throws(() => store.set(removeLineHeightAtom, { id: iconLineHeight }));
const removedLineHeight = store.set(removeLineHeightAtom, {
  id: iconLineHeight,
  replacementId: "component",
});
assert.deepEqual(removedLineHeight.iconScaleIds, [WORKFLOW_ICON_SCALE_ID]);
assert.equal(store.get(iconsDocumentAtom).scales[0].lineHeightId, "component");
store.set(restoreLineHeightAtom, removedLineHeight);
assert.equal(
  store.get(iconsDocumentAtom).scales[0].lineHeightId,
  iconLineHeight,
);

// Icons with text set the label to the line height the icon is sized from.
{
  const step = {
    lineHeights: { component: { length: 18 }, body: { length: 22 } },
  };
  assert.equal(
    iconTextLineHeight(
      { source: "line-height", lineHeightId: "component" },
      step,
    ),
    18,
  );
  assert.equal(
    iconTextLineHeight(
      { source: "line-height", lineHeightId: "missing" },
      step,
    ),
    undefined,
  );
  assert.equal(
    iconTextLineHeight({ source: "follow-typography" }, step),
    undefined,
    "Scales not sized by a line height leave the label's line height alone",
  );
  assert.equal(
    iconTextLineHeight(
      { source: "line-height", lineHeightId: "component" },
      { lineHeights: { component: { length: 0 } } },
    ),
    undefined,
  );
}

console.log("Icons checks passed.");
