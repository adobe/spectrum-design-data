// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  isComplete,
  normalizeValue,
  parseCsv,
  scoreStyles,
  type StudioTokens,
} from "../scripts/stylesSheetScore";

assert.deepEqual(parseCsv('a,"b, ""c""",d\r\ne\n'), [
  ["a", 'b, "c"', "d"],
  ["e"],
]);
assert.equal(
  normalizeValue("#FF000080"),
  normalizeValue("rgba(255, 0, 0, 0.5)"),
);
assert.equal(normalizeValue("0.50"), normalizeValue(0.5));
assert.notEqual(normalizeValue("#ff0000"), normalizeValue("#fe0000"));

// Header rows, then targets; the alias row past line 303 is followed but not scored.
const sheet = [
  "Names,,",
  "Generated token name,Light,Dark",
  "accent-background-color,{accent-color-900},{accent-color-800}",
  "accent-text-color,{accent-color-1000},{accent-color-1000}",
  'overlay-color,"rgba(0, 0, 0, 0.4)","rgba(0, 0, 0, 0.6)"',
  "shadow-opacity-drag,,",
  "uses-missing,{teal-900},{teal-900}",
  ...Array.from({ length: 300 }, () => ","),
  "accent-color-900,{blue-900},{blue-900}",
  "accent-color-800,{blue-800},{blue-800}",
].join("\n");

const tokens = (entries: Record<string, unknown>) =>
  new Map(Object.entries(entries).map(([name, value]) => [name, { value }]));
const studio: StudioTokens = {
  light: tokens({
    "blue-900": "#0000aa",
    "blue-800": "#0000bb",
    "accent-background-color": "#0000AA",
    "overlay-color": "#00000066",
    "shadow-opacity-drag": 0.2,
    "uses-missing": "#123456",
  }),
  dark: tokens({
    "blue-900": "#0000cc",
    "blue-800": "#0000dd",
    "accent-background-color": "#0000cc",
    "overlay-color": "rgba(0,0,0,0.6)",
    "shadow-opacity-drag": 0.2,
    "uses-missing": "#123456",
  }),
};

const report = scoreStyles(sheet, studio);
assert.equal(report.targets, 5);
assert.deepEqual(report.missing, ["accent-text-color"]);
assert.equal(report.present, 4);
// Accent follows the sheet alias to Studio's blue primitive per mode, so dark
// (expects blue-800) is wrong while light matches. Literals compare as colors.
assert.deepEqual(
  report.wrongValues.map((entry) => [entry.name, entry.mode]),
  [["accent-background-color", "dark"]],
);
assert.equal(report.valueMatches, 3);
// Empty sheet values are not checked; unknown primitives are reported, not failed.
assert.deepEqual(
  report.unresolved.map((entry) => [entry.name, entry.reference]),
  [
    ["uses-missing", "teal-900"],
    ["uses-missing", "teal-900"],
  ],
);
assert.equal(isComplete(report), false);

// Hand-typed overrides are reported separately from generated output.
studio.light.set("overlay-color", { value: "#00000066", nameOverridden: true });
assert.deepEqual(scoreStyles(sheet, studio).overridden, ["overlay-color"]);

console.log("Styles sheet score checks passed.");
