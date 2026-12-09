// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  componentVisualData,
  componentVisualOptions,
  componentVisualRecipe,
  componentVisualTarget,
  editComponentVisualPart,
  emptyComponentPreview,
  isComponentVisualData,
  assertComponentVisualSources,
  componentVisualPropertyOperations,
  assertComponentVisualProperties,
} from "../src/features/components/visualModel";
import {
  projectComponentVisualSample,
  visualObject,
  type ComponentProjectionContext,
} from "../src/features/components/visualProjection";
import type { ComponentRecord } from "../src/features/components/model";
import type { StyleRecipe } from "../src/features/styles/model";
import type { StyleRow } from "../src/features/styles/generation";

const component: ComponentRecord = {
  id: "action-button",
  declaration: {
    $id: "https://example.test/action-button",
    name: "action-button",
    displayName: "Action button",
    meta: {
      category: "actions",
      documentationUrl: "https://example.test/action-button",
    },
  },
  identities: { parts: {}, options: {}, states: {} },
  optionOrder: [],
  assignments: [],
};
const context: ComponentProjectionContext = {
  references: [],
  structure: () => ({ styles: {}, issues: [] }),
  styles: [],
  styleRows: [],
  styleIssues: [],
};
const pristine = structuredClone(componentVisualRecipe);
const initial = componentVisualData(component);
assert.equal(
  component.visual,
  undefined,
  "Reading native properties does not author data.",
);
assert.equal(componentVisualOptions(initial, emptyComponentPreview).size, "m");
assert.deepEqual(
  projectComponentVisualSample(component, emptyComponentPreview, context)
    .recipe,
  pristine,
);
assert.equal(
  componentVisualTarget(initial, {
    ...emptyComponentPreview,
    activePropertyId: "isQuiet",
  }),
  null,
);

let editor = editComponentVisualPart(initial, "container", null, {
  structureId: "layout",
});
let height = 32;
const layoutContext: ComponentProjectionContext = {
  ...context,
  structure: () => ({ styles: { height, gap: 8 }, issues: [] }),
};
const project = () =>
  projectComponentVisualSample(
    { ...component, visual: editor },
    emptyComponentPreview,
    layoutContext,
  );
const before = project();
height = 48;
const after = project();
const props = (result: typeof before, part: string) =>
  visualObject(visualObject(visualObject(result.recipe.parts)[part]).props);
assert.notDeepEqual(
  props(before, "container").height,
  props(after, "container").height,
  "An upstream Structure change reaches the recipe consumed by the renderer.",
);
assert.deepEqual(
  props(before, "label"),
  props(after, "label"),
  "Unbound layers keep repository data.",
);
assert.deepEqual(
  componentVisualRecipe,
  pristine,
  "Projection does not mutate canonical recipes.",
);
const hug = projectComponentVisualSample(
  { ...component, visual: editor },
  emptyComponentPreview,
  {
    ...context,
    structure: () => ({ styles: { height: "max-content" }, issues: [] }),
  },
);
assert.equal(
  props(hug, "container").height,
  undefined,
  "Hug removes the fixed native height instead of injecting CSS.",
);
const fill = projectComponentVisualSample(
  { ...component, visual: editor },
  emptyComponentPreview,
  {
    ...context,
    structure: () => ({
      styles: {
        width: "100%",
        borderTopLeftRadius: 2,
        borderTopRightRadius: 8,
      },
      issues: [],
    }),
  },
);
assert.ok(fill.issues.some((issue) => issue.includes("containing frame")));
const corners = props(fill, "container");
assert.equal(
  visualObject(
    (Array.isArray(corners.cornerRadiusStartStart)
      ? corners.cornerRadiusStartStart
      : []
    ).at(-1),
  ).value,
  2,
);
assert.equal(
  visualObject(
    (Array.isArray(corners.cornerRadiusStartEnd)
      ? corners.cornerRadiusStartEnd
      : []
    ).at(-1),
  ).value,
  8,
);
const padded = projectComponentVisualSample(
  { ...component, visual: editor },
  emptyComponentPreview,
  {
    ...context,
    structure: () => ({
      styles: { paddingTop: 7, paddingBottom: 9, maxWidth: 200 },
      issues: [],
    }),
  },
);
const paddings = props(padded, "container");
assert.ok(Array.isArray(paddings.paddingBlockStart));
assert.equal(visualObject(paddings.paddingBlockStart.at(-1)).value, 7);
assert.equal(paddings.paddingTop, undefined);
assert.ok(padded.issues.some((issue) => issue.includes("maximum dimensions")));

const quiet = {
  ...emptyComponentPreview,
  activePropertyId: "isQuiet",
  booleans: { isQuiet: true },
};
const target = componentVisualTarget(editor, quiet)!;
editor = editComponentVisualPart(editor, "container", target, {
  props: { gap: { value: 17 } },
});
const difference = projectComponentVisualSample(
  { ...component, visual: editor },
  quiet,
  layoutContext,
);
const gap = props(difference, "container").gap;
assert.ok(Array.isArray(gap));
assert.equal(visualObject(gap.at(-1)).value, 17);
assert.notDeepEqual(
  props(project(), "container").gap,
  props(difference, "container").gap,
);
editor = editComponentVisualPart(editor, "container", target, {
  structureId: null,
});
const unbound = projectComponentVisualSample(
  { ...component, visual: editor },
  quiet,
  layoutContext,
);
assert.deepEqual(
  props(unbound, "container").height,
  visualObject(pristine.parts.container.props).height,
  "An option can explicitly return to repository values instead of inheriting the base source.",
);
assert.ok(
  isComponentVisualData(JSON.parse(JSON.stringify(editor))),
  "Explicit unbinding survives JSON persistence.",
);
assert.throws(
  () =>
    assertComponentVisualSources([{ ...component, visual: editor }], [], []),
  /uses this Structure/,
);
assert.doesNotThrow(() =>
  assertComponentVisualSources(
    [{ ...component, visual: editor }],
    [{ conceptId: "layout" }],
    [],
  ),
);

editor = editComponentVisualPart(initial, "label", null, {
  props: { fontSize: { $ref: "font" } },
});
const boundToken = projectComponentVisualSample(
  { ...component, visual: editor },
  emptyComponentPreview,
  context,
);
assert.ok(
  boundToken.issues.some((issue) => issue.includes("token is unavailable")),
);
const custom = {
  ...initial,
  properties: [
    ...initial.properties,
    {
      kind: "boolean" as const,
      id: "extra",
      name: "Extra",
      defaultValue: false,
    },
  ],
};
const customEdited = editComponentVisualPart(
  custom,
  "container",
  "extra:true",
  { props: { gap: { value: 12 } } },
);
const removed = componentVisualPropertyOperations.removeBooleanProperty(
  customEdited,
  "extra",
);
assert.equal(removed.differences["extra:true"], undefined);
assert.throws(
  () =>
    componentVisualPropertyOperations.removeBooleanProperty(initial, "isQuiet"),
  /Repository properties/,
);
assert.throws(
  () =>
    assertComponentVisualProperties({
      ...customEdited,
      properties: customEdited.properties.map((property) =>
        property.id === "extra" && property.kind === "boolean"
          ? { ...property, defaultValue: true }
          : property,
      ),
    }),
  /Reset this option/,
  "Changing a Boolean default cannot silently discard its existing differences.",
);

const style: StyleRecipe = {
  id: "style",
  kind: "background",
  name: { categoryId: "property", termId: "fill" },
  classification: {},
  appearance: { color: { kind: "single", binding: { value: "#fff" } } },
  options: [],
  differences: {},
  applications: [],
};
const row = (value: string, extra: Partial<StyleRow> = {}): StyleRow => ({
  conceptId: value,
  recipeId: style.id,
  key: value,
  name: value,
  classification: {},
  property: "color",
  value,
  unit: "",
  optionIds: [],
  context: {},
  modeKey: "",
  token: { uuid: value, name: {}, value },
  ...extra,
});
const styleEditor = editComponentVisualPart(initial, "container", null, {
  styleId: style.id,
});
const styled = (rows: StyleRow[]) =>
  projectComponentVisualSample(
    { ...component, visual: styleEditor },
    emptyComponentPreview,
    { ...context, styles: [style], styleRows: rows },
  );
const states = styled([
  row("#fff"),
  row("#000", {
    outputId: "hover",
    token: { uuid: "hover", name: { state: "hover" }, value: "#000" },
  }),
]);
const fills = props(states, "container").fill;
assert.ok(Array.isArray(fills));
const applied = fills.slice(-2).map(visualObject);
assert.ok(
  Number(applied[1].priority) > Number(applied[0].priority),
  "State outputs outrank the Style baseline.",
);
assert.deepEqual(applied[1].when, { states: ["hover"] });
assert.ok(
  styled([row("#000", { outputId: "missing-condition" })]).issues.some(
    (issue) => issue.includes("state condition"),
  ),
);
assert.ok(
  styled([
    row("#fff", { familyId: "a" }),
    row("#000", { familyId: "b" }),
  ]).issues.some((issue) => issue.includes("Choose a color family")),
);
const ambiguous = styled([row("#fff"), row("#000")]);
assert.ok(ambiguous.issues.some((issue) => issue.includes("several values")));
assert.deepEqual(
  props(ambiguous, "container").fill,
  pristine.parts.container.props.fill,
  "Conflicting Style rows do not silently choose the last value.",
);
assert.ok(
  styled([
    row("#000", {
      outputId: "unknown",
      token: { uuid: "unknown", name: { state: "unknown" }, value: "#000" },
    }),
  ]).issues.some((issue) => issue.includes("state condition")),
);
const textEditor = editComponentVisualPart(initial, "label", null, {
  styleId: style.id,
});
const inapplicable = projectComponentVisualSample(
  { ...component, visual: textEditor },
  emptyComponentPreview,
  { ...context, styles: [style], styleRows: [row("#000")] },
);
assert.ok(
  inapplicable.issues.some((issue) => issue.includes("does not apply")),
);
assert.deepEqual(props(inapplicable, "label"), pristine.parts.label.props);
const textStyle: StyleRecipe = { ...style, kind: "text" };
const relative = projectComponentVisualSample(
  { ...component, visual: textEditor },
  emptyComponentPreview,
  {
    ...context,
    styles: [textStyle],
    styleRows: [
      row("1.5", { property: "lineHeight", value: 1.5, unit: "multiplier" }),
    ],
  },
);
assert.ok(relative.issues.some((issue) => issue.includes("relative units")));
assert.deepEqual(
  props(relative, "label").lineHeight,
  pristine.parts.label.props.lineHeight,
);
assert.deepEqual(pristine, componentVisualRecipe);
console.log(
  "Component visuals: canonical neutrality, upstream projection, option isolation, explicit unbinding, source protection and Style states passed.",
);
