// Copyright 2026 Adobe. All rights reserved.
import type {
  GraphEdge,
  GraphNode,
  TokenDependencyGraph,
} from "./dependencyGraph";

export { ownerKindLabel } from "./dependencyGraph";

export const GRAPH_NODE_HEIGHT = 36;
export const GRAPH_ROW_GAP = 12;
export const GRAPH_COLUMN_GAP = 76;
export const GRAPH_HEADER_HEIGHT = 28;
const MIN_WIDTH = 140;
const MAX_WIDTH = 300;
const CHAR_WIDTH = 7.2;
const NODE_PADDING = 40;
const ICON_WIDTH = 26;

/** Rule node text: the rule name, then the part of it that applied. */
export const ruleNodeText = (node: { label: string; outputLabel?: string }) =>
  node.outputLabel ? `${node.label} · ${node.outputLabel}` : node.label;

export interface PositionedNode {
  node: GraphNode;
  columnId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PositionedColumn {
  id: string;
  label: string;
  x: number;
  width: number;
}

export interface PositionedEdge extends GraphEdge {
  path: string;
}

export interface GraphLayout {
  columns: PositionedColumn[];
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  width: number;
  height: number;
}

export function estimateNodeWidth(node: GraphNode) {
  const text = node.kind === "rule" ? ruleNodeText(node) : node.label;
  const extra =
    node.kind === "token"
      ? 20
      : node.kind === "owner" || node.kind === "rule"
        ? ICON_WIDTH
        : 0;
  return Math.min(
    MAX_WIDTH,
    Math.max(MIN_WIDTH, text.length * CHAR_WIDTH + NODE_PADDING + extra),
  );
}

export function edgePath(
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  const bend = (to.x - from.x) / 2;
  return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
}

export function layoutTokenDependencyGraph(
  graph: TokenDependencyGraph,
): GraphLayout {
  const step = GRAPH_NODE_HEIGHT + GRAPH_ROW_GAP;
  const tallest = Math.max(
    ...graph.columns.map((column) => column.nodes.length),
  );
  const bodyHeight = tallest * step - GRAPH_ROW_GAP;
  const columns: PositionedColumn[] = [];
  const nodes: PositionedNode[] = [];
  let x = 0;
  for (const column of graph.columns) {
    const width = Math.max(...column.nodes.map(estimateNodeWidth));
    const columnHeight = column.nodes.length * step - GRAPH_ROW_GAP;
    const top = GRAPH_HEADER_HEIGHT + (bodyHeight - columnHeight) / 2;
    columns.push({ id: column.id, label: column.label, x, width });
    column.nodes.forEach((node, index) =>
      nodes.push({
        node,
        columnId: column.id,
        x,
        y: top + index * step,
        width,
        height: GRAPH_NODE_HEIGHT,
      }),
    );
    x += width + GRAPH_COLUMN_GAP;
  }
  const byId = new Map(nodes.map((item) => [item.node.id, item]));
  const edges = graph.edges.flatMap((edge) => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    return from && to
      ? [
          {
            ...edge,
            path: edgePath(
              { x: from.x + from.width, y: from.y + from.height / 2 },
              { x: to.x, y: to.y + to.height / 2 },
            ),
          },
        ]
      : [];
  });
  return {
    columns,
    nodes,
    edges,
    width: Math.max(0, x - GRAPH_COLUMN_GAP),
    height: GRAPH_HEADER_HEIGHT + bodyHeight,
  };
}
