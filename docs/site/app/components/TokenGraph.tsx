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
import { useOverlays } from "../overlays/OverlayContext";
import s from "../site.module.css";
import type { ColorScheme, TokenEntry, UsageIndex } from "../types";
import {
  buildTokenGraph,
  clampZoom,
  NODE_PAD_X,
  PAD_Y,
  PAN_STEP_PX,
  SWATCH_GAP,
  SWATCH_SIZE,
  ZOOM_STEP,
  type GraphNode,
} from "../utils/tokenGraphLayout";
import { InfoTip } from "./InfoTip";
import g from "./TokenGraph.module.css";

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
