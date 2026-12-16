// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  iconKeylines,
  textGuideSpan,
  typeGuideLines,
  type FontMetrics,
} from "../src/components/viewGuides";

const metrics: FontMetrics = {
  capHeight: 0.7,
  xHeight: 0.5,
  ascent: 0.9,
  descent: 0.3,
};
const at = (lines: ReturnType<typeof typeGuideLines>) =>
  Object.fromEntries(lines.map((line) => [line.id, line.y]));

// 20px text in a 30px line: content area 24px, so 3px half-leading.
const lines = typeGuideLines({ metrics, fontSize: 20, lineHeight: 30 });
assert.deepEqual(
  lines.map((line) => line.id),
  ["line-top", "cap-height", "x-height", "baseline", "line-bottom"],
  "Lines run from the top of the line box to the bottom",
);
const y = at(lines);
assert.equal(y["line-top"], 0);
assert.equal(y.baseline, 21, "Baseline is half-leading plus ascent");
assert.equal(y["cap-height"], 7);
assert.equal(y["x-height"], 11);
assert.equal(y["line-bottom"], 30);

// A line box shorter than the content area (line-height: 1) has negative
// half-leading, so the baseline moves up.
const tight = at(typeGuideLines({ metrics, fontSize: 50, lineHeight: 50 }));
assert.equal(tight.baseline, 40);
assert.equal(tight["cap-height"], 5);

assert.deepEqual(
  at(typeGuideLines({ metrics, fontSize: 40, lineHeight: 60 })),
  Object.fromEntries(Object.entries(y).map(([id, value]) => [id, value * 2])),
  "Guides scale with the text",
);

for (const input of [
  { fontSize: 0, lineHeight: 10 },
  { fontSize: 10, lineHeight: 0 },
  { fontSize: Number.NaN, lineHeight: 10 },
])
  assert.deepEqual(typeGuideLines({ metrics, ...input }), []);

// Keylines follow a 24-unit grid at every size.
const keylines = (size: number) =>
  Object.fromEntries(iconKeylines(size).map((shape) => [shape.id, shape]));
const at24 = keylines(24);
assert.deepEqual(Object.keys(at24), [
  "view-box",
  "live-area",
  "circle",
  "square",
  "center-vertical",
  "center-horizontal",
]);
assert.deepEqual(at24["view-box"], {
  id: "view-box",
  kind: "rect",
  x: 0,
  y: 0,
  size: 24,
});
assert.deepEqual(at24["live-area"], {
  id: "live-area",
  kind: "rect",
  x: 2,
  y: 2,
  size: 20,
});
assert.deepEqual(at24.circle, {
  id: "circle",
  kind: "circle",
  cx: 12,
  cy: 12,
  r: 10,
});
assert.deepEqual(at24.square, {
  id: "square",
  kind: "rect",
  x: 3,
  y: 3,
  size: 18,
});

const at18 = keylines(18);
assert.equal(at18["live-area"].kind === "rect" && at18["live-area"].x, 1.5);
assert.equal(at18.circle.kind === "circle" && at18.circle.r, 7.5);
assert.equal(at18.square.kind === "rect" && at18.square.size, 13.5);
assert.deepEqual(at18["center-vertical"], {
  id: "center-vertical",
  kind: "line",
  x1: 9,
  y1: 0,
  x2: 9,
  y2: 18,
});

const at20 = keylines(20);
assert.ok(
  at20.circle.kind === "circle" && Math.abs(at20.circle.r - 25 / 3) < 1e-9,
);
assert.deepEqual(iconKeylines(0), []);
assert.deepEqual(iconKeylines(-4), []);

// Text guides span only the text, clipped to the box.
assert.deepEqual(textGuideSpan(10, 90, 200), { x1: 10, x2: 90 });
assert.deepEqual(
  textGuideSpan(-5, 260, 200),
  { x1: 0, x2: 200 },
  "Overflowing or truncated text is clipped to the box",
);
for (const [left, right, width] of [
  [50, 50, 200],
  [80, 20, 200],
  [0, 10, 0],
  [Number.NaN, 10, 200],
])
  assert.deepEqual(textGuideSpan(left, right, width), { x1: 0, x2: 0 });

// Only the mask strengths animate. Fading the overlay's opacity at the same
// time multiplies with them and makes guides overshoot, then sink, mid-fade.
const guideCss = readFileSync(
  new URL("../src/components/ViewGuides.css", import.meta.url),
  "utf8",
);
const overlayRule = guideCss.match(/\.viewGuides \{[^}]*\}/)?.[0] ?? "";
assert.match(overlayRule, /transition:[^;]*--guide-inside/);
assert.doesNotMatch(guideCss, /\bopacity\s*:/);
assert.match(
  guideCss,
  /\[data-guide-visibility="faint"\]:hover \.viewGuides \{\s*--guide-outside: 0\.3;/,
  "Faint guides hold their resting level outside the spotlight.",
);

console.log("view-guides: ok");
