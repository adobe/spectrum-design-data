// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  chipSamples,
  colorViewGroups,
  displayHex,
  rampColumns,
  textOnColor,
} from "../src/features/color-system/viewGroups";
import { colorFeatureDocs } from "../src/features/color-system/featureDocs";

const stop = (chroma: number) => ({
  id: `s${chroma}`,
  lightness: 50,
  hue: 0,
  chroma,
});
const token = (
  scaleId: string,
  colorName: string,
  contrastValue: string,
  value = "#808080",
) => ({
  uuid: `${scaleId}-${colorName}-${contrastValue}`,
  name: { colorName, contrastValue },
  value,
  source: { scaleId },
});

const scales = [
  { id: "blue", name: "blue", stops: [stop(0), stop(40)] },
  { id: "gray", name: "gray", stops: [stop(0), stop(1.5)] },
  { id: "empty", name: "empty", stops: [stop(30)] },
];
const tokens = [
  token("palette", "white", "", "#ffffff"),
  token("blue", "blue", "200"),
  token("blue", "blue", "100"),
  token("gray", "gray", "100"),
];

const groups = colorViewGroups(tokens, scales);
assert.deepEqual(
  groups.map((group) => [group.id, group.ramps.map((ramp) => ramp.id)]),
  [
    ["neutral", ["gray"]],
    ["chromatic", ["blue"]],
    ["static", ["palette"]],
  ],
  "Scales group by key-color chroma, scales without tokens are left out, and palette colors are static",
);
assert.deepEqual(
  groups[1].ramps[0].swatches.map((swatch) => [swatch.name, swatch.step]),
  [
    ["blue-200", "200"],
    ["blue-100", "100"],
  ],
  "Swatches keep the generator's order",
);
assert.equal(
  groups[2].ramps[0].swatches[0].step,
  "white",
  "Palette colors use their name as the step",
);

// Changing an upstream input moves the ramp and leaves the others alone.
const recolored = colorViewGroups(tokens, [
  { ...scales[0], stops: [stop(0), stop(1)] },
  scales[1],
]);
assert.deepEqual(
  recolored.map((group) => [group.id, group.ramps.map((ramp) => ramp.id)]),
  [
    ["neutral", ["blue", "gray"]],
    ["static", ["palette"]],
  ],
);
assert.deepEqual(colorViewGroups([], scales), [], "No tokens gives no groups");

assert.equal(rampColumns(5), 5);
assert.equal(rampColumns(8), 8);
assert.equal(rampColumns(14), 7, "14 steps wrap into two rows of 7");
assert.equal(rampColumns(16), 8);
assert.equal(rampColumns(17), 6, "17 steps wrap into three rows of at most 6");

assert.deepEqual(
  chipSamples([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  [2, 5, 8, 11],
);
assert.deepEqual(
  chipSamples([0, 1, 2, 3, 4, 5, 6]),
  [2, 5, 6, 6],
  "Positions clamp to the last step",
);
assert.deepEqual(chipSamples([]), []);

assert.equal(displayHex("rgb(255 0 0)"), "#ff0000");
assert.equal(displayHex("white"), "#ffffff", "Hex is never collapsed");
assert.equal(textOnColor("#ffffff"), "#000000");
assert.equal(textOnColor("#111111"), "#ffffff");

const settings = (extra: object) =>
  ({
    side: "light",
    backgroundBlend: 0,
    colorSourceCurveOffset: 0,
    guardThreshold: 0,
    ...extra,
  }) as Parameters<typeof colorFeatureDocs>[0];
assert.deepEqual(
  colorFeatureDocs(settings({})).map((doc) => doc.title),
  ["Color scale type: Dynamic blend"],
  "Scale type defaults to dynamic blend; no polarity docs without compensation",
);
const withPolarity = colorFeatureDocs(
  settings({ colorScaleType: "opaque", polarityCompensation: 0.35 }),
);
assert.deepEqual(
  withPolarity.map((doc) => doc.title),
  ["Color scale type: Opaque", "Polarity compensation: 35%"],
  "Polarity docs appear only when compensation is above 0",
);
assert.ok(withPolarity[1].link?.href.includes("contrast-polarity"));

console.log("color-view-groups: ok");
