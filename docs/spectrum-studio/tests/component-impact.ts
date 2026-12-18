// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  createDefaultSnapshot,
  createNumericValidationStore,
} from "../src/features/edit-session/state";
import { componentEditorRequest } from "../src/features/edit-session/editorPreviewWork";
import { exportComponentRecipe } from "../src/features/components/recipeExport";
import type { JsonObject } from "../src/features/components/model";
import { computeComparison } from "../src/features/changelog/computeComparison";
import {
  componentImpactForSnapshots,
  summarizeComponentImpact,
} from "../src/features/impact/componentImpact";
import {
  componentImpactRows,
  componentImpactSegments,
} from "../src/features/impact/segments";
import type { ComponentsDocument } from "../src/features/components/model";
import type { ComponentToken } from "../src/features/components/references";
import { ColorOutputError } from "../src/features/color-system/outputContrast";

interface TestAssignment {
  id: string;
  ref?: string;
  value?: string;
}
const documentOf = (
  components: { id: string; name: string; assignments: TestAssignment[] }[],
) =>
  ({
    schemaVersion: 2,
    components: components.map((component) => ({
      id: component.id,
      declaration: { displayName: component.name },
      assignments: component.assignments.map((row) =>
        row.ref !== undefined
          ? { id: row.id, $ref: row.ref }
          : { id: row.id, value: row.value },
      ),
    })),
  }) as unknown as ComponentsDocument;
const tokensOf = (values: Record<string, string>) =>
  new Map(
    Object.entries(values).map(([id, value]) => [
      id,
      { id, value } as unknown as ComponentToken,
    ]),
  );

const shippedTokens = tokensOf({ a: "8px", b: "12px", c: "red" });
const shippedDoc = documentOf([
  {
    id: "c1",
    name: "Button",
    assignments: [
      { id: "1", ref: "a" },
      { id: "2", ref: "a" },
      { id: "3", ref: "a" },
      { id: "4", ref: "b" },
      { id: "5", value: "4px" },
    ],
  },
  {
    id: "c2",
    name: "Menu",
    assignments: [
      { id: "6", ref: "b" },
      { id: "7", ref: "c" },
    ],
  },
]);

// Nothing changed: zero affected, with the denominator counting every assignment, literals included.
const unchanged = summarizeComponentImpact(
  shippedDoc,
  shippedDoc,
  shippedTokens,
  shippedTokens,
);
assert.deepEqual([unchanged.affected.count, unchanged.affected.total], [0, 7]);
assert.deepEqual(
  unchanged.components.map((row) => [
    row.name,
    row.affected.count,
    row.affected.total,
  ]),
  [
    ["Button", 0, 5],
    ["Menu", 0, 2],
  ],
);

// Every reference counts: one token used three times in one component weighs three.
const changedA = summarizeComponentImpact(
  shippedDoc,
  shippedDoc,
  shippedTokens,
  tokensOf({ a: "9px", b: "12px", c: "red" }),
);
assert.deepEqual([changedA.affected.count, changedA.affected.total], [3, 7]);
assert.deepEqual(
  changedA.components.map((row) => row.affected.count),
  [3, 0],
);
const changedB = summarizeComponentImpact(
  shippedDoc,
  shippedDoc,
  shippedTokens,
  tokensOf({ a: "8px", b: "13px", c: "red" }),
);
assert.deepEqual(
  changedB.components.map((row) => row.affected.count),
  [1, 1],
  "A token shared by two components affects both.",
);

// More components dilute the same change: the denominator is every assignment in every component.
const manyDoc = documentOf([
  ...shippedDoc.components.map((component) => ({
    id: component.id,
    name: component.declaration.displayName,
    assignments: component.assignments.map((row) =>
      "$ref" in row
        ? { id: row.id, ref: row.$ref }
        : { id: row.id, value: String(row.value) },
    ),
  })),
  {
    id: "c3",
    name: "Tabs",
    assignments: [
      { id: "8", ref: "c" },
      { id: "9", ref: "c" },
      { id: "10", value: "1px" },
    ],
  },
]);
const diluted = summarizeComponentImpact(
  manyDoc,
  manyDoc,
  shippedTokens,
  tokensOf({ a: "9px", b: "12px", c: "red" }),
);
assert.deepEqual([diluted.affected.count, diluted.affected.total], [3, 10]);
assert.ok((diluted.affected.fraction ?? 1) < (changedA.affected.fraction ?? 0));

// Literal edits, re-pointing, additions and removals are affected; equal effective values are not.
const edited = documentOf([
  {
    id: "c1",
    name: "Button",
    assignments: [
      { id: "1", ref: "b" },
      { id: "2", ref: "a" },
      { id: "3", ref: "a" },
      { id: "4", value: "12px" },
      { id: "5", value: "5px" },
      { id: "new", value: "2px" },
    ],
  },
  { id: "c2", name: "Menu", assignments: [{ id: "6", ref: "b" }] },
]);
const editedImpact = summarizeComponentImpact(
  shippedDoc,
  edited,
  shippedTokens,
  shippedTokens,
);
// 1 re-pointed to b (8px to 12px), 4 became a literal with the same value (unchanged), 5 literal changed, new added, 7 removed.
assert.deepEqual(
  editedImpact.components.map((row) => [
    row.name,
    row.affected.count,
    row.affected.total,
  ]),
  [
    ["Button", 3, 6],
    ["Menu", 1, 2],
  ],
);
assert.deepEqual(
  [editedImpact.affected.count, editedImpact.affected.total],
  [4, 8],
);

assert.throws(
  () =>
    summarizeComponentImpact(
      shippedDoc,
      shippedDoc,
      shippedTokens,
      tokensOf({ a: "8px", b: "12px" }),
    ),
  /assignment 7 refers to unavailable token c/,
);
assert.throws(
  () =>
    summarizeComponentImpact(
      shippedDoc,
      shippedDoc,
      tokensOf({ a: "8px" }),
      tokensOf({ a: "8px" }),
    ),
  /assignment 4 refers to unavailable token b/,
  "Missing references on both sides must not become zero impact.",
);
const blocked = new ColorOutputError({
  requestedContrast: 7,
  achievableContrast: 4.5,
  gamut: "srgb",
  background: "#ffffff",
  source: "Impact fixture",
});
const blockedTokens = new Map(shippedTokens);
blockedTokens.set("a", {
  id: "a",
  name: "blocked-color",
  property: "color",
  displayValue: "",
  context: {},
  ownerId: "fixture",
  kind: "primitive",
  outputError: blocked,
});
for (const before of [shippedTokens, blockedTokens])
  assert.throws(
    () =>
      summarizeComponentImpact(shippedDoc, shippedDoc, before, blockedTokens),
    (failure) => failure === blocked,
    "Blocked output must preserve its diagnostic, even when both sides are blocked.",
  );

// No component data: zero total, not a percentage.
const empty = summarizeComponentImpact(
  undefined,
  undefined,
  new Map(),
  new Map(),
);
assert.deepEqual(
  [empty.affected.count, empty.affected.total, empty.affected.fraction],
  [0, 0, null],
);

// Segments stack to the headline; rows use each component's own total.
const segments = componentImpactSegments(changedA);
assert.equal(segments.length, 1);
assert.equal(segments[0]!.fraction, changedA.affected.fraction);
assert.deepEqual(
  componentImpactRows(changedA).map((row) => [
    row.label,
    row.ratio.count,
    row.ratio.total,
  ]),
  [
    ["Button", 3, 5],
    ["Menu", 0, 2],
  ],
);

// Real defaults: a foundation edit reaches components, weighted by how often each component references the changed tokens.
const shipped = createDefaultSnapshot();
const none = componentImpactForSnapshots(shipped, structuredClone(shipped));
assert.equal(none.status, "ready");
if (none.status === "ready") {
  assert.equal(none.summary.affected.count, 0);
  const assignments = shipped.components!.components.reduce(
    (sum, component) => sum + component.assignments.length,
    0,
  );
  // The saved Action button editor also counts its exported recipe values.
  assert.ok(none.summary.affected.total > assignments);
}
const working = structuredClone(shipped);
// The Size scale uses the spacing scale type, so shift its base value.
working.size!.scales[0].base = 24;
const impact = componentImpactForSnapshots(shipped, working);
assert.equal(impact.status, "ready");
if (impact.status === "ready") {
  assert.ok(
    impact.summary.affected.count > 0,
    "Editing a Size scale must reach the components that reference its tokens.",
  );
  assert.equal(
    impact.summary.components.reduce((sum, row) => sum + row.affected.count, 0),
    impact.summary.affected.count,
  );
  assert.ok(
    impact.summary.affected.count < impact.summary.affected.total,
    "Components that do not use the changed tokens stay unaffected.",
  );
}
const output = computeComparison(
  { shipped, working, attachments: {} as never },
  () => {},
);
assert.deepEqual(
  output.componentImpact,
  impact,
  "The comparison worker publishes the same component impact.",
);

// Unavailable token data is reported as unavailable, never as zero impact.
const broken = structuredClone(shipped) as unknown as Record<string, unknown>;
broken.elevation = undefined;
const unavailable = componentImpactForSnapshots(
  shipped,
  broken as unknown as typeof shipped,
);
assert.equal(unavailable.status, "unavailable");
const missingSnapshot = structuredClone(shipped);
const missingAssignment = missingSnapshot
  .components!.components.flatMap((component) => component.assignments)
  .find((assignment) => assignment.$ref !== undefined)!;
assert.ok(missingAssignment.$ref);
missingAssignment.$ref = "missing-impact-target";
for (const before of [shipped, missingSnapshot]) {
  const missingImpact = componentImpactForSnapshots(before, missingSnapshot);
  assert.equal(missingImpact.status, "unavailable");
  if (missingImpact.status === "unavailable")
    assert.match(
      missingImpact.error,
      /unavailable token missing-impact-target/,
    );
}
// The shipped Action button is built in the editor on the Base Structure, so
// it counts its exported recipe values too, and a foundation change reaches it
// through Base, not only through its assignments.
const action = shipped.components!.components.find(
  (entry) => entry.declaration.name === "action-button",
)!;
assert.ok(action.editor, "The shipped Action button has a saved editor.");
const builtRow = (result: ReturnType<typeof componentImpactForSnapshots>) => {
  assert.equal(result.status, "ready");
  return result.status === "ready"
    ? result.summary.components.find((row) => row.id === action.id)!
    : undefined!;
};
const builtSame = builtRow(
  componentImpactForSnapshots(shipped, structuredClone(shipped)),
);
assert.equal(builtSame.affected.count, 0);
assert.ok(
  builtSame.affected.total > action.assignments.length,
  "Exported recipe values join the component's denominator.",
);
const larger = structuredClone(shipped);
larger.typography.textSize += 2;
const builtChanged = builtRow(componentImpactForSnapshots(shipped, larger));
const withoutEditor = (snapshot: typeof shipped) => {
  const copy = structuredClone(snapshot);
  for (const entry of copy.components!.components)
    if (entry.id === action.id) delete entry.editor;
  return copy;
};
const plainImpact = componentImpactForSnapshots(
  withoutEditor(shipped),
  withoutEditor(larger),
);
const plainChanged =
  plainImpact.status === "ready"
    ? (plainImpact.summary.components.find((row) => row.id === action.id)
        ?.affected.count ?? 0)
    : 0;
assert.ok(
  builtChanged.affected.count > plainChanged,
  "A text size change reaches the Base Structure values the editor exports.",
);
// Full chain: the text size foundation -> Base -> the Action button's exported
// values. The Action button sets none of these itself, so they all come from
// Base. The preview resolves through the same request.
const exportedParts = (snapshot: typeof shipped) => {
  const store = createNumericValidationStore(snapshot);
  const { recipe } = exportComponentRecipe(
    action,
    action.editor!,
    undefined,
    componentEditorRequest(store, action.editor!),
  );
  return recipe.parts as Record<string, { props: JsonObject }>;
};
const beforeParts = exportedParts(shipped);
const afterParts = exportedParts(larger);
const movedProps = (part: string) => {
  const was = beforeParts[part].props;
  const now = afterParts[part].props;
  return Object.keys(now).filter(
    (prop) => JSON.stringify(now[prop]) !== JSON.stringify(was[prop]),
  );
};
const containerMoved = movedProps("container");
const labelMoved = movedProps("label");
const movedReport = JSON.stringify({ containerMoved, labelMoved });
// Text size moves the label, and Base's Auto block padding with it: the
// padding is what the min height leaves around the text. The min height and
// corner radius stay put.
for (const prop of ["fontSize", "lineHeight"])
  assert.ok(labelMoved.includes(prop), movedReport);
for (const prop of ["paddingBlockStart", "paddingBlockEnd"])
  assert.ok(
    containerMoved.includes(prop),
    `${prop} follows text size through Auto padding. ${movedReport}`,
  );
for (const prop of ["minHeight", "cornerRadius"])
  assert.ok(
    !containerMoved.includes(prop),
    `${prop} does not follow text size. ${movedReport}`,
  );
// The spinner is the size of Base's icon in every variation, so it is written
// as the icon's own values (as authored entries, without the Structure's
// priority) rather than a separate relationship.
const withoutPriority = (value: unknown) =>
  (value as JsonObject[]).map(({ priority: _priority, ...entry }) => entry);
for (const prop of ["width", "height"])
  assert.deepEqual(
    afterParts.progress.props[prop],
    withoutPriority(afterParts.icon.props[prop]),
    `The spinner ${prop} follows the icon.`,
  );
for (const prop of [
  "cornerRadius",
  "direction",
  "paddingBlockStart",
  "minHeight",
])
  assert.ok(
    prop in afterParts.container.props,
    `Base supplies the container's ${prop}.`,
  );

console.log(
  "component impact: weighting, denominator, edits, unavailable data, editor values and comparison wiring passed",
);
