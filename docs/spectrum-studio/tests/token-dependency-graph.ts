// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  aliasRowTokenIds,
  buildTokenDependencyGraph,
  directAliases,
  ownerKindLabel,
  placedStructureIds,
  tokenComponentAssignments,
  tokenReferenceEdges,
  type GraphComponentSource,
  type GraphTokenSource,
} from "../src/features/tokens/dependencyGraph";
import {
  GRAPH_COLUMN_GAP,
  layoutTokenDependencyGraph,
} from "../src/features/tokens/dependencyGraphLayout";

type Row = Parameters<typeof tokenReferenceEdges>[0][number];

// base <- semantic <- alias-a / alias-b (via alias row) <- deep <- deeper <- too-deep
const tokens: GraphTokenSource[] = [
  { id: "palette", name: "gray-100" },
  { id: "base", name: "gray-200", referenceId: "palette" },
  { id: "semantic", name: "background-color", referenceId: "base" },
  { id: "alias-a", name: "button-background", referenceId: "semantic" },
  {
    id: "alias-b",
    name: "accordion-background",
    alias: { $ref: "semantic-row" },
  },
  { id: "deep", name: "button-background-hover", referenceId: "alias-a" },
  { id: "deeper", name: "button-background-down", referenceId: "deep" },
  { id: "too-deep", name: "button-background-focus", referenceId: "deeper" },
  { id: "unrelated", name: "unrelated" },
];
const rows: Row[] = [
  { id: "semantic-row", rowId: "semantic-row-id", token: { id: "semantic" } },
  {
    id: "alias-a-row",
    rowId: "alias-a-row-id",
    token: { id: "alias-a", referenceId: "semantic" },
  },
];
const components: GraphComponentSource[] = [
  {
    id: "button",
    declaration: { displayName: "Button" },
    assignments: [
      { id: "fill", $ref: "alias-a-row" },
      { id: "hover", $ref: "deep" },
    ],
  },
  {
    id: "accordion",
    declaration: { displayName: "Accordion" },
    assignments: [{ id: "fill", $ref: "alias-b" }],
  },
  {
    id: "card",
    declaration: { displayName: "Card" },
    assignments: [{ id: "fill", $ref: "unrelated" }],
  },
];

const rowTokenIds = aliasRowTokenIds(rows);
const edges = tokenReferenceEdges(rows);
const build = (
  tokenId: string,
  extra: Partial<Parameters<typeof buildTokenDependencyGraph>[0]> = {},
) =>
  buildTokenDependencyGraph({
    tokenId,
    tokens,
    rowTokenIds,
    edges,
    components,
    ...extra,
  });

// The inspector's alias list agrees with the graph's first alias level.
assert.deepEqual(
  directAliases("semantic", tokens, rowTokenIds).map((token) => token.id),
  ["alias-a", "alias-b"],
);

const graph = build("semantic")!;
assert.deepEqual(
  graph.upstream,
  ["palette", "base"],
  "upstream chain is nearest last",
);
assert.deepEqual(
  graph.downstream,
  [["alias-b", "alias-a"], ["deep"], ["deeper"]],
  "depth stops at 3 and levels sort by name",
);
assert.ok(!graph.downstream.flat().includes("too-deep"));
assert.deepEqual(
  graph.columns.map((column) => column.label),
  [
    "Value from, level 2",
    "Value from",
    "This token",
    "Aliased by",
    "Aliased by, level 2",
    "Aliased by, level 3",
    "Used by components",
  ],
);
assert.deepEqual(graph.components, [
  { id: "accordion", label: "Accordion", via: ["alias-b"], viaOwners: [] },
  { id: "button", label: "Button", via: ["alias-a", "deep"], viaOwners: [] },
]);
assert.equal(graph.tokenCount, 7);
assert.equal(graph.componentCount, 2);
assert.ok(
  graph.edges.some(
    (edge) =>
      edge.from === "token:base" && edge.to === "token:semantic" && edge.onPath,
  ),
);
assert.ok(
  graph.edges.some(
    (edge) =>
      edge.from === "token:semantic" &&
      edge.to === "token:alias-b" &&
      edge.onPath,
  ),
);
assert.ok(
  graph.edges.some(
    (edge) =>
      edge.from === "token:deep" &&
      edge.to === "component:button" &&
      !edge.onPath,
  ),
);

// Selecting a leaf: no aliases and no components.
const leaf = build("unrelated", { components: [] })!;
assert.deepEqual(
  leaf.columns.map((column) => column.kind),
  ["selected"],
);
assert.equal(leaf.edges.length, 0);
assert.equal(build("missing"), undefined);

// Cycles stay finite.
const cyclic: GraphTokenSource[] = [
  { id: "x", name: "x", referenceId: "y" },
  { id: "y", name: "y", referenceId: "x" },
];
const loop = buildTokenDependencyGraph({
  tokenId: "x",
  tokens: cyclic,
  rowTokenIds: new Map(),
  edges: tokenReferenceEdges([]),
  components: [],
})!;
assert.deepEqual(loop.upstream, ["y"]);
assert.deepEqual(loop.downstream, []);

// Column cap adds a "+N more" node and expansion lifts it.
const many: GraphTokenSource[] = [
  { id: "root", name: "root" },
  ...Array.from({ length: 30 }, (_, index) => ({
    id: `c${index}`,
    name: `child-${String(index).padStart(2, "0")}`,
    referenceId: "root",
  })),
];
const wide = buildTokenDependencyGraph({
  tokenId: "root",
  tokens: many,
  rowTokenIds: new Map(),
  edges: tokenReferenceEdges([]),
  components: [],
})!;
const first = wide.columns.find((column) => column.id === "downstream-1")!;
assert.equal(first.total, 30);
assert.equal(first.nodes.length, 25);
assert.deepEqual(first.nodes.at(-1), {
  id: "more:downstream-1",
  kind: "more",
  columnId: "downstream-1",
  hidden: 6,
  label: "+6 more",
});
assert.ok(wide.edges.some((edge) => edge.to === "more:downstream-1"));
const open = buildTokenDependencyGraph({
  tokenId: "root",
  tokens: many,
  rowTokenIds: new Map(),
  edges: tokenReferenceEdges([]),
  components: [],
  expanded: new Set(["downstream-1"]),
})!;
assert.equal(
  open.columns.find((column) => column.id === "downstream-1")!.nodes.length,
  30,
);

// Changing an upstream alias updates the graph; unrelated tokens are unchanged.
const rewired = tokens.map((token) =>
  token.id === "alias-a" ? { ...token, referenceId: "unrelated" } : token,
);
const after = buildTokenDependencyGraph({
  tokenId: "semantic",
  tokens: rewired,
  rowTokenIds,
  edges,
  components,
})!;
assert.deepEqual(after.downstream, [["alias-b"]]);
const unrelatedAfter = buildTokenDependencyGraph({
  tokenId: "unrelated",
  tokens: rewired,
  rowTokenIds,
  edges,
  components,
})!;
assert.deepEqual(unrelatedAfter.downstream.flat(), [
  "alias-a",
  "deep",
  "deeper",
]);

// Dialog assignments use the same reach rule as the inspector's usage count.
assert.deepEqual(tokenComponentAssignments("semantic", edges, components), [
  { id: "button", label: "Button", assignmentIds: ["fill"] },
]);

// Layout: columns left to right, edges join right edge to left edge.
const layout = layoutTokenDependencyGraph(graph);
assert.equal(layout.columns.length, graph.columns.length);
for (let index = 1; index < layout.columns.length; index++) {
  const previous = layout.columns[index - 1];
  assert.ok(
    Math.abs(
      layout.columns[index].x -
        (previous.x + previous.width + GRAPH_COLUMN_GAP),
    ) < 1e-6,
  );
}
assert.equal(layout.edges.length, graph.edges.length);
assert.ok(layout.edges.every((edge) => edge.path.startsWith("M ")));
assert.ok(layout.width > 0 && layout.height > 0);

// Structures and Styles: primitive -> Structure -> generated tokens.
const button = { kind: "structure" as const, id: "s-button", label: "Button" };
const field = { kind: "structure" as const, id: "s-field", label: "Field" };
const authored: GraphTokenSource[] = [
  { id: "size-100", name: "size-100" },
  { id: "size-200", name: "size-200" },
  { id: "gray-800", name: "gray-800" },
  {
    id: "button-height",
    name: "button-height",
    referenceId: "size-100",
    owner: button,
  },
  {
    id: "button-padding",
    name: "button-padding",
    referenceId: "size-200",
    owner: button,
  },
  {
    id: "field-height",
    name: "field-height",
    referenceId: "size-100",
    owner: field,
  },
  {
    id: "field-alias",
    name: "field-alias",
    referenceId: "button-height",
    owner: field,
  },
  {
    id: "body-color",
    name: "body-color",
    referenceId: "gray-800",
    owner: { kind: "style", id: "r-body", label: "Body" },
  },
];
const placing: GraphComponentSource[] = [
  {
    id: "btn",
    declaration: { displayName: "Action button" },
    assignments: [],
    structureIds: placedStructureIds(
      ["s-wrap"],
      [
        {
          conceptId: "s-wrap",
          elements: [{ kind: "structureReference", structureId: "s-button" }],
        },
        { conceptId: "s-button" },
        { conceptId: "s-label", parentStructureId: "s-button" },
      ],
    ),
  },
  {
    id: "other",
    declaration: { displayName: "Other" },
    assignments: [],
    structureIds: ["s-elsewhere"],
  },
];
const owned = (
  tokenId: string,
  extra: Partial<Parameters<typeof buildTokenDependencyGraph>[0]> = {},
) =>
  buildTokenDependencyGraph({
    tokenId,
    tokens: authored,
    rowTokenIds: new Map(),
    edges: tokenReferenceEdges([]),
    components: placing,
    ...extra,
  })!;

// placedStructureIds follows references and child layouts.
assert.deepEqual(placing[0].structureIds, ["s-wrap", "s-button", "s-label"]);

const fromPrimitive = owned("size-100");
assert.deepEqual(
  fromPrimitive.columns.map((column) => [column.kind, column.label]),
  [
    ["selected", "This token"],
    ["owners", "Created by"],
    ["downstream", "Aliased by"],
    ["downstream", "Aliased by, level 2"],
    ["components", "Used by components"],
  ],
);
assert.deepEqual(fromPrimitive.owners, [
  "structure:s-button",
  "structure:s-field",
]);
const createdBy = fromPrimitive.columns[1].nodes;
assert.deepEqual(
  createdBy.map((node) => node.id),
  ["structure:s-button", "structure:s-field"],
);
assert.deepEqual(createdBy[0], {
  id: "structure:s-button",
  kind: "owner",
  ownerKind: "structure",
  ownerId: "s-button",
  label: "Button",
  generated: 2,
});
const hasEdge = (graph: ReturnType<typeof owned>, from: string, to: string) =>
  graph.edges.some((edge) => edge.from === from && edge.to === to);
assert.ok(hasEdge(fromPrimitive, "token:size-100", "structure:s-button"));
assert.ok(hasEdge(fromPrimitive, "structure:s-button", "token:button-height"));
assert.ok(
  !hasEdge(fromPrimitive, "token:size-100", "token:button-height"),
  "generated tokens link through their owner",
);
// An owner shows once even when its tokens appear at two levels.
assert.equal(
  fromPrimitive.columns.filter((column) =>
    column.nodes.some((node) => node.id === "structure:s-field"),
  ).length,
  1,
);
assert.ok(hasEdge(fromPrimitive, "structure:s-field", "token:field-alias"));
// Components link through the Structures their layers place.
assert.deepEqual(fromPrimitive.components, [
  {
    id: "btn",
    label: "Action button",
    via: [],
    viaOwners: ["structure:s-button"],
  },
]);
assert.ok(hasEdge(fromPrimitive, "structure:s-button", "component:btn"));

// Selecting a generated token: primitive, then its owner, then the token.
const generated = owned("button-height", { components: [] });
assert.deepEqual(
  generated.columns.slice(0, 3).map((column) => column.kind),
  ["upstream", "owners", "selected"],
);
assert.ok(
  generated.edges.some(
    (edge) =>
      edge.from === "token:size-100" &&
      edge.to === "structure:s-button" &&
      edge.onPath,
  ),
);

// Centering a Structure: what it reads, the Structure itself, what it creates, then aliases.
assert.ok(
  !generated.columns
    .find((column) => column.id === "selected")!
    .nodes.some((node) => node.id === "token:button-padding"),
);
const focused = buildTokenDependencyGraph({
  ownerKey: "structure:s-button",
  tokens: authored,
  rowTokenIds: new Map(),
  edges: tokenReferenceEdges([]),
  components: placing,
})!;
assert.deepEqual(
  focused.columns.map((column) => [column.kind, column.label]),
  [
    ["upstream", "Reads from"],
    ["selected", "This Structure"],
    ["downstream", "Creates"],
    ["owners", "Created by"],
    ["downstream", "Aliased by"],
    ["components", "Used by components"],
  ],
);
assert.equal(focused.focusId, "structure:s-button");
assert.equal(focused.tokenId, undefined);
assert.deepEqual(focused.owner, button);
assert.deepEqual(focused.upstream, ["size-100", "size-200"]);
assert.deepEqual(focused.generated, ["button-height", "button-padding"]);
assert.deepEqual(focused.downstream, [["field-alias"]]);
assert.ok(
  focused.edges.some(
    (edge) =>
      edge.from === "token:size-100" &&
      edge.to === "structure:s-button" &&
      edge.onPath,
  ),
);
assert.ok(
  focused.edges.some(
    (edge) =>
      edge.from === "structure:s-button" &&
      edge.to === "token:button-padding" &&
      edge.onPath,
  ),
);
assert.ok(
  focused.edges.some(
    (edge) =>
      edge.from === "structure:s-field" &&
      edge.to === "token:field-alias" &&
      !edge.onPath,
  ),
);
assert.ok(
  focused.edges.some(
    (edge) =>
      edge.from === "structure:s-button" &&
      edge.to === "component:btn" &&
      edge.onPath,
  ),
);
assert.equal(focused.tokenCount, 5);
// A Structure that creates no tokens, or an unknown one, has no graph.
assert.equal(
  buildTokenDependencyGraph({
    ownerKey: "structure:s-elsewhere",
    tokens: authored,
    rowTokenIds: new Map(),
    edges: tokenReferenceEdges([]),
    components: placing,
  }),
  undefined,
);
assert.equal(
  buildTokenDependencyGraph({
    tokens: authored,
    rowTokenIds: new Map(),
    edges: tokenReferenceEdges([]),
    components: placing,
  }),
  undefined,
);
assert.equal(
  layoutTokenDependencyGraph(focused).edges.length,
  focused.edges.length,
);

// Style owners work the same way.
const styled = owned("gray-800", { components: [] });
assert.deepEqual(styled.owners, ["style:r-body"]);
assert.ok(hasEdge(styled, "token:gray-800", "style:r-body"));
assert.ok(hasEdge(styled, "style:r-body", "token:body-color"));
assert.equal(
  layoutTokenDependencyGraph(styled).edges.length,
  styled.edges.length,
);

// Rules sit between the owner and the token they shaped.
const accent = { kind: "style" as const, id: "r-accent", label: "Accent" };
const states = { id: "rule-states", label: "Interaction states" };
const pill = { kind: "structure" as const, id: "s-pill", label: "Pill" };
const ruled: GraphTokenSource[] = [
  { id: "blue-800", name: "blue-800" },
  {
    id: "accent-default",
    name: "accent-default",
    referenceId: "blue-800",
    owner: accent,
  },
  {
    id: "accent-focus",
    name: "accent-focus",
    referenceId: "blue-800",
    owner: accent,
    rules: [{ ...states, outputId: "focus", outputLabel: "Focus" }],
  },
  {
    id: "accent-hover",
    name: "accent-hover",
    referenceId: "blue-800",
    owner: accent,
    rules: [{ ...states, outputId: "hover", outputLabel: "Hover" }],
  },
  { id: "size-50", name: "size-50" },
  {
    id: "pill-height",
    name: "pill-height",
    referenceId: "size-50",
    owner: pill,
    rules: [
      {
        id: "rule-tshirt",
        label: "T-shirt sizes",
        outputId: "m",
        outputLabel: "M",
      },
      { id: "rule-round", label: "Round to 2" },
    ],
  },
  { id: "teal-300", name: "teal-300" },
  {
    id: "teal-role-300",
    name: "teal-role-300",
    referenceId: "teal-300",
    owner: { kind: "color-role", id: "role-teal", label: "Teal" },
  },
];
const ruledGraph = (key: { tokenId?: string; ownerKey?: string }) =>
  buildTokenDependencyGraph({
    ...key,
    tokens: ruled,
    rowTokenIds: new Map(),
    edges: tokenReferenceEdges([]),
    components: [],
  })!;

const focusToken = ruledGraph({ tokenId: "accent-focus" });
assert.deepEqual(
  focusToken.columns.map((column) => column.kind),
  ["upstream", "owners", "rules", "selected"],
);
assert.deepEqual(focusToken.rules, ["rule:rule-states:focus"]);
assert.ok(
  focusToken.edges.some(
    (edge) =>
      edge.from === "style:r-accent" &&
      edge.to === "rule:rule-states:focus" &&
      edge.onPath,
  ),
);
assert.ok(
  focusToken.edges.some(
    (edge) =>
      edge.from === "rule:rule-states:focus" &&
      edge.to === "token:accent-focus" &&
      edge.onPath,
  ),
);
assert.ok(
  !focusToken.edges.some(
    (edge) =>
      edge.from === "style:r-accent" && edge.to === "token:accent-focus",
  ),
  "ruled tokens link through their rule",
);
assert.deepEqual(focusToken.columns[2].nodes[0], {
  id: "rule:rule-states:focus",
  kind: "rule",
  ruleId: "rule-states",
  label: "Interaction states",
  outputLabel: "Focus",
  shaped: 1,
});
// A token no rule shaped links straight to its owner.
const plain = ruledGraph({ tokenId: "accent-default" });
assert.deepEqual(plain.rules, []);
assert.ok(
  plain.edges.some(
    (edge) =>
      edge.from === "style:r-accent" && edge.to === "token:accent-default",
  ),
);

// Rules that apply in turn chain from one to the next.
const chained = ruledGraph({ tokenId: "pill-height" });
assert.deepEqual(
  chained.columns.map((column) => column.label),
  ["Value from", "Created by", "Applies rule", "Then applies", "This token"],
);
assert.ok(
  chained.edges.some(
    (edge) =>
      edge.from === "structure:s-pill" && edge.to === "rule:rule-tshirt:m",
  ),
);
assert.ok(
  chained.edges.some(
    (edge) =>
      edge.from === "rule:rule-tshirt:m" && edge.to === "rule:rule-round",
  ),
);
assert.ok(
  chained.edges.some(
    (edge) =>
      edge.from === "rule:rule-round" && edge.to === "token:pill-height",
  ),
);
assert.equal(
  layoutTokenDependencyGraph(chained).edges.length,
  chained.edges.length,
);

// Centering a rule shows who applies it and every token it shapes.
const centeredRule = ruledGraph({ ownerKey: "rule:rule-states" });
assert.equal(centeredRule.focusId, "rule:rule-states");
assert.deepEqual(centeredRule.rule, states);
assert.equal(centeredRule.owner, undefined);
assert.deepEqual(centeredRule.generated, ["accent-focus", "accent-hover"]);
assert.deepEqual(
  centeredRule.columns.map((column) => [column.kind, column.label]),
  [
    ["upstream", "Reads from"],
    ["owners", "Used by"],
    ["selected", "This rule"],
    ["downstream", "Shapes"],
  ],
);
assert.equal(
  (centeredRule.columns[2].nodes[0] as { shaped: number }).shaped,
  2,
);
assert.equal(ruledGraph({ ownerKey: "rule:rule-missing" }), undefined);

// Color roles are their own owner kind, not Styles.
const role = ruledGraph({ tokenId: "teal-role-300" });
assert.deepEqual(role.owners, ["color-role:role-teal"]);
assert.equal(ownerKindLabel("color-role"), "Color role");
assert.equal(
  ruledGraph({ ownerKey: "color-role:role-teal" }).columns.find(
    (column) => column.id === "selected",
  )!.label,
  "This color role",
);

console.log("token dependency graph checks passed");
