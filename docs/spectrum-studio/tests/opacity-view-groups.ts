// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  compositeOver,
  defaultScaleColor,
  intendedBackdrop,
  labelOnBackdrop,
  opacityScaleSwatches,
  opacityViewGroups,
  opaque,
} from "../src/features/opacity/viewGroups";

const LIGHT = "#ffffff";
const DARK = "#1d1d1d";
const swatch = (scaleId: string, scaleIndex: number, value: string) => ({
  id: `${scaleId}-${scaleIndex}`,
  name: `transparent-${scaleId}-${scaleIndex}`,
  value,
  scaleId,
  scaleIndex,
});
const sources = [
  swatch("black", 100, "rgb(0 0 0 / 0.1)"),
  swatch("black", 200, "rgb(0 0 0 / 0.9)"),
  swatch("white", 100, "rgb(255 255 255 / 0.1)"),
  swatch("white", 200, "rgb(255 255 255 / 0.9)"),
];
const scales = [
  { id: "black", static: false, label: "black" },
  { id: "white", static: true, label: "white" },
  { id: "unused", static: true, label: "unused" },
];

const groups = opacityViewGroups(sources, scales, [LIGHT, DARK]);
assert.deepEqual(
  groups.map((group) => [group.id, group.ramps.map((ramp) => ramp.id)]),
  [
    ["adaptive", ["black"]],
    ["static", ["white"]],
  ],
  "Ramps group by the Static setting, and scales without swatches are left out",
);
assert.equal(
  groups[0].ramps[0].backdrop,
  LIGHT,
  "Black sits on the light backdrop",
);
assert.equal(
  groups[1].ramps[0].backdrop,
  DARK,
  "White sits on the dark backdrop",
);
assert.deepEqual(
  groups[0].ramps[0].swatches.map((item) => [item.step, item.alpha]),
  [
    ["100", 0.1],
    ["200", 0.9],
  ],
);

// Changing an upstream input moves only the affected ramp.
const moved = opacityViewGroups(
  sources,
  [{ ...scales[0], static: true }, scales[1]],
  [LIGHT, DARK],
);
assert.deepEqual(
  moved.map((group) => [group.id, group.ramps.map((ramp) => ramp.id)]),
  [["static", ["black", "white"]]],
);
assert.deepEqual(
  opacityViewGroups([], scales, [LIGHT]),
  [],
  "No swatches gives no groups",
);

assert.equal(intendedBackdrop("#000000", [DARK, LIGHT]), LIGHT);
assert.equal(
  intendedBackdrop("#808080", [LIGHT, LIGHT]),
  LIGHT,
  "Ties keep the first candidate",
);
assert.equal(opaque("rgb(255 0 0 / 0.2)"), "#ff0000");
assert.equal(compositeOver("rgb(0 0 0 / 0.5)", "#ffffff"), "#808080");
assert.equal(
  compositeOver("#000000", "#ffffff"),
  "#000000",
  "Opaque colors cover the backdrop",
);

// Labels are chosen from what is shown, so faint and strong swatches differ.
assert.equal(labelOnBackdrop("rgb(255 255 255 / 0.1)", DARK), "#ffffff");
assert.equal(labelOnBackdrop("rgb(255 255 255 / 0.9)", DARK), "#000000");
assert.equal(labelOnBackdrop("rgb(0 0 0 / 0.1)", LIGHT), "#000000");
assert.equal(labelOnBackdrop("rgb(0 0 0 / 0.9)", LIGHT), "#ffffff");

// The opacity scale applies each level's opacity to the chosen color.
const levels = [
  { id: "a", name: "opacity-25", scaleIndex: 25, value: 0.25 },
  { id: "b", name: "opacity-90", scaleIndex: 90, value: 0.9 },
];
const scaleSwatches = opacityScaleSwatches(levels, "#000000");
assert.deepEqual(
  scaleSwatches.map((item) => [item.step, item.alpha]),
  [
    ["25", 0.25],
    ["90", 0.9],
  ],
);
assert.equal(compositeOver(scaleSwatches[0].value, LIGHT), "#bfbfbf");
assert.equal(
  opaque(opacityScaleSwatches(levels, "#ff0000")[1].value),
  "#ff0000",
  "Changing the color changes every swatch's color",
);

const color = (name: string, step: string) => ({
  id: name,
  name,
  step,
  value: "#000000",
});
const ramp = (id: string, swatches: ReturnType<typeof color>[]) => ({
  id,
  label: id,
  swatches,
});
assert.equal(
  defaultScaleColor([
    {
      id: "chromatic",
      title: "",
      ramps: [ramp("blue", [color("blue-1000", "1000")])],
    },
    {
      id: "neutral",
      title: "",
      ramps: [
        ramp("neutral", [
          color("neutral-100", "100"),
          color("neutral-1000", "1000"),
        ]),
      ],
    },
  ])?.name,
  "neutral-1000",
);
assert.equal(
  defaultScaleColor([
    {
      id: "neutral",
      title: "",
      ramps: [
        ramp("gray", [color("gray-100", "100"), color("gray-1000", "1000")]),
      ],
    },
  ])?.name,
  "gray-1000",
  "Without neutral-1000, step 1000 of the first neutral ramp is used",
);
assert.equal(defaultScaleColor([]), undefined);

console.log("opacity-view-groups: ok");
