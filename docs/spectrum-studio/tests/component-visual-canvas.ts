// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  canvasZoomShortcut,
  fitBounds,
  fitCanvas,
  stepZoom,
  zoomAround,
  zoomToPoint,
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
} from "../src/panels/design/useCanvasPanZoom";
import { componentsEditorDefinition } from "../src/panels/components/editorDefinition";
import { svgSize, zoomBox } from "../src/features/components/canvasGeometry";
import {
  INTERACTION_PROPERTY_ID,
  INTERACTIVE_CONTEXT_PROPERTY_ID,
  selectionFromRecipeWhen,
  selectionToLegacyOptions,
  selectionToRenderStates,
  whenFromStateSelection,
} from "../src/features/components/interactionAxes";
import { editorDefinitionIssues } from "../src/panels/design/editorContract";

assert.deepEqual(
  fitCanvas({ width: 100, height: 100 }, { width: 500, height: 500 }),
  { zoom: 1, pan: { x: 24, y: 24 } },
);
assert.equal(
  fitCanvas({ width: 1000, height: 400 }, { width: 548, height: 500 }).zoom,
  0.5,
);
assert.equal(
  fitCanvas({ width: 10000, height: 10000 }, { width: 100, height: 100 }).zoom,
  MIN_CANVAS_ZOOM,
);
const view = zoomAround({ x: 10, y: 20 }, 1, { x: 100, y: 120 }, -100);
assert.equal((100 - view.pan.x) / view.zoom, 90);
assert.equal((120 - view.pan.y) / view.zoom, 100);

// Zoom bar helpers: exact zoom keeps the anchor point fixed and clamps.
const exact = zoomToPoint({ x: 10, y: 20 }, 1, { x: 100, y: 120 }, 2);
assert.equal(exact.zoom, 2);
assert.equal((100 - exact.pan.x) / exact.zoom, 90);
assert.equal(
  zoomToPoint({ x: 0, y: 0 }, 1, { x: 0, y: 0 }, 99).zoom,
  MAX_CANVAS_ZOOM,
);
assert.equal(
  zoomToPoint({ x: 0, y: 0 }, 1, { x: 0, y: 0 }, 0).zoom,
  MIN_CANVAS_ZOOM,
);
assert.equal(stepZoom(1, 1), 1.25);
assert.equal(stepZoom(1.25, -1), 1);
assert.equal(stepZoom(MAX_CANVAS_ZOOM, 1), MAX_CANVAS_ZOOM);
assert.equal(stepZoom(MIN_CANVAS_ZOOM, -1), MIN_CANVAS_ZOOM);

// Fit centers the drawn box, even when it does not start at the origin.
const fitted = fitBounds(
  { x: 100, y: 50, width: 1000, height: 400 },
  { width: 548, height: 500 },
);
assert.equal(fitted.zoom, 0.5);
assert.deepEqual(fitted.pan, { x: 24 - 50, y: 150 - 25 });
assert.deepEqual(
  fitBounds(
    { x: 0, y: 0, width: 100, height: 50 },
    { width: 300, height: 250 },
  ),
  { zoom: 1, pan: { x: 100, y: 100 } },
);

// Keyboard shortcuts.
const key = (
  k: string,
  extra: Partial<Parameters<typeof canvasZoomShortcut>[0]> = {},
) => ({
  key: k,
  code: "",
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...extra,
});
assert.equal(canvasZoomShortcut(key("=", { metaKey: true }), false), "in");
assert.equal(
  canvasZoomShortcut(key("+", { ctrlKey: true, shiftKey: true }), false),
  "in",
);
assert.equal(canvasZoomShortcut(key("-", { ctrlKey: true }), true), "out");
assert.equal(canvasZoomShortcut(key("0", { metaKey: true }), false), "actual");
assert.equal(
  canvasZoomShortcut(key("!", { shiftKey: true, code: "Digit1" }), false),
  "fit",
);
assert.equal(
  canvasZoomShortcut(key("!", { shiftKey: true, code: "Digit1" }), true),
  null,
);
assert.equal(canvasZoomShortcut(key("="), false), null);
assert.equal(
  canvasZoomShortcut(key("=", { metaKey: true, altKey: true }), false),
  null,
);
assert.deepEqual(editorDefinitionIssues(componentsEditorDefinition), []);

// Only the component drawing scales; canvas controls are placed in screen pixels.
assert.deepEqual(svgSize('<svg width="120" height="32" viewBox="0 0 60 16">'), {
  width: 120,
  height: 32,
});
assert.deepEqual(svgSize("<svg viewBox='0 0 60 16'>"), {
  width: 60,
  height: 16,
});
assert.equal(svgSize("<div>"), null);
assert.deepEqual(zoomBox({ x: 4, y: 8, w: 20, h: 10 }, 2.5), {
  x: 10,
  y: 20,
  w: 50,
  h: 25,
});
assert.deepEqual(
  selectionFromRecipeWhen({
    options: { isSelected: true },
    states: ["keyboard-focus"],
  }),
  {
    [INTERACTIVE_CONTEXT_PROPERTY_ID]: "50becbf0-9cf5-4df6-a656-dd9cb1d66a60",
    [INTERACTION_PROPERTY_ID]: "83361a0d-207e-43fc-83c9-259346571c22",
  },
);
assert.deepEqual(
  selectionToLegacyOptions({
    [INTERACTIVE_CONTEXT_PROPERTY_ID]: "f35609ce-cce8-422a-a504-fd4e7a92e792",
  }),
  { isPending: true },
);
assert.deepEqual(
  selectionToRenderStates({
    [INTERACTION_PROPERTY_ID]: "47dccbe1-70ac-4879-a770-93f292b48907",
  }),
  ["hover"],
);
assert.deepEqual(
  whenFromStateSelection({
    [INTERACTIVE_CONTEXT_PROPERTY_ID]: "b22bd8a4-08c2-4186-ba99-cda3b29ad344",
  }),
  { options: { isDisabled: true } },
);
console.log(
  "Component canvas: fit/zoom, zoom bar helpers, overlay geometry and editor definition passed; syntax runs in component-visual-syntax.",
);
