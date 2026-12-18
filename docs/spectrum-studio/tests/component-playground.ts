// Copyright 2026 Adobe. All rights reserved.
// View mode playground: controls cover the component's exposed properties (its
// own, then those it includes from structures), with Interactive context and
// Interaction last, and the preview starts at every property's default.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import {
  createComponent,
  type ComponentDeclaration,
  type ComponentRecord,
  type JsonObject,
} from "../src/features/components/model";
import type {
  ComponentEditorData,
  StructureLayer,
} from "../src/features/components/editorModel";
import { includedPropertyId } from "../src/features/components/settings";
import {
  partBoxes,
  partsChangedBy,
  propertyChoices,
  propertyDefault,
  propertySources,
} from "../src/views/components/componentPageData";
import {
  combinationCount,
  componentEditorData,
  componentEditorSamples,
  PLAYGROUND_LIMIT,
  selectionKey,
} from "../src/features/components/editorSamples";
import { propertyValues } from "../src/features/components/constraints";
import {
  INTERACTION_PROPERTY,
  INTERACTION_PROPERTY_ID,
  INTERACTIVE_CONTEXT_PROPERTY,
  INTERACTIVE_CONTEXT_PROPERTY_ID,
} from "../src/features/components/interactionAxes";
import type { OptionProperty } from "../src/features/option-groups/model";
import {
  isDisabledSelection,
  liveSelection,
  NO_INTERACTION,
  playgroundProperties,
  playgroundSelection,
} from "../src/views/components/componentPlayground";
import {
  loaderLayout,
  playgroundLoaderKind,
} from "../src/views/components/playgroundLoader";
import type { Structure } from "../src/features/structures/model";

const data = fileURLToPath(
  new URL("../../../packages/design-data/", import.meta.url),
);
const read = (path: string) =>
  JSON.parse(readFileSync(join(data, path), "utf8"));
const record = createComponent(
  read("components/action-button.json") as ComponentDeclaration,
);
const recipe = read("visuals/action-button.json") as JsonObject;
const own = componentEditorData(record, recipe).editor.properties;

// Action button: every own property gets a control, state axes last.
const controls = playgroundProperties(own);
assert.equal(controls.length, own.length);
assert.ok(controls.some((property) => property.name === "isQuiet"));
const ids = controls.map((property) => property.id);
const stateIds = [INTERACTIVE_CONTEXT_PROPERTY_ID, INTERACTION_PROPERTY_ID];
const present = stateIds.filter((id) => ids.includes(id));
assert.deepEqual(ids.slice(ids.length - present.length), present);

// State axes move after options, in a fixed order, whatever the input order.
const option: OptionProperty = {
  id: "emphasis",
  kind: "boolean",
  name: "isEmphasized",
  defaultValue: false,
};
assert.deepEqual(
  playgroundProperties([
    INTERACTION_PROPERTY,
    option,
    INTERACTIVE_CONTEXT_PROPERTY,
  ]).map((property) => property.id),
  ["emphasis", INTERACTIVE_CONTEXT_PROPERTY_ID, INTERACTION_PROPERTY_ID],
);
assert.deepEqual(playgroundProperties([]), []);

// Included (structure) properties stay in place among options and start at their default.
const included: OptionProperty = {
  id: "structure.size",
  kind: "variant",
  name: "Size",
  classification: {},
  defaultOptionId: "m",
  options: [
    { id: "s", name: "Small", classification: {} },
    { id: "m", name: "Medium", classification: {} },
  ],
};
assert.deepEqual(
  playgroundProperties([INTERACTION_PROPERTY, option, included]).map(
    (property) => property.id,
  ),
  ["emphasis", "structure.size", INTERACTION_PROPERTY_ID],
);
assert.deepEqual(playgroundSelection([option, included], {}), {
  emphasis: false,
  "structure.size": "m",
});
assert.deepEqual(playgroundSelection([option, included], { emphasis: true }), {
  emphasis: true,
  "structure.size": "m",
});
// A default the property doesn't offer falls back to its first offered value.
assert.deepEqual(
  playgroundSelection([{ ...included, defaultOptionId: "xl" }], {}),
  { "structure.size": "s" },
);

// Page facts. Included properties name their structure; own properties don't.
const layer: StructureLayer = {
  id: "base",
  kind: "structureReference",
  structureId: "s-base",
  settings: { size: { mode: "include", optionIds: ["s", "m"] } },
  parts: { "root/box": "p-container" },
};
const sized = { ...included, id: includedPropertyId("base", "size") };
const editor: ComponentEditorData = {
  layers: [layer],
  properties: [option],
  differences: [
    {
      id: "d1",
      target: { kind: "option", propertyId: "emphasis", value: true },
      layer: "/base/root/box",
      field: "visible",
      value: true,
    },
    {
      id: "d2",
      target: { kind: "option", propertyId: "emphasis", value: true },
      layer: "/other/p-icon",
      field: "visible",
      value: false,
    },
    {
      id: "d3",
      target: { kind: "all" },
      layer: "/base/root/box",
      field: "visible",
      value: true,
    },
  ],
  exceptions: [],
  notAllowed: [],
};
const sources = propertySources(
  editor,
  [option, sized],
  new Map([["s-base", "Base"]]),
);
assert.deepEqual([...sources], [[sized.id, "Base"]]);
// An unknown structure still reads as a structure, never as the component's own.
assert.equal(
  propertySources(editor, [sized], new Map()).get(sized.id),
  "Structure",
);

// Option differences map to parts through element keys or part-id path segments;
// differences that apply to every option are not tied to a property.
const identities = {
  identities: { parts: { container: "p-container", icon: "p-icon" } },
} as unknown as Pick<ComponentRecord, "identities">;
const changed = partsChangedBy(identities, editor);
assert.deepEqual([...changed.keys()], ["emphasis"]);
assert.deepEqual([...(changed.get("emphasis") ?? [])], ["container", "icon"]);

// Real data: Action button's isQuiet changes at least one named part.
const real = componentEditorData(record, recipe).editor;
const quiet = real.properties.find((property) => property.name === "isQuiet");
assert.ok(quiet);
for (const parts of partsChangedBy(record, real).values())
  for (const part of parts) assert.ok(record.identities.parts[part]);

// Value choices and defaults: booleans are false then true; variants use option ids.
assert.deepEqual(propertyChoices(option), [
  { value: false, label: "false" },
  { value: true, label: "true" },
]);
assert.deepEqual(propertyChoices(included), [
  { value: "s", label: "Small" },
  { value: "m", label: "Medium" },
]);
assert.equal(propertyDefault(option), false);
assert.equal(propertyDefault(included), "m");

// Part boxes: only nodes with a part name and a position, largest first so
// smaller parts sit on top and stay hoverable.
const boxes = partBoxes([
  { part: "icon", x: 4, y: 4, w: 8, h: 8 },
  { part: "container", x: 0, y: 0, w: 40, h: 16 },
  { x: 0, y: 0, w: 100, h: 100 },
  { part: "label", x: 12, y: 4 },
] as unknown as JsonObject[]);
assert.deepEqual(
  boxes.map((box) => box.part),
  ["container", "icon"],
);

// Live preview: Interaction follows the pointer and keyboard (down, then
// focus, then hover, else the default); other picks are kept.
const interactionId = (label: string) =>
  INTERACTION_PROPERTY.options.find((entry) => entry.name === label)!.id;
const contextId = (label: string) =>
  INTERACTIVE_CONTEXT_PROPERTY.options.find((entry) => entry.name === label)!
    .id;
const liveAxes = [option, INTERACTIVE_CONTEXT_PROPERTY, INTERACTION_PROPERTY];
const livePick = playgroundSelection(liveAxes, {
  [option.id]: true,
  [INTERACTION_PROPERTY_ID]: interactionId("Hover"),
});
const liveState = (live: Partial<typeof NO_INTERACTION>, base = livePick) =>
  liveSelection(liveAxes, base, { ...NO_INTERACTION, ...live })[
    INTERACTION_PROPERTY_ID
  ];
assert.equal(liveState({}), interactionId("Default"));
assert.equal(liveState({ hovered: true }), interactionId("Hover"));
assert.equal(
  liveState({ hovered: true, focused: true }),
  interactionId("Focus"),
);
assert.equal(
  liveState({ hovered: true, focused: true, pressed: true }),
  interactionId("Down"),
);
assert.equal(
  liveSelection(liveAxes, livePick, NO_INTERACTION)[option.id],
  true,
);
// A disabled component ignores input; a state it doesn't offer keeps the default.
const disabledPick = {
  ...livePick,
  [INTERACTIVE_CONTEXT_PROPERTY_ID]: contextId("Disabled"),
};
assert.ok(isDisabledSelection(disabledPick));
assert.ok(!isDisabledSelection(livePick));
assert.equal(
  liveState({ hovered: true, pressed: true }, disabledPick),
  interactionId("Default"),
);
const noDown = {
  ...INTERACTION_PROPERTY,
  options: INTERACTION_PROPERTY.options.filter(
    (entry) => entry.name !== "Down",
  ),
};
assert.equal(
  liveSelection([noDown], livePick, { ...NO_INTERACTION, pressed: true })[
    INTERACTION_PROPERTY_ID
  ],
  interactionId("Default"),
);
// Without an Interaction property the selection is unchanged.
assert.equal(
  liveSelection([option], livePick, { ...NO_INTERACTION, hovered: true }),
  livePick,
);

// Preloading: the playground view draws every combination, state axes
// included, keyed so any selection the page builds finds its drawing.
const states = [INTERACTIVE_CONTEXT_PROPERTY, INTERACTION_PROPERTY];
const preload = componentEditorSamples(
  record,
  { ...real, properties: [option, included, ...states] },
  recipe,
  {
    view: "playground",
  },
);
const total = combinationCount([option, included, ...states]);
assert.equal(
  total,
  2 * 2 * states.reduce((n, p) => n * propertyValues(p).length, 1),
);
assert.equal(preload.samples.length, total);
assert.equal(new Set(preload.samples.map((item) => item.key)).size, total);
const picked = playgroundSelection([option, included, ...states], {
  [INTERACTION_PROPERTY_ID]: propertyValues(INTERACTION_PROPERTY).at(-1)!,
  emphasis: true,
});
assert.ok(preload.samples.some((item) => item.key === selectionKey(picked)));
// Keys ignore the order ids were added in.
assert.equal(
  selectionKey({ a: "x", b: true }),
  selectionKey({ b: true, a: "x" }),
);
// Past the limit only the requested selection is drawn.
const wide: OptionProperty = {
  id: "wide",
  kind: "variant",
  name: "Wide",
  classification: {},
  defaultOptionId: "o0",
  options: Array.from({ length: PLAYGROUND_LIMIT }, (_, i) => ({
    id: `o${i}`,
    name: `O${i}`,
    classification: {},
  })),
};
const capped = componentEditorSamples(
  record,
  { ...real, properties: [option, wide] },
  recipe,
  {
    view: "playground",
    selection: { emphasis: true, wide: "o7" },
  },
);
assert.deepEqual(
  capped.samples.map((item) => item.key),
  [selectionKey({ emphasis: true, wide: "o7" })],
);

// Loader: chosen from the root of the first structure the component uses.
const LIST_TERM = "8de84d9d-f5b9-41fb-a714-1a64e970aca1";
const structure = (
  conceptId: string,
  extra: Partial<Structure> = {},
): Structure => ({ conceptId, name: conceptId, properties: [], ...extra });
const usesStructure = (structureId: string): StructureLayer => ({
  id: `layer-${structureId}`,
  kind: "structureReference",
  structureId,
  settings: {},
});
const loaderStructures = [
  structure("list-root", {
    nameRef: { categoryId: "structure", termId: LIST_TERM },
  }),
  structure("list-row", { parentStructureId: "list-root" }),
  structure("plain"),
  structure("loop-a", { parentStructureId: "loop-b" }),
  structure("loop-b", { parentStructureId: "loop-a" }),
];
assert.equal(playgroundLoaderKind(undefined, loaderStructures), "base");
assert.equal(playgroundLoaderKind({ layers: [] }, loaderStructures), "base");
assert.equal(
  playgroundLoaderKind(
    { layers: [usesStructure("list-root")] },
    loaderStructures,
  ),
  "list",
);
// A nested structure walks up to its root.
assert.equal(
  playgroundLoaderKind(
    { layers: [usesStructure("list-row")] },
    loaderStructures,
  ),
  "list",
);
assert.equal(
  playgroundLoaderKind({ layers: [usesStructure("plain")] }, loaderStructures),
  "base",
);
assert.equal(
  playgroundLoaderKind({ layers: [usesStructure("loop-a")] }, loaderStructures),
  "base",
);
assert.equal(
  playgroundLoaderKind(
    { layers: [usesStructure("missing")] },
    loaderStructures,
  ),
  "base",
);
// Top-level structures win over ones inside layouts.
assert.equal(
  playgroundLoaderKind(
    {
      layers: [
        {
          id: "wrap",
          kind: "layout",
          name: "Wrap",
          direction: "vertical",
          children: [usesStructure("list-root")],
        },
        usesStructure("plain"),
      ],
    },
    loaderStructures,
  ),
  "base",
);
assert.equal(
  playgroundLoaderKind(
    {
      layers: [
        {
          id: "wrap",
          kind: "layout",
          name: "Wrap",
          direction: "vertical",
          children: [usesStructure("list-root")],
        },
      ],
    },
    loaderStructures,
  ),
  "list",
);

// Sweep order: horizontal edges top to bottom, then vertical edges, then type
// guides, then parts, all before the loop fades out.
for (const kind of ["base", "list"] as const) {
  const layout = loaderLayout(kind);
  const edges = layout.lines.filter((line) => line.role === "edge");
  const firstV = edges.findIndex((line) => line.axis === "v");
  assert.ok(firstV > 0);
  assert.ok(edges.slice(firstV).every((line) => line.axis === "v"));
  for (const group of [edges.slice(0, firstV), edges.slice(firstV)]) {
    assert.deepEqual(
      group.map((line) => line.pos),
      [...group.map((line) => line.pos)].sort((a, b) => a - b),
    );
  }
  const keys = new Set(layout.lines.map((line) => line.key));
  assert.equal(keys.size, layout.lines.length);
  const lastLine = Math.max(...layout.lines.map((line) => line.start));
  const firstShape = Math.min(...layout.shapes.map((shape) => shape.start));
  assert.ok(firstShape > lastLine);
  const lastShape = Math.max(...layout.shapes.map((shape) => shape.start));
  assert.ok(lastShape + layout.draw < layout.fadeStart);
  assert.ok(layout.fadeStart < layout.fadeEnd && layout.fadeEnd < layout.total);
  // Edge lines stay close to the layout.
  for (const line of edges) {
    assert.equal(line.from, -layout.overshoot);
  }
}
assert.ok(
  loaderLayout("list").shapes.length > loaderLayout("base").shapes.length,
);

console.log("component-playground: ok");
