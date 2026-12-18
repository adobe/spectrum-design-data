// Copyright 2026 Adobe. All rights reserved.
import type { CanonicalAliasRow } from "./baseAliasRows";

/** Directed reference edges: alias rows, token references and catalog ids. */
export type ReferenceEdges = Map<string, Set<string>>;

/** The Structure, Style or color role whose authored binding generates a token. */
export interface GraphOwner {
  kind: "structure" | "style" | "color-role";
  id: string;
  label: string;
}

/** A rule that shaped a generated token, with the part of it that applied. */
export interface GraphRule {
  id: string;
  label: string;
  /** Rule output or size that produced this token, for example Focus. */
  outputId?: string;
  outputLabel?: string;
}

export interface GraphTokenSource {
  id: string;
  name: string;
  referenceId?: string;
  alias?: { $ref?: string };
  owner?: GraphOwner;
  /** Rules the owner applied to make this token, in the order they apply. */
  rules?: readonly GraphRule[];
}

export interface GraphComponentSource {
  id: string;
  declaration: { displayName: string };
  assignments: readonly { id: string; $ref?: string }[];
  /** Structures the component places, directly or through other Structures. */
  structureIds?: readonly string[];
}

interface GraphStructureSource {
  conceptId: string;
  parentStructureId?: string;
  elements?: readonly object[];
}

/** `ids` plus every Structure they reference or contain. */
export function placedStructureIds(
  ids: Iterable<string>,
  structures: readonly GraphStructureSource[],
) {
  const byId = new Map(structures.map((item) => [item.conceptId, item]));
  const placed = new Set(ids);
  for (const id of placed) {
    for (const child of byId.get(id)?.elements ?? [])
      if ("structureId" in child && typeof child.structureId === "string")
        placed.add(child.structureId);
    for (const item of structures)
      if (item.parentStructureId === id) placed.add(item.conceptId);
  }
  return [...placed];
}

type AliasRow = Pick<CanonicalAliasRow, "id" | "rowId"> & {
  token: { id: string; referenceId?: string };
};

export function tokenReferenceEdges(
  rows: readonly AliasRow[],
  catalog: readonly { id: string; browserId?: string }[] = [],
): ReferenceEdges {
  const edges: ReferenceEdges = new Map();
  const connect = (from: string, to: string) => {
    const set = edges.get(from) ?? new Set<string>();
    set.add(to);
    edges.set(from, set);
  };
  for (const row of rows) {
    connect(row.rowId, row.token.id);
    connect(row.id, row.token.id);
    if (row.token.referenceId) connect(row.token.id, row.token.referenceId);
  }
  for (const token of catalog)
    if (token.browserId) connect(token.id, token.browserId);
  return edges;
}

export function reachesToken(
  edges: ReferenceEdges,
  from: string,
  tokenId: string,
  visited = new Set<string>(),
): boolean {
  if (from === tokenId) return true;
  if (visited.has(from)) return false;
  visited.add(from);
  return [...(edges.get(from) ?? [])].some((target) =>
    reachesToken(edges, target, tokenId, visited),
  );
}

/** First token in `known` that a reference reaches, nearest first. */
export function directTokenFor(
  edges: ReferenceEdges,
  ref: string,
  known: ReadonlySet<string>,
) {
  const visited = new Set([ref]);
  let level = [ref];
  while (level.length) {
    const found = level.find((id) => known.has(id));
    if (found) return found;
    const next: string[] = [];
    for (const id of level)
      for (const target of edges.get(id) ?? [])
        if (!visited.has(target)) {
          visited.add(target);
          next.push(target);
        }
    level = next;
  }
  return undefined;
}

/** Component assignments whose `$ref` reaches `tokenId` through any reference. */
export function tokenComponentAssignments(
  tokenId: string,
  edges: ReferenceEdges,
  components: readonly GraphComponentSource[],
) {
  return components.flatMap((component) => {
    const assignmentIds = [
      ...new Set(
        component.assignments
          .filter((row) => row.$ref && reachesToken(edges, row.$ref, tokenId))
          .map((row) => row.id),
      ),
    ];
    return assignmentIds.length
      ? [
          {
            id: component.id,
            label: component.declaration.displayName,
            assignmentIds,
          },
        ]
      : [];
  });
}

/** Alias-row id -> browser token ids, as the token inspector resolves `alias.$ref`. */
export function aliasRowTokenIds(rows: readonly AliasRow[]) {
  const map = new Map<string, Set<string>>();
  for (const row of rows) {
    const set = map.get(row.id) ?? new Set<string>();
    set.add(row.token.id);
    map.set(row.id, set);
  }
  return map;
}

/** Tokens a token directly aliases: its reference and its alias target. */
export function aliasParentIds(
  token: GraphTokenSource,
  rowTokenIds: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const parents = new Set<string>();
  if (token.referenceId) parents.add(token.referenceId);
  if (token.alias?.$ref)
    for (const id of rowTokenIds.get(token.alias.$ref) ?? []) parents.add(id);
  parents.delete(token.id);
  return parents;
}

/** Tokens that directly alias `tokenId`. */
export function directAliases<T extends GraphTokenSource>(
  tokenId: string,
  tokens: readonly T[],
  rowTokenIds: ReadonlyMap<string, ReadonlySet<string>>,
) {
  return tokens.filter(
    (token) =>
      token.id !== tokenId && aliasParentIds(token, rowTokenIds).has(tokenId),
  );
}

export type GraphColumnKind =
  | "upstream"
  | "selected"
  | "downstream"
  | "owners"
  | "rules"
  | "components";

export type GraphNode =
  | { id: string; kind: "token"; tokenId: string; label: string }
  | {
      id: string;
      kind: "owner";
      ownerKind: GraphOwner["kind"];
      ownerId: string;
      label: string;
      /** Every token the owner generates. */
      generated: number;
    }
  | {
      id: string;
      kind: "rule";
      ruleId: string;
      label: string;
      outputLabel?: string;
      /** Tokens this rule, or this part of it, shapes. */
      shaped: number;
    }
  | { id: string; kind: "component"; componentId: string; label: string }
  | {
      id: string;
      kind: "more";
      columnId: string;
      hidden: number;
      label: string;
    };

export interface GraphColumn {
  id: string;
  kind: GraphColumnKind;
  label: string;
  depth?: number;
  nodes: GraphNode[];
  total: number;
}

export interface GraphEdge {
  from: string;
  to: string;
  onPath: boolean;
}

export interface TokenDependencyGraph {
  /** Node id of the centered token, Structure, Style or rule. */
  focusId: string;
  /** Set when a token is centered. */
  tokenId?: string;
  /** Set when a Structure or Style is centered. */
  owner?: GraphOwner;
  /** Set when a rule is centered. */
  rule?: Pick<GraphRule, "id" | "label">;
  columns: GraphColumn[];
  edges: GraphEdge[];
  /**
   * Token focus: ancestors, nearest last, ending just before the selected token.
   * Owner or rule focus: the tokens the owners read from, sorted by name.
   */
  upstream: string[];
  /** Owner or rule focus: every token it generates or shapes, sorted by name. */
  generated: string[];
  /** Alias levels, each sorted by name. */
  downstream: string[][];
  /** Structures and Styles that generate tokens in the graph, by node id. */
  owners: string[];
  /** Rule nodes in the graph, by node id. */
  rules: string[];
  components: {
    id: string;
    label: string;
    via: string[];
    /** Owner node ids of Structures the component places. */
    viaOwners: string[];
  }[];
  tokenCount: number;
  componentCount: number;
}

export const GRAPH_MAX_DEPTH = 3;
export const GRAPH_COLUMN_CAP = 24;

export const tokenNodeId = (tokenId: string) => `token:${tokenId}`;
export const componentNodeId = (componentId: string) =>
  `component:${componentId}`;
export const ownerNodeId = (owner: Pick<GraphOwner, "kind" | "id">) =>
  `${owner.kind}:${owner.id}`;
export const ownerKindLabel = (kind: GraphOwner["kind"]) =>
  kind === "structure"
    ? "Structure"
    : kind === "color-role"
      ? "Color role"
      : "Style";
const RULE_PREFIX = "rule:";
/** A whole rule, or one output of it when `outputId` is given. */
export const ruleNodeId = (ruleId: string, outputId?: string) =>
  `${RULE_PREFIX}${ruleId}${outputId ? `:${outputId}` : ""}`;

interface Stage {
  id: string;
  kind: "upstream" | "selected" | "downstream";
  label: string;
  depth?: number;
  ids: string[];
}

export function buildTokenDependencyGraph({
  tokenId,
  ownerKey,
  tokens,
  rowTokenIds,
  edges,
  components,
  maxDepth = GRAPH_MAX_DEPTH,
  columnCap = GRAPH_COLUMN_CAP,
  expanded = new Set<string>(),
}: {
  /** Centers the graph on a token. */
  tokenId?: string;
  /** Centers the graph on a Structure, Style or whole-rule node id (see `ownerNodeId`, `ruleNodeId`). */
  ownerKey?: string;
  tokens: readonly GraphTokenSource[];
  rowTokenIds: ReadonlyMap<string, ReadonlySet<string>>;
  edges: ReferenceEdges;
  components: readonly GraphComponentSource[];
  maxDepth?: number;
  columnCap?: number;
  /** Column ids whose "+N more" node was opened. */
  expanded?: ReadonlySet<string>;
}): TokenDependencyGraph | undefined {
  const byId = new Map(tokens.map((token) => [token.id, token]));
  const nameOf = (id: string) => byId.get(id)?.name ?? id;
  const byName = (left: string, right: string) =>
    nameOf(left).localeCompare(nameOf(right)) || left.localeCompare(right);
  const parentsOf = new Map(
    tokens.map((token) => [
      token.id,
      [...aliasParentIds(token, rowTokenIds)].filter((id) => byId.has(id)),
    ]),
  );
  const children = new Map<string, string[]>();
  for (const [child, parents] of parentsOf)
    for (const parent of parents)
      children.set(parent, [...(children.get(parent) ?? []), child]);
  const ownerKeyOf = (id: string) => {
    const owner = byId.get(id)?.owner;
    return owner ? ownerNodeId(owner) : undefined;
  };
  const owners = new Map<string, { owner: GraphOwner; ids: string[] }>();
  for (const token of tokens)
    if (token.owner) {
      const key = ownerNodeId(token.owner);
      const entry = owners.get(key) ?? { owner: token.owner, ids: [] };
      entry.ids.push(token.id);
      owners.set(key, entry);
    }
  const focusOwner = ownerKey ? owners.get(ownerKey) : undefined;
  // Every token a rule shapes, by rule id, and by rule node for each output.
  const ruleUses = new Map<string, { rule: GraphRule; ids: Set<string> }>();
  const ruleOutputUses = new Map<string, number>();
  for (const token of tokens)
    for (const rule of token.rules ?? []) {
      const entry = ruleUses.get(rule.id) ?? {
        rule: { id: rule.id, label: rule.label },
        ids: new Set<string>(),
      };
      entry.ids.add(token.id);
      ruleUses.set(rule.id, entry);
      const key = ruleNodeId(rule.id, rule.outputId);
      ruleOutputUses.set(key, (ruleOutputUses.get(key) ?? 0) + 1);
    }
  const focusRuleId = ownerKey?.startsWith(RULE_PREFIX)
    ? ownerKey.slice(RULE_PREFIX.length)
    : undefined;
  const focusRule = focusRuleId ? ruleUses.get(focusRuleId) : undefined;
  const focusIds = focusOwner?.ids ?? (focusRule && [...focusRule.ids]);
  if (ownerKey ? !focusIds : !tokenId || !byId.has(tokenId)) return undefined;
  // The centered rule shows as one node; other rules show the part that applied.
  const ruleKeyFor = (rule: GraphRule) =>
    ruleNodeId(rule.id, rule.id === focusRuleId ? undefined : rule.outputId);
  const ruleKeysOf = (id: string) =>
    (byId.get(id)?.rules ?? []).map(ruleKeyFor);
  const ruleInfo = new Map<string, GraphRule>();
  for (const token of tokens)
    for (const rule of token.rules ?? [])
      ruleInfo.set(ruleKeyFor(rule), {
        ...rule,
        ...(rule.id === focusRuleId
          ? { outputId: undefined, outputLabel: undefined }
          : {}),
      });

  const upstream: string[] = [];
  const generated: string[] = [];
  const visited = new Set<string>();
  if (focusIds) {
    generated.push(...[...focusIds].sort(byName));
    const own = new Set(generated);
    upstream.push(
      ...[...new Set(generated.flatMap((id) => parentsOf.get(id) ?? []))]
        .filter((id) => !own.has(id))
        .sort(byName),
    );
    for (const id of [...upstream, ...generated]) visited.add(id);
  } else {
    visited.add(tokenId!);
    for (let current = tokenId!; ; ) {
      const parent = parentsOf.get(current)?.find((id) => !visited.has(id));
      if (!parent) break;
      visited.add(parent);
      upstream.unshift(parent);
      current = parent;
    }
  }

  const downstream: string[][] = [];
  let level = focusIds ? generated : [tokenId!];
  for (let depth = 1; depth <= maxDepth && level.length; depth++) {
    const next = new Set<string>();
    for (const id of level)
      for (const child of children.get(id) ?? [])
        if (!visited.has(child)) next.add(child);
    for (const id of next) visited.add(id);
    level = [...next].sort(byName);
    if (level.length) downstream.push(level);
  }

  const aliasStages = downstream.map((ids, index) => ({
    id: `downstream-${index + 1}`,
    kind: "downstream" as const,
    label: index === 0 ? "Aliased by" : `Aliased by, level ${index + 1}`,
    depth: index + 1,
    ids,
  }));
  const stages: Stage[] = focusIds
    ? [
        ...(upstream.length
          ? [
              {
                id: "inputs",
                kind: "upstream" as const,
                label: "Reads from",
                ids: upstream,
              },
            ]
          : []),
        {
          id: "creates",
          kind: "downstream",
          label: focusRule ? "Shapes" : "Creates",
          ids: generated,
        },
        ...aliasStages,
      ]
    : [
        ...upstream.map((id, index) => {
          // Nearest source is last, next to the selected token.
          const level = upstream.length - index;
          return {
            id: `upstream-${index}`,
            kind: "upstream" as const,
            label: level === 1 ? "Value from" : `Value from, level ${level}`,
            ids: [id],
          };
        }),
        {
          id: "selected",
          kind: "selected",
          label: "This token",
          ids: [tokenId!],
        },
        ...aliasStages,
      ];
  const ownerLabel = (key: string) => owners.get(key)?.owner.label ?? key;
  // Each owner shows once, before the first stage that holds a token it generates.
  const placedOwners = new Set<string>();
  const stageOwners = stages.map((stage) => {
    const keys = [
      ...new Set(stage.ids.flatMap((id) => ownerKeyOf(id) ?? [])),
    ].filter((key) => !placedOwners.has(key));
    for (const key of keys) placedOwners.add(key);
    return keys.sort(
      (left, right) =>
        ownerLabel(left).localeCompare(ownerLabel(right)) ||
        left.localeCompare(right),
    );
  });
  // Rules follow their owner: one column per step, each rule node shown once.
  const placedRules = new Set<string>();
  const ruleText = (key: string) => {
    const rule = ruleInfo.get(key);
    return `${rule?.label ?? key} ${rule?.outputLabel ?? ""}`;
  };
  const stageRules = stages.map((stage) => {
    const steps: string[][] = [];
    for (const id of stage.ids)
      ruleKeysOf(id).forEach((key, step) => {
        if (placedRules.has(key)) return;
        placedRules.add(key);
        (steps[step] ??= []).push(key);
      });
    return steps.map((keys) =>
      keys.sort(
        (left, right) =>
          ruleText(left).localeCompare(ruleText(right)) ||
          left.localeCompare(right),
      ),
    );
  });

  // Components link through the selected token and what follows it.
  const graphTokens = new Set(
    stages
      .filter((stage) => stage.kind !== "upstream")
      .flatMap((stage) => stage.ids),
  );
  const graphOwners = new Set(stageOwners.flat());
  const knownIds = new Set(byId.keys());
  const linked = new Map<
    string,
    { label: string; via: Set<string>; viaOwners: Set<string> }
  >();
  const link = (component: GraphComponentSource) => {
    const entry = linked.get(component.id) ?? {
      label: component.declaration.displayName,
      via: new Set<string>(),
      viaOwners: new Set<string>(),
    };
    linked.set(component.id, entry);
    return entry;
  };
  for (const component of components) {
    for (const assignment of component.assignments) {
      const direct = assignment.$ref
        ? directTokenFor(edges, assignment.$ref, knownIds)
        : undefined;
      if (direct && graphTokens.has(direct)) link(component).via.add(direct);
    }
    for (const id of component.structureIds ?? []) {
      const key = ownerNodeId({ kind: "structure", id });
      if (graphOwners.has(key)) link(component).viaOwners.add(key);
    }
  }
  const componentList = [...linked]
    .map(([id, entry]) => ({
      id,
      label: entry.label,
      via: [...entry.via].sort(byName),
      viaOwners: [...entry.viaOwners].sort(),
    }))
    .sort(
      (left, right) =>
        left.label.localeCompare(right.label) ||
        left.id.localeCompare(right.id),
    );

  const columns: GraphColumn[] = [];
  const visibleNode = new Map<string, string>();
  const addColumn = (
    id: string,
    kind: GraphColumnKind,
    label: string,
    items: GraphNode[],
    depth?: number,
  ) => {
    const capped = !expanded.has(id) && items.length > columnCap;
    const shown = capped ? items.slice(0, columnCap) : items;
    const more = `more:${id}`;
    const nodes = capped
      ? [
          ...shown,
          {
            id: more,
            kind: "more" as const,
            columnId: id,
            hidden: items.length - columnCap,
            label: `+${items.length - columnCap} more`,
          },
        ]
      : shown;
    items.forEach((item, index) =>
      visibleNode.set(item.id, index < shown.length ? item.id : more),
    );
    columns.push({ id, kind, label, depth, nodes, total: items.length });
  };
  const tokenNode = (id: string): GraphNode => ({
    id: tokenNodeId(id),
    kind: "token",
    tokenId: id,
    label: nameOf(id),
  });
  const ownerNode = (key: string): GraphNode => {
    const { owner, ids } = owners.get(key)!;
    return {
      id: key,
      kind: "owner",
      ownerKind: owner.kind,
      ownerId: owner.id,
      label: owner.label,
      generated: ids.length,
    };
  };
  const ruleNode = (key: string): GraphNode => {
    const rule = ruleInfo.get(key)!;
    return {
      id: key,
      kind: "rule",
      ruleId: rule.id,
      label: rule.label,
      ...(rule.outputLabel ? { outputLabel: rule.outputLabel } : {}),
      shaped:
        rule.id === focusRuleId
          ? focusRule!.ids.size
          : (ruleOutputUses.get(key) ?? 0),
    };
  };
  stages.forEach((stage, index) => {
    if (stageOwners[index].length) {
      const focus = focusOwner && stage.id === "creates";
      addColumn(
        focus ? "selected" : `owners-${stage.id}`,
        focus ? "selected" : "owners",
        focus
          ? focusOwner.owner.kind === "color-role"
            ? "This color role"
            : `This ${ownerKindLabel(focusOwner.owner.kind)}`
          : focusRule && stage.id === "creates"
            ? "Used by"
            : "Created by",
        stageOwners[index].map(ownerNode),
      );
    }
    stageRules[index].forEach((keys, step) => {
      if (!keys.length) return;
      const focus = focusRuleId && keys.includes(ruleNodeId(focusRuleId));
      addColumn(
        focus ? "selected" : `rules-${stage.id}-${step}`,
        focus ? "selected" : "rules",
        focus ? "This rule" : step === 0 ? "Applies rule" : "Then applies",
        keys.map(ruleNode),
      );
    });
    addColumn(
      stage.id,
      stage.kind,
      stage.label,
      stage.ids.map(tokenNode),
      stage.depth,
    );
  });
  if (componentList.length)
    addColumn(
      "components",
      "components",
      "Used by components",
      componentList.map((component) => ({
        id: componentNodeId(component.id),
        kind: "component" as const,
        componentId: component.id,
        label: component.label,
      })),
    );

  const graphEdges = new Map<string, GraphEdge>();
  const connect = (from: string, to: string, onPath: boolean) => {
    const source = visibleNode.get(from);
    const target = visibleNode.get(to);
    if (!source || !target || source === target) return;
    const key = `${source}->${target}`;
    const current = graphEdges.get(key);
    graphEdges.set(key, {
      from: source,
      to: target,
      onPath: onPath || !!current?.onPath,
    });
  };
  // A generated token's parent links through its owner, then each rule it applied.
  const chain = new Set(focusIds ? generated : [...upstream, tokenId!]);
  let previous = new Set<string>();
  for (const stage of stages) {
    for (const id of stage.ids) {
      const parents = (parentsOf.get(id) ?? []).filter((parent) =>
        previous.has(parent),
      );
      const owner = ownerKeyOf(id);
      const via = [...(owner ? [owner] : []), ...ruleKeysOf(id)];
      const target = tokenNodeId(id);
      const link = (onPath: boolean) => {
        via.forEach((key, step) =>
          connect(key, via[step + 1] ?? target, onPath),
        );
      };
      for (const parent of parents) {
        const onPath = chain.has(id) || parent === tokenId;
        connect(tokenNodeId(parent), via[0] ?? target, onPath);
        link(onPath);
      }
      if (via.length && !parents.length) link(chain.has(id));
    }
    previous = new Set(stage.ids);
  }
  for (const component of componentList) {
    for (const via of component.via)
      connect(
        tokenNodeId(via),
        componentNodeId(component.id),
        focusIds ? false : via === tokenId,
      );
    for (const key of component.viaOwners)
      connect(key, componentNodeId(component.id), key === ownerKey);
  }

  return {
    focusId: focusIds ? ownerKey! : tokenNodeId(tokenId!),
    ...(focusOwner
      ? { owner: focusOwner.owner }
      : focusRule
        ? { rule: focusRule.rule }
        : { tokenId }),
    columns,
    edges: [...graphEdges.values()],
    upstream,
    generated,
    downstream,
    owners: [...graphOwners],
    rules: [...placedRules],
    components: componentList,
    tokenCount: stages.reduce((total, stage) => total + stage.ids.length, 0),
    componentCount: componentList.length,
  };
}
