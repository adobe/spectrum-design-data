// Copyright 2026 Adobe. All rights reserved.
// Pure dependency-graph layout for the Tokens graph view.
import type { ColorScheme, TokenEntry, UsageIndex } from "../types.ts";
import { primaryMode } from "./tokens.ts";

const MAX_PER_COLUMN = 24;
const MAX_DESCENDANT_DEPTH = 3;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;
export const ZOOM_STEP = 1.2;
export const PAN_STEP_PX = 48;

export const NODE_H = 30;
const NODE_GAP = 8;
const COL_GAP = 76;
const PAD_X = 24;
export const PAD_Y = 20;
const HEADER_H = 34;
export const SWATCH_SIZE = 10;
export const SWATCH_GAP = 7;
export const NODE_PAD_X = 10;
const CHAR_W = 7.3;
const MAX_LABEL_CHARS = 48;

type ColumnGroupKind = "ancestors" | "selected" | "descendants" | "components";

const GROUP_TITLE: Record<ColumnGroupKind, string> = {
  ancestors: "Resolves through",
  selected: "This token",
  descendants: "Aliased by",
  components: "Used by components",
};

export type GraphNode =
  | {
      kind: "token";
      id: string;
      name: string;
      label: string;
      isSelected: boolean;
      swatch?: string;
      x: number;
      y: number;
      w: number;
      h: number;
    }
  | {
      kind: "component";
      id: string;
      slug: string;
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
    }
  | {
      kind: "overflow";
      id: string;
      label: string;
      count: number;
      x: number;
      y: number;
      w: number;
      h: number;
    };

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  onPath: boolean;
}

export interface ColumnHeader {
  kind: ColumnGroupKind;
  title: string;
  x: number;
  width: number;
}

export interface BuiltGraph {
  nodes: GraphNode[];
  nodeById: Map<string, GraphNode>;
  edges: GraphEdge[];
  headers: ColumnHeader[];
  width: number;
  height: number;
  ancestors: string[];
  descendantLevels: string[][];
  components: { slug: string; label: string }[];
  connectedTokenCount: number;
  connectedComponentCount: number;
}

export function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function truncateLabel(text: string) {
  return text.length > MAX_LABEL_CHARS
    ? `${text.slice(0, MAX_LABEL_CHARS - 1)}…`
    : text;
}

function swatchFor(
  entry: TokenEntry | undefined,
  colorScheme: ColorScheme,
): string | undefined {
  if (!entry || entry.kind !== "color") return undefined;
  return entry.modes[primaryMode(entry, colorScheme)]?.value;
}

export function buildTokenGraph(
  token: TokenEntry,
  byName: Map<string, TokenEntry>,
  usage: UsageIndex,
  componentNames: Map<string, string>,
  colorScheme: ColorScheme,
  expandedCols: ReadonlySet<string>,
): BuiltGraph {
  const mode = primaryMode(token, colorScheme);
  const chain = token.modes[mode]?.chain ?? [];
  const ancestors = [...chain].reverse();

  const visited = new Set<string>([token.name, ...ancestors]);
  const descendantLevels: string[][] = [];
  let frontier = [token.name];
  for (let depth = 0; depth < MAX_DESCENDANT_DEPTH; depth++) {
    const next: string[] = [];
    for (const parent of frontier) {
      for (const ref of usage[parent]?.referencedBy ?? []) {
        if (visited.has(ref)) continue;
        visited.add(ref);
        next.push(ref);
      }
    }
    if (next.length === 0) break;
    next.sort((a, b) => a.localeCompare(b));
    descendantLevels.push(next);
    frontier = next;
  }

  const allReachableTokens = [token.name, ...descendantLevels.flat()];
  const componentSlugSet = new Set<string>();
  for (const name of allReachableTokens) {
    for (const use of usage[name]?.usedBy ?? [])
      componentSlugSet.add(use.component);
  }
  const components = [...componentSlugSet]
    .map((slug) => ({ slug, label: componentNames.get(slug) ?? slug }))
    .sort((a, b) => a.label.localeCompare(b.label));

  type RawItem =
    | {
        kind: "token";
        id: string;
        name: string;
        label: string;
        isSelected: boolean;
        swatch?: string;
      }
    | { kind: "component"; id: string; slug: string; label: string }
    | { kind: "overflow"; id: string; label: string; count: number };

  interface RawColumn {
    group: ColumnGroupKind;
    items: RawItem[];
  }

  const rawColumns: RawColumn[] = [];
  const tokenToNodeId = new Map<string, string>();
  const tokenToCol = new Map<string, number>();
  const compToNodeId = new Map<string, string>();

  for (const name of ancestors) {
    const colIdx = rawColumns.length;
    const id = `tok:${name}`;
    tokenToNodeId.set(name, id);
    tokenToCol.set(name, colIdx);
    rawColumns.push({
      group: "ancestors",
      items: [
        {
          kind: "token",
          id,
          name,
          label: truncateLabel(name),
          isSelected: false,
          swatch: swatchFor(byName.get(name), colorScheme),
        },
      ],
    });
  }

  const selectedColIdx = rawColumns.length;
  const selectedId = `tok:${token.name}`;
  tokenToNodeId.set(token.name, selectedId);
  tokenToCol.set(token.name, selectedColIdx);
  rawColumns.push({
    group: "selected",
    items: [
      {
        kind: "token",
        id: selectedId,
        name: token.name,
        label: truncateLabel(token.name),
        isSelected: true,
        swatch: swatchFor(token, colorScheme),
      },
    ],
  });

  descendantLevels.forEach((level, levelIdx) => {
    const colIdx = rawColumns.length;
    const overflowId = `overflow:desc-${levelIdx}`;
    const isExpanded = expandedCols.has(overflowId);
    const visible = isExpanded ? level : level.slice(0, MAX_PER_COLUMN);
    const items: RawItem[] = visible.map((name) => {
      const id = `tok:${name}`;
      tokenToNodeId.set(name, id);
      tokenToCol.set(name, colIdx);
      return {
        kind: "token",
        id,
        name,
        label: truncateLabel(name),
        isSelected: false,
        swatch: swatchFor(byName.get(name), colorScheme),
      };
    });
    if (!isExpanded && level.length > MAX_PER_COLUMN) {
      const hiddenCount = level.length - MAX_PER_COLUMN;
      items.push({
        kind: "overflow",
        id: overflowId,
        label: `+${hiddenCount} more`,
        count: hiddenCount,
      });
      for (const name of level.slice(MAX_PER_COLUMN)) {
        tokenToNodeId.set(name, overflowId);
        tokenToCol.set(name, colIdx);
      }
    }
    rawColumns.push({ group: "descendants", items });
  });

  if (components.length > 0) {
    const overflowId = "overflow:comp";
    const isExpanded = expandedCols.has(overflowId);
    const visible = isExpanded
      ? components
      : components.slice(0, MAX_PER_COLUMN);
    const items: RawItem[] = visible.map((comp) => {
      const id = `comp:${comp.slug}`;
      compToNodeId.set(comp.slug, id);
      return {
        kind: "component",
        id,
        slug: comp.slug,
        label: truncateLabel(comp.label),
      };
    });
    if (!isExpanded && components.length > MAX_PER_COLUMN) {
      const hiddenCount = components.length - MAX_PER_COLUMN;
      items.push({
        kind: "overflow",
        id: overflowId,
        label: `+${hiddenCount} more`,
        count: hiddenCount,
      });
      for (const comp of components.slice(MAX_PER_COLUMN))
        compToNodeId.set(comp.slug, overflowId);
    }
    rawColumns.push({ group: "components", items });
  }

  // Size each column from its widest label, ensuring single-column groups fit their header title.
  const groupCounts = new Map<ColumnGroupKind, number>();
  for (const col of rawColumns)
    groupCounts.set(col.group, (groupCounts.get(col.group) ?? 0) + 1);

  const colWidths = rawColumns.map((col) => {
    const headerMin =
      (groupCounts.get(col.group) ?? 1) === 1
        ? Math.ceil(GROUP_TITLE[col.group].length * 7.2) + 8
        : 96;
    let maxW = Math.max(112, headerMin);
    for (const item of col.items) {
      const extra =
        item.kind === "token" && item.swatch ? SWATCH_SIZE + SWATCH_GAP : 0;
      const w = Math.ceil(item.label.length * CHAR_W) + NODE_PAD_X * 2 + extra;
      if (w > maxW) maxW = w;
    }
    return maxW;
  });

  const colHeights = rawColumns.map(
    (col) =>
      col.items.length * NODE_H + Math.max(0, col.items.length - 1) * NODE_GAP,
  );
  const maxColH = Math.max(NODE_H, ...colHeights);

  const nodes: GraphNode[] = [];
  const nodeById = new Map<string, GraphNode>();
  const colPositions: { group: ColumnGroupKind; x: number; width: number }[] =
    [];

  let cursorX = PAD_X;
  rawColumns.forEach((col, colIdx) => {
    const w = colWidths[colIdx];
    const colH = colHeights[colIdx];
    const startY = PAD_Y + HEADER_H + (maxColH - colH) / 2;
    colPositions.push({ group: col.group, x: cursorX, width: w });

    col.items.forEach((item, rowIdx) => {
      const y = startY + rowIdx * (NODE_H + NODE_GAP);
      const node: GraphNode = { ...item, x: cursorX, y, w, h: NODE_H };
      nodes.push(node);
      nodeById.set(node.id, node);
    });

    cursorX += w + COL_GAP;
  });

  const headers: ColumnHeader[] = [];
  for (const pos of colPositions) {
    const prev = headers[headers.length - 1];
    if (prev && prev.kind === pos.group) {
      prev.width = pos.x + pos.width - prev.x;
    } else {
      headers.push({
        kind: pos.group,
        title: GROUP_TITLE[pos.group],
        x: pos.x,
        width: pos.width,
      });
    }
  }

  const edgeMap = new Map<string, GraphEdge>();
  const addEdge = (from: string, to: string, onPath: boolean) => {
    if (from === to) return;
    const key = `${from}->${to}`;
    const existing = edgeMap.get(key);
    if (existing) {
      if (onPath) existing.onPath = true;
      return;
    }
    edgeMap.set(key, { id: key, from, to, onPath });
  };

  for (let i = 0; i < ancestors.length; i++) {
    const from = tokenToNodeId.get(ancestors[i]);
    const to =
      i + 1 < ancestors.length
        ? tokenToNodeId.get(ancestors[i + 1])
        : selectedId;
    if (from && to) addEdge(from, to, true);
  }

  const sourceTokensForDesc = [
    token.name,
    ...descendantLevels.slice(0, MAX_DESCENDANT_DEPTH - 1).flat(),
  ];
  for (const u of sourceTokensForDesc) {
    const from = tokenToNodeId.get(u);
    const uCol = tokenToCol.get(u);
    if (!from || uCol === undefined) continue;
    for (const v of usage[u]?.referencedBy ?? []) {
      const to = tokenToNodeId.get(v);
      const vCol = tokenToCol.get(v);
      if (!to || vCol === undefined || vCol <= uCol) continue;
      addEdge(from, to, u === token.name);
    }
  }

  for (const u of allReachableTokens) {
    const from = tokenToNodeId.get(u);
    if (!from) continue;
    for (const use of usage[u]?.usedBy ?? []) {
      const to = compToNodeId.get(use.component);
      if (!to) continue;
      addEdge(from, to, u === token.name);
    }
  }

  const edges = [...edgeMap.values()].sort(
    (a, b) => Number(a.onPath) - Number(b.onPath),
  );
  const totalWidth = Math.max(cursorX - COL_GAP + PAD_X, PAD_X * 2 + 160);
  const totalHeight = PAD_Y + HEADER_H + maxColH + PAD_Y;
  const connectedTokenCount =
    ancestors.length +
    descendantLevels.reduce((sum, lvl) => sum + lvl.length, 0);

  return {
    nodes,
    nodeById,
    edges,
    headers,
    width: totalWidth,
    height: totalHeight,
    ancestors,
    descendantLevels,
    components,
    connectedTokenCount,
    connectedComponentCount: components.length,
  };
}
