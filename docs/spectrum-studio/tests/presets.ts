// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import type { ModeSet } from "../src/features/modes/model";
import {
  compositionFontSize,
  DEFAULT_PRESET,
  NEUTRAL_SIZING,
  PRESETS_DEFAULTS,
  isModeSupported,
  isPresetsDocument,
  presetDefaultModeId,
  presetDiagnostics,
  presetModeSelection,
  presetSizing,
  sizeSteps,
  supportedModes,
  type Preset,
  type SizeStepRow,
} from "../src/features/modes/presets";
import { applyPresetToSnapshot } from "../src/features/modes/presetExport";
import { resolveModeParameterValues } from "../src/features/modes/parameterResolution";
import { structureSlotDefinition } from "../src/features/structures/model";
import type { Structure } from "../src/features/structures/model";
import { SIZE_TERM_IDS } from "../src/features/taxonomy/variantVocabulary";
import type { EditSessionSnapshot } from "../src/features/edit-session/state";
import shippedModeSets from "../data/studio/modes/mode-sets.json";

const scheme = {
  id: "scheme",
  key: "colorScheme",
  name: "Color scheme",
  defaultModeId: "light",
  modes: [
    { id: "light", name: "Light" },
    { id: "dark", name: "Dark" },
    { id: "wireframe", name: "Wireframe" },
  ],
} as unknown as ModeSet;
const contrast = {
  id: "contrast",
  key: "contrast",
  name: "Contrast",
  defaultModeId: "regular",
  modes: [
    { id: "regular", name: "Regular" },
    { id: "high", name: "High" },
  ],
} as unknown as ModeSet;
const sets = [scheme, contrast];
const product: Preset = {
  ...structuredClone(DEFAULT_PRESET),
  id: "product",
  name: "Product",
  sizeTermId: SIZE_TERM_IDS.s,
  defaultModeIds: { scheme: "dark" },
  supportedModeIds: { scheme: ["light", "dark"] },
  excludedModeSetIds: ["contrast"],
};

// Validation
assert.ok(isPresetsDocument(PRESETS_DEFAULTS));
assert.ok(
  isPresetsDocument({
    ...PRESETS_DEFAULTS,
    presets: [DEFAULT_PRESET, product],
  }),
);
assert.ok(
  !isPresetsDocument({ ...PRESETS_DEFAULTS, presets: [product, product] }),
  "Duplicate preset ids are rejected.",
);
assert.ok(!isPresetsDocument({ ...PRESETS_DEFAULTS, schemaVersion: 2 }));

// Supported and default modes
assert.deepEqual(
  supportedModes(product, scheme).map((mode) => mode.id),
  ["light", "dark"],
);
assert.deepEqual(supportedModes(DEFAULT_PRESET, scheme), scheme.modes);
assert.ok(!isModeSupported(product, scheme, "wireframe"));
assert.ok(isModeSupported(undefined, scheme, "wireframe"));
assert.ok(isModeSupported(product, contrast, "regular"));
assert.ok(!isModeSupported(product, contrast, "high"));
assert.equal(presetDefaultModeId(product, scheme), "dark");
assert.equal(presetDefaultModeId(product, contrast), "regular");
assert.equal(
  presetDefaultModeId(
    { ...product, defaultModeIds: { scheme: "wireframe" } },
    scheme,
  ),
  "light",
  "An unsupported default falls back to the set's default.",
);
assert.deepEqual(presetModeSelection(product, sets), {
  colorScheme: "dark",
  contrast: "regular",
});

// Diagnostics never throw and stay plain English
assert.deepEqual(
  presetDiagnostics(
    { ...PRESETS_DEFAULTS, presets: [product] },
    sets,
    Object.values(SIZE_TERM_IDS),
  ),
  [],
);
assert.deepEqual(
  presetDiagnostics(
    {
      ...PRESETS_DEFAULTS,
      presets: [
        {
          ...product,
          sizeTermId: "missing",
          defaultModeIds: { scheme: "wireframe", gone: "x" },
          supportedModeIds: { scheme: [] },
        },
      ],
    },
    sets,
    Object.values(SIZE_TERM_IDS),
  ),
  [
    "Product: its component size is not available.",
    "Product: the default Color scheme mode is not supported.",
    "Product: a mode set no longer exists.",
    "Product: Color scheme has no supported modes.",
  ],
);

// Size steps from generated t-shirt rows
const structure = {
  conceptId: "button",
  name: "Button",
  properties: [
    {
      id: "min-height",
      classification: structureSlotDefinition("minHeight").classification,
    },
  ],
  elements: [
    {
      id: "label",
      kind: "text",
      bindings: [{ id: "label-font", slot: "fontSize" }],
    },
  ],
} as unknown as Structure;
const row = (
  termId: string,
  bindingId: string,
  value: string,
  extra: Partial<SizeStepRow> = {},
): SizeStepRow => ({
  structureId: "button",
  kind: "baseline",
  context: {},
  bindingIds: [bindingId],
  mapping: { termId },
  target: { value },
  ...extra,
});
const sizes = [
  { id: SIZE_TERM_IDS.s, label: "Small" },
  { id: SIZE_TERM_IDS.m, label: "Medium" },
  { id: SIZE_TERM_IDS.l, label: "Large" },
];
const steps = sizeSteps(
  structure,
  [
    row(SIZE_TERM_IDS.m, "min-height", "32px"),
    row(SIZE_TERM_IDS.m, "label-font", "14px"),
    row(SIZE_TERM_IDS.s, "min-height", "24px"),
    row(SIZE_TERM_IDS.s, "label-font", "12px"),
    row(SIZE_TERM_IDS.l, "min-height", "40px"),
    row(SIZE_TERM_IDS.l, "label-font", "16px"),
    row(SIZE_TERM_IDS.s, "min-height", "99px", { context: { mode: "x" } }),
    row(SIZE_TERM_IDS.s, "min-height", "99px", { structureId: "other" }),
  ],
  sizes,
);
assert.deepEqual(steps, [
  { termId: SIZE_TERM_IDS.s, label: "Small", minHeight: 24, fontSize: 12 },
  { termId: SIZE_TERM_IDS.m, label: "Medium", minHeight: 32, fontSize: 14 },
  { termId: SIZE_TERM_IDS.l, label: "Large", minHeight: 40, fontSize: 16 },
]);
assert.deepEqual(sizeSteps(undefined, [], sizes), []);

// Sizes outside the requested set are dropped, and font size falls back to
// the shared element resolver when no generated row carries it.
const resolved = sizeSteps(
  structure,
  [
    row(SIZE_TERM_IDS.m, "min-height", "32px"),
    row(SIZE_TERM_IDS.s, "min-height", "24px"),
    row(SIZE_TERM_IDS.xs, "min-height", "20px"),
    row(SIZE_TERM_IDS.xl, "min-height", "48px"),
  ],
  sizes,
  { [SIZE_TERM_IDS.s]: 12, [SIZE_TERM_IDS.m]: 14, [SIZE_TERM_IDS.l]: 16 },
);
assert.deepEqual(resolved, [
  { termId: SIZE_TERM_IDS.s, label: "Small", minHeight: 24, fontSize: 12 },
  { termId: SIZE_TERM_IDS.m, label: "Medium", minHeight: 32, fontSize: 14 },
  { termId: SIZE_TERM_IDS.l, label: "Large", fontSize: 16 },
]);
assert.deepEqual(presetSizing(resolved, SIZE_TERM_IDS.s).diagnostics, []);

// Font size is found in a nested structure (Base references Text); unbound
// leaves are skipped rather than reporting their default size.
const target = (slot: string, value: number) => ({
  binding: { slot },
  reference: { value },
});
assert.equal(
  compositionFontSize({
    children: [
      { targets: [target("size", 20)] },
      {
        composition: {
          children: [{ targets: [] }, { targets: [target("fontSize", 12)] }],
        },
      },
    ],
  }),
  12,
);
assert.equal(compositionFontSize({ children: [{ targets: [] }] }), undefined);

// Ratios to Medium
assert.deepEqual(presetSizing(steps, SIZE_TERM_IDS.s), {
  sizing: { componentSize: 24 / 32, textSize: 12 / 14 },
  diagnostics: [],
});
assert.deepEqual(presetSizing(steps, SIZE_TERM_IDS.m), {
  sizing: NEUTRAL_SIZING,
  diagnostics: [],
});
const fallback = presetSizing([], SIZE_TERM_IDS.l);
assert.deepEqual(fallback.sizing, NEUTRAL_SIZING);
assert.equal(fallback.diagnostics.length, 2);

// Preview resolution stacks the preset multipliers on sizing only
const documents = {
  componentSizing: { schemaVersion: 1 as const, componentSize: 1 },
};
const plain = resolveModeParameterValues(documents, []);
const small = resolveModeParameterValues(documents, [], undefined, {
  presetSizing: { componentSize: 0.75, textSize: 12 / 14 },
});
assert.equal(small["size.componentSize"], 0.75);
assert.equal(
  small["typography.textSize"],
  plain["typography.textSize"] * (12 / 14),
);
for (const id of Object.keys(plain))
  if (id !== "size.componentSize" && id !== "typography.textSize")
    assert.equal(small[id], plain[id], `${id} is unchanged by a preset.`);

// Export applies sizing and prunes modes without touching the source
const snapshot = {
  componentSizing: { schemaVersion: 1, componentSize: 1 },
  typography: { textSize: 1 },
  modeSets: sets,
  presets: { ...PRESETS_DEFAULTS, sizeReferenceStructureId: "button" },
} as unknown as EditSessionSnapshot;
const exported = applyPresetToSnapshot(snapshot, product, {
  componentSize: 0.75,
  textSize: 12 / 14,
});
assert.equal(exported.componentSizing?.componentSize, 0.75);
assert.equal(exported.typography.textSize, 12 / 14);
assert.deepEqual(
  exported.modeSets.map((set) => [
    set.defaultModeId,
    set.modes.map((mode) => mode.id),
  ]),
  [
    ["dark", ["light", "dark"]],
    ["regular", ["regular"]],
  ],
);
assert.deepEqual(exported.presets?.presets, [product]);
assert.equal(exported.presets?.sizeReferenceStructureId, "button");
assert.equal(snapshot.componentSizing?.componentSize, 1);
assert.equal(snapshot.modeSets[0].modes.length, 3);

// DVA uses the shared mode definitions without changing their defaults or support.
const dvaSnapshot = {
  ...snapshot,
  modeSets: structuredClone(shippedModeSets),
} as EditSessionSnapshot;
assert.deepEqual(presetModeSelection(DEFAULT_PRESET, dvaSnapshot.modeSets), {
  colorScheme: "mode-dark",
  contrast: "mode-contrast-regular",
  textScaling: "mode-text-scaling-default",
  scale: "mode-platform-scale-default",
});
assert.deepEqual(
  dvaSnapshot.modeSets
    .filter((set) => !DEFAULT_PRESET.excludedModeSetIds.includes(set.id))
    .map((set) => [
      set.key,
      supportedModes(DEFAULT_PRESET, set).map((mode) => mode.key),
    ]),
  [
    ["colorScheme", ["light", "dark"]],
    ["contrast", ["regular", "high"]],
    ["textScaling", ["default", "larger", "largest"]],
  ],
);
const dvaExport = applyPresetToSnapshot(
  dvaSnapshot,
  DEFAULT_PRESET,
  presetSizing(steps, DEFAULT_PRESET.sizeTermId).sizing,
);
assert.equal(dvaExport.componentSizing?.componentSize, 24 / 32);
assert.equal(dvaExport.typography.textSize, 12 / 14);
assert.deepEqual(
  dvaExport.modeSets.map((set) => [
    set.defaultModeId,
    set.modes.map((mode) => mode.key),
  ]),
  [
    ["mode-dark", ["light", "dark"]],
    ["mode-contrast-regular", ["regular", "high"]],
    ["mode-text-scaling-default", ["default", "larger", "largest"]],
    ["mode-platform-scale-default", ["desktop"]],
  ],
);
assert.deepEqual(dvaSnapshot.modeSets, shippedModeSets);

console.log("presets: ok");
