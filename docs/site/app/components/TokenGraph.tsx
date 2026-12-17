// Copyright 2026 Adobe. All rights reserved.
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import type { ColorScheme } from "../types";
import { useOverlays } from "../overlays/OverlayContext";
import s from "../site.module.css";
import type { TokenEntry, UsageIndex } from "../types";
import { primaryMode } from "../utils/tokens";
import { InfoTip } from "./InfoTip";
import g from "./TokenGraph.module.css";

const MAX_PER_COLUMN = 24;
const MAX_DESCENDANT_DEPTH = 3;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;
const ZOOM_STEP = 1.2;
const PAN_STEP_PX = 48;

const NODE_H = 30;
const NODE_GAP = 8;
const COL_GAP = 76;
const PAD_X = 24;
const PAD_Y = 20;
const HEADER_H = 34;
const SWATCH_SIZE = 10;
const SWATCH_GAP = 7;
const NODE_PAD_X = 10;
const CHAR_W = 7.3;
const MAX_LABEL_CHARS = 48;

type ColumnGroupKind = "ancestors" | "selected" | "descendants" | "components";

const GROUP_TITLE: Record<ColumnGroupKind, string> = {
  ancestors: "Resolves through",
  selected: "This token",
  descendants: "Aliased by",
  components: "Used by components",
};

type GraphNode =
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

interface GraphEdge {
  id: string;
  from: string;
  to: string;
  onPath: boolean;
}

interface ColumnHeader {
  kind: ColumnGroupKind;
  title: string;
  x: number;
  width: number;
}

interface BuiltGraph {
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

function clampZoom(value: number) {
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

function buildTokenGraph(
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

export interface TokenGraphProps {
  token: TokenEntry | undefined;
  byName: Map<string, TokenEntry>;
  usage: UsageIndex;
  componentNames: Map<string, string>;
  colorScheme: ColorScheme;
  onSelectToken: (name: string) => void;
}

export function TokenGraph({
  token,
  byName,
  usage,
  componentNames,
  colorScheme,
  onSelectToken,
}: TokenGraphProps) {
  if (!token) {
    return (
      <div className={g.body} data-site-token-graph="">
        <div className={g.header}>
          <h2 className={g.title}>
            Dependency graph
            <InfoTip id="tokens.graph" label="Dependency graph" size="s" />
          </h2>
        </div>
        <p className={g.emptyPrompt}>
          Pick a token from the list to inspect its dependency graph.
        </p>
      </div>
    );
  }

  return (
    <TokenGraphCanvas
      key={token.name}
      token={token}
      byName={byName}
      usage={usage}
      componentNames={componentNames}
      colorScheme={colorScheme}
      onSelectToken={onSelectToken}
    />
  );
}

function TokenGraphCanvas({
  token,
  byName,
  usage,
  componentNames,
  colorScheme,
  onSelectToken,
}: Omit<TokenGraphProps, "token"> & { token: TokenEntry }) {
  const { openComponentPreview } = useOverlays();
  const rawId = useId().replace(/:/g, "");
  const viewportRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState({ width: 840, height: 460 });
  const [camera, setCamera] = useState({ zoom: 1, panX: 0, panY: 0 });
  const [expandedCols, setExpandedCols] = useState<Set<string>>(
    () => new Set(),
  );
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const graph = useMemo(
    () =>
      buildTokenGraph(
        token,
        byName,
        usage,
        componentNames,
        colorScheme,
        expandedCols,
      ),
    [token, byName, usage, componentNames, colorScheme, expandedCols],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0)
        setFrame({ width: rect.width, height: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Fit the graph, but never below 80% so labels stay readable; pan to see the rest.
  const baseScale = Math.max(
    0.8,
    Math.min(1, frame.width / graph.width, frame.height / graph.height),
  );
  const effectiveScale = baseScale * camera.zoom;
  const vbW = frame.width / effectiveScale;
  const vbH = frame.height / effectiveScale;
  // When the graph is wider than the frame, open on the selected token's column, not the middle.
  const selectedNode = graph.nodes.find(
    (node) => node.kind === "token" && node.isSelected,
  );
  const homeX =
    graph.width <= vbW || !selectedNode
      ? graph.width / 2 - vbW / 2
      : Math.min(
          Math.max(selectedNode.x + selectedNode.w / 2 - vbW / 3, 0),
          graph.width - vbW,
        );
  const vbX = homeX - camera.panX;
  const vbY = graph.height / 2 - vbH / 2 - camera.panY;

  const layoutRef = useRef({ baseScale, frame, graph, selectedNode });
  useEffect(() => {
    layoutRef.current = { baseScale, frame, graph, selectedNode };
  });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    // Plain scrolling moves the page; a pinch or Ctrl/⌘ + scroll zooms smoothly around the cursor.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const clampedDelta = Math.max(-40, Math.min(40, event.deltaY));
      const factor = Math.exp(-clampedDelta * 0.01);
      const rect = el.getBoundingClientRect();
      const relX =
        rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5;
      const relY =
        rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
      const {
        baseScale: bs,
        frame: fr,
        graph: gr,
        selectedNode: sel,
      } = layoutRef.current;
      const homeXFor = (w: number) =>
        gr.width <= w || !sel
          ? gr.width / 2 - w / 2
          : Math.min(Math.max(sel.x + sel.w / 2 - w / 3, 0), gr.width - w);
      setCamera((prev) => {
        const nextZoom = clampZoom(prev.zoom * factor);
        if (nextZoom === prev.zoom) return prev;
        const oldW = fr.width / (bs * prev.zoom);
        const oldH = fr.height / (bs * prev.zoom);
        const newW = fr.width / (bs * nextZoom);
        const newH = fr.height / (bs * nextZoom);
        const oldVbX = homeXFor(oldW) - prev.panX;
        const oldVbY = gr.height / 2 - oldH / 2 - prev.panY;
        const cursorSvgX = oldVbX + relX * oldW;
        const cursorSvgY = oldVbY + relY * oldH;
        const nextVbX = cursorSvgX - relX * newW;
        const nextVbY = cursorSvgY - relY * newH;
        return {
          zoom: nextZoom,
          panX: homeXFor(newW) - nextVbX,
          panY: gr.height / 2 - newH / 2 - nextVbY,
        };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const resetView = useCallback(() => {
    setCamera({ zoom: 1, panX: 0, panY: 0 });
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    suppressClickRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPanX: camera.panX,
      startPanY: camera.panY,
      moved: false,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 4) {
      drag.moved = true;
      setDragging(true);
      viewportRef.current?.setPointerCapture(event.pointerId);
    }
    if (!drag.moved) return;
    const unitsPerPx = 1 / effectiveScale;
    setCamera((prev) => ({
      ...prev,
      panX: drag.startPanX + dx * unitsPerPx,
      panY: drag.startPanY + dy * unitsPerPx,
    }));
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      suppressClickRef.current = true;
      if (viewportRef.current?.hasPointerCapture(event.pointerId)) {
        viewportRef.current.releasePointerCapture(event.pointerId);
      }
    }
    dragRef.current = null;
    setDragging(false);
  };

  const onViewportKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = PAN_STEP_PX / effectiveScale;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setCamera((prev) => ({ ...prev, panX: prev.panX + step }));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setCamera((prev) => ({ ...prev, panX: prev.panX - step }));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCamera((prev) => ({ ...prev, panY: prev.panY + step }));
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setCamera((prev) => ({ ...prev, panY: prev.panY - step }));
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      setCamera((prev) => ({
        ...prev,
        zoom: clampZoom(prev.zoom * ZOOM_STEP),
      }));
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      setCamera((prev) => ({
        ...prev,
        zoom: clampZoom(prev.zoom / ZOOM_STEP),
      }));
    } else if (event.key === "0") {
      event.preventDefault();
      resetView();
    }
  };

  const activateNode = (node: GraphNode) => {
    if (node.kind === "token") onSelectToken(node.name);
    else if (node.kind === "component")
      openComponentPreview({ componentName: node.slug, hotToken: token.name });
    else if (node.kind === "overflow") {
      setExpandedCols((prev) => {
        const next = new Set(prev);
        next.add(node.id);
        return next;
      });
    }
  };

  const onNodeClick = (event: MouseEvent<SVGGElement>, node: GraphNode) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      event.preventDefault();
      return;
    }
    activateNode(node);
  };

  const onNodeKeyDown = (
    event: KeyboardEvent<SVGGElement>,
    node: GraphNode,
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      activateNode(node);
    }
  };

  const tokenWord = graph.connectedTokenCount === 1 ? "token" : "tokens";
  const compWord =
    graph.connectedComponentCount === 1 ? "component" : "components";
  const captionFact = `${graph.connectedTokenCount} ${tokenWord} and ${graph.connectedComponentCount} ${compWord} connected to ${token.name}`;
  const hatchId = `${rawId}-hatch`;
  const arrowMutedId = `${rawId}-arrow-muted`;
  const arrowAccentId = `${rawId}-arrow-accent`;
  const allDescendants = graph.descendantLevels.flatMap((items, i) =>
    items.map((name) => ({ name, level: i + 1 })),
  );

  return (
    <div className={g.body} data-site-token-graph="">
      <div className={g.header}>
        <div className={g.headerTitle}>
          <h2 className={g.title}>
            Dependency graph
            <InfoTip id="tokens.graph" label="Dependency graph" size="s" />
          </h2>
          <span className={g.summary}>
            {graph.connectedTokenCount} {tokenWord} ·{" "}
            {graph.connectedComponentCount} {compWord}
          </span>
        </div>
        <div className={g.controls}>
          <span className={g.zoomTag} aria-live="polite">
            {Math.round(camera.zoom * 100)}%
          </span>
          <swc-action-button size="s" quiet onClick={resetView}>
            Reset view
          </swc-action-button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={g.viewport}
        tabIndex={0}
        role="region"
        aria-label={`Dependency graph for ${token.name}. Drag or use arrow keys to pan, scroll or press plus and minus to zoom.`}
        data-dragging={dragging ? "true" : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onViewportKeyDown}
      >
        <svg
          className={g.svg}
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={captionFact}
        >
          <defs>
            <pattern
              id={hatchId}
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line className={g.hatchStroke} x1="0" y1="0" x2="0" y2="6" />
            </pattern>
            <marker
              id={arrowMutedId}
              viewBox="0 0 10 10"
              refX="2"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path className={g.arrowMuted} d="M1.5 1.75L8.5 5L1.5 8.25Z" />
            </marker>
            <marker
              id={arrowAccentId}
              viewBox="0 0 10 10"
              refX="2"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path className={g.arrowAccent} d="M1.5 1.75L8.5 5L1.5 8.25Z" />
            </marker>
          </defs>

          <g>
            {graph.headers.map((header) => (
              <g key={header.kind}>
                <text className={g.colHeader} x={header.x} y={PAD_Y + 12}>
                  {header.title}
                </text>
                <line
                  className={g.colRule}
                  x1={header.x}
                  y1={PAD_Y + 20}
                  x2={header.x + header.width}
                  y2={PAD_Y + 20}
                />
              </g>
            ))}
          </g>

          <g>
            {graph.edges.map((edge) => {
              const src = graph.nodeById.get(edge.from);
              const dst = graph.nodeById.get(edge.to);
              if (!src || !dst) return null;
              const x1 = src.x + src.w + 1;
              const y1 = src.y + src.h / 2;
              const x2 = dst.x - 7;
              const y2 = dst.y + dst.h / 2;
              const dx = Math.max(28, (x2 - x1) * 0.52);
              const path = `M${x1} ${y1}C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
              return (
                <g key={edge.id}>
                  <path
                    className={edge.onPath ? g.edgeAccent : g.edge}
                    d={path}
                    markerEnd={`url(#${edge.onPath ? arrowAccentId : arrowMutedId})`}
                  />
                  <circle
                    className={edge.onPath ? g.dotAccent : g.dotMuted}
                    cx={x1}
                    cy={y1}
                    r={2}
                  />
                </g>
              );
            })}
          </g>

          <g>
            {graph.nodes.map((node) => {
              if (node.kind === "overflow") {
                return (
                  <g
                    key={node.id}
                    className={g.nodeInteractive}
                    role="button"
                    tabIndex={0}
                    aria-label={`Show ${node.count} more nodes in this column`}
                    data-site-graph-node="overflow"
                    onClick={(event) => onNodeClick(event, node)}
                    onKeyDown={(event) => onNodeKeyDown(event, node)}
                  >
                    <title>{`Show ${node.count} more`}</title>
                    <rect
                      className={g.nodeBoxOverflow}
                      x={node.x}
                      y={node.y}
                      width={node.w}
                      height={node.h}
                      rx={4}
                    />
                    <text
                      className={g.nodeLabelOverflow}
                      x={node.x + NODE_PAD_X}
                      y={node.y + node.h / 2 + 4}
                    >
                      {node.label}
                    </text>
                  </g>
                );
              }

              const isToken = node.kind === "token";
              const isSelected = isToken && node.isSelected;
              const swatch = isToken ? node.swatch : undefined;
              const textX =
                node.x + NODE_PAD_X + (swatch ? SWATCH_SIZE + SWATCH_GAP : 0);
              const fullName = isToken ? node.name : node.label;
              const ariaLabel = isToken
                ? `${node.name}, token${isSelected ? ", selected" : ""}`
                : `${node.label}, component`;

              return (
                <g
                  key={node.id}
                  className={g.nodeInteractive}
                  role="button"
                  tabIndex={0}
                  aria-label={ariaLabel}
                  data-site-graph-node={isToken ? node.name : node.slug}
                  onClick={(event) => onNodeClick(event, node)}
                  onKeyDown={(event) => onNodeKeyDown(event, node)}
                >
                  <title>{fullName}</title>
                  <rect
                    className={isSelected ? g.nodeBoxSelected : g.nodeBox}
                    x={node.x}
                    y={node.y}
                    width={node.w}
                    height={node.h}
                    rx={4}
                  />
                  {isSelected ? (
                    <rect
                      className={g.nodeHatchOverlay}
                      x={node.x}
                      y={node.y}
                      width={node.w}
                      height={node.h}
                      rx={4}
                      fill={`url(#${hatchId})`}
                    />
                  ) : null}
                  {swatch ? (
                    <rect
                      className={g.swatch}
                      x={node.x + NODE_PAD_X}
                      y={node.y + (node.h - SWATCH_SIZE) / 2}
                      width={SWATCH_SIZE}
                      height={SWATCH_SIZE}
                      rx={2}
                      fill={swatch}
                    />
                  ) : null}
                  <text
                    className={
                      isSelected
                        ? `${g.nodeLabel} ${g.nodeLabelSelected}`
                        : g.nodeLabel
                    }
                    x={textX}
                    y={node.y + node.h / 2 + 4}
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <p className={g.hint}>
        Drag or use arrow keys to pan. Pinch, Ctrl + scroll, or press + and - to
        zoom. Select any node to inspect it.
      </p>

      <swc-accordion quiet size="s" className={g.disclosure}>
        <swc-accordion-item>
          <span slot="label">Show as lists</span>
          <div className={g.listColumns}>
            <div className={g.listGroup}>
              <h3 className={g.listHeading}>
                Resolves through ({graph.ancestors.length})
              </h3>
              {graph.ancestors.length > 0 ? (
                <ul className={g.listItems}>
                  {graph.ancestors.map((name) => (
                    <li key={name}>
                      <button
                        type="button"
                        className={`${s.textButton} ${s.mono} ${g.listItemButton}`}
                        onClick={() => onSelectToken(name)}
                      >
                        {name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={g.listNone}>None (raw value)</p>
              )}
            </div>

            <div className={g.listGroup}>
              <h3 className={g.listHeading}>This token</h3>
              <ul className={g.listItems}>
                <li className={`${s.mono} ${g.listItemButton}`}>
                  {token.name}
                </li>
              </ul>
            </div>

            <div className={g.listGroup}>
              <h3 className={g.listHeading}>
                Aliased by ({allDescendants.length})
              </h3>
              {allDescendants.length > 0 ? (
                <ul className={g.listItems}>
                  {allDescendants.map(({ name, level }) => (
                    <li key={name}>
                      <button
                        type="button"
                        className={`${s.textButton} ${s.mono} ${g.listItemButton}`}
                        onClick={() => onSelectToken(name)}
                      >
                        {name}
                        {level > 1 ? (
                          <span className={s.tag}>L{level}</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={g.listNone}>None</p>
              )}
            </div>

            <div className={g.listGroup}>
              <h3 className={g.listHeading}>
                Used by components ({graph.components.length})
              </h3>
              {graph.components.length > 0 ? (
                <ul className={g.listItems}>
                  {graph.components.map((comp) => (
                    <li key={comp.slug}>
                      <button
                        type="button"
                        className={`${s.textButton} ${g.listItemButton}`}
                        onClick={() =>
                          openComponentPreview({
                            componentName: comp.slug,
                            hotToken: token.name,
                          })
                        }
                      >
                        {comp.label}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={g.listNone}>None</p>
              )}
            </div>
          </div>
        </swc-accordion-item>
      </swc-accordion>
    </div>
  );
}
