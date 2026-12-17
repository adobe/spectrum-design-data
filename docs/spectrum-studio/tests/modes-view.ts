// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import { effectiveParameterOwnersAtom } from "../src/features/modes/adaptiveSelectors";
import { foundationDocumentsAtom } from "../src/features/modes/foundationDocuments";
import {
  changedFoundationLabels,
  modeChanges,
  modeSetSummary,
  type ModeChange,
} from "../src/features/modes/presentation";
import { modeSetsAtom } from "../src/features/modes/state";
import type { Mode, ModeSet } from "../src/features/modes/model";

const store = createStore();
const modeSets = store.get(modeSetsAtom);
const documents = store.get(foundationDocumentsAtom);
const owners = store.get(effectiveParameterOwnersAtom);
const byKey = (key: string) => modeSets.find((set) => set.key === key)!;

// Blank set descriptions fall back to a summary of what the set controls.
const scale = byKey("scale");
assert.equal(scale.description.trim(), "");
assert.match(modeSetSummary(scale), /^Changes .+\.$/);
assert.equal(
  modeSetSummary({ ...scale, description: "Authored text." }),
  "Authored text.",
);
assert.equal(
  modeSetSummary({ ...scale, description: "", authoringCapabilities: [] }),
  "",
);

// Each mode documents only what differs from the set's default mode.
const colorScheme = byKey("colorScheme");
const light = colorScheme.modes.find(
  (mode) => mode.id === colorScheme.defaultModeId,
)!;
const dark = colorScheme.modes.find((mode) => mode.key === "dark")!;
const wireframe = colorScheme.modes.find((mode) => mode.key === "wireframe")!;
const changes = (set: ModeSet, mode: Mode, own = owners) =>
  modeChanges(set, mode, documents, own);
const texts = (list: ModeChange[]) => list.map((change) => change.text);

assert.deepEqual(texts(changes(colorScheme, dark)), [
  "Sets background lightness to 8%.",
]);
const wireframeChanges = changes(colorScheme, wireframe);
assert.equal(wireframeChanges.length, 1, "matching values stay hidden");
assert.match(
  wireframeChanges[0].text,
  /^Builds every color scale from one color, .+, instead of each scale's own colors\.$/,
);
assert.match(wireframeChanges[0].swatch ?? "", /^#[0-9a-f]{6}$/i);
// The default mode states its starting values for what the others change.
assert.deepEqual(texts(changes(colorScheme, light)), [
  "Background lightness is 100%.",
  "Keeps each color scale's own hue and saturation.",
]);
assert.deepEqual(changedFoundationLabels(changes(colorScheme, light)), [
  "Color",
]);

// Changing a mode's value upstream adds its sentence, and only to that mode.
const withMode = (set: ModeSet, id: string, update: (mode: Mode) => Mode) => ({
  ...set,
  modes: set.modes.map((mode) => (mode.id === id ? update(mode) : mode)),
});
const deeper = withMode(colorScheme, dark.id, (mode) => ({
  ...mode,
  foundations: {
    ...mode.foundations,
    elevation: { ...mode.foundations.elevation, depth: 0.42 },
  },
}));
const deeperDark = deeper.modes.find((mode) => mode.id === dark.id)!;
assert.ok(
  texts(changes(deeper, deeperDark)).some((text) =>
    text.startsWith("Sets shadow depth to "),
  ),
);
assert.ok(
  texts(changes(deeper, light)).some((text) =>
    text.startsWith("Shadow depth is "),
  ),
);
assert.deepEqual(
  changes(deeper, wireframe),
  wireframeChanges,
  "an unrelated mode is unchanged",
);

// A relative adjustment is described in words.
const tinted = withMode(colorScheme, dark.id, (mode) => ({
  ...mode,
  foundations: {
    ...mode.foundations,
    color: {
      ...mode.foundations.color,
      scaleAdjustment: { method: "relative", hue: 12, chroma: 80 },
    },
  },
}));
assert.ok(
  texts(
    changes(tinted, tinted.modes.find((mode) => mode.id === dark.id)!),
  ).includes(
    "Shifts the hue of every color scale by +12° and sets its saturation to 80% of the original.",
  ),
);

// Contrast overrides list each step with its ratio.
const contrastSet = modeSets.find(
  (set) => set.id === owners["color.contrastMultiplier"],
)!;
assert.ok(contrastSet, "a set owns contrast");
const scaleWithSteps = documents.color!.scales[0];
const step = (scaleWithSteps.customContrasts?.steps ??
  documents.color!.contrasts)[0];
const other = contrastSet.modes.find(
  (mode) => mode.id !== contrastSet.defaultModeId,
)!;
const overridden = withMode(contrastSet, other.id, (mode) => ({
  ...mode,
  foundations: {
    ...mode.foundations,
    color: {
      ...mode.foundations.color,
      scaleContrasts: { [scaleWithSteps.id]: { [step.id]: 7 } },
    },
  },
}));
const overrides = changes(
  overridden,
  overridden.modes.find((mode) => mode.id === other.id)!,
).find((change) => change.id === "color.contrastOverrides");
assert.deepEqual(overrides?.items, [
  `${scaleWithSteps.name} ${step.scaleIndex ?? "step 1"}: 7:1`,
]);

// A parameter this set doesn't own is never listed.
assert.deepEqual(
  texts(changes(colorScheme, dark, {})).filter((text) =>
    /lightness|shadow/i.test(text),
  ),
  [],
);

console.log("modes view checks passed");
