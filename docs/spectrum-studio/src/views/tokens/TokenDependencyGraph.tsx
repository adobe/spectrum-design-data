// Copyright 2026 Adobe. All rights reserved.
import {
  Button,
  Disclosure,
  DisclosurePanel,
  DisclosureTitle,
  Link,
  ProgressCircle,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useLayoutEffect, useMemo, useRef } from "react";
import { CategoryIcon } from "../../components/CategoryIcon";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { ZoomBar } from "../../components/ZoomBar";
import { useCanvasPanZoom } from "../../panels/design/useCanvasPanZoom";
import {
  ruleNodeId,
  type GraphNode,
  type TokenDependencyGraph as Graph,
} from "../../features/tokens/dependencyGraph";
import {
  GRAPH_HEADER_HEIGHT,
  layoutTokenDependencyGraph,
  ownerKindLabel,
  ruleNodeText,
} from "../../features/tokens/dependencyGraphLayout";
import "./TokenDependencyGraph.css";

const MIN_INITIAL_ZOOM = 0.8;
const FRAME_PADDING = 48;
const headingStyles = style({ font: "title", margin: 0 });
const countStyles = style({ font: "ui-sm", color: "neutral-subdued" });
const messageStyles = style({
  font: "ui",
  color: "neutral-subdued",
  padding: 24,
  textAlign: "center",
});
const listsStyles = style({
  display: "grid",
  gap: 16,
  gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
});
const listHeadingStyles = style({
  font: "ui-sm",
  fontWeight: "bold",
  margin: 0,
});

export interface TokenDependencyGraphProps {
  graph?: Graph;
  /** Shown instead of the graph while usage data loads or when it fails. */
  status?: { kind: "loading" } | { kind: "error"; message: string };
  swatchFor?: (tokenId: string) => string | undefined;
  onSelectToken: (tokenId: string) => void;
  onOpenComponent: (componentId: string) => void;
  onOpenToken: (tokenId: string) => void;
  onExpandColumn: (columnId: string) => void;
  /** Centers the graph on a Structure, Style or rule node. */
  onSelectOwner: (nodeId: string) => void;
  /** Opens the overview of the centered Structure, Style or rule. */
  onOpenOwner: (nodeId: string) => void;
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;
const ownerCategory = {
  structure: "structures",
  style: "styles",
  "color-role": "colors",
} as const;

/** Dependency graph for one token: resolution chain, aliases and components. */
export function TokenDependencyGraph({
  graph,
  status,
  swatchFor,
  onSelectToken,
  onOpenComponent,
  onOpenToken,
  onExpandColumn,
  onSelectOwner,
  onOpenOwner,
}: TokenDependencyGraphProps) {
  const stage = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const canvas = useCanvasPanZoom(".tokenGraphNode");
  const layout = useMemo(
    () => (graph ? layoutTokenDependencyGraph(graph) : undefined),
    [graph],
  );
  const selected = layout?.nodes.find(
    (item) => item.node.id === graph?.focusId,
  );
  const fitKey =
    graph && layout ? `${graph.focusId}:${layout.width}x${layout.height}` : "";
  const latestCanvas = useRef(canvas);
  latestCanvas.current = canvas;
  useLayoutEffect(() => {
    const frame = stage.current;
    if (!fitKey || !layout || !frame || !selected) return;
    const size = { width: frame.clientWidth, height: frame.clientHeight };
    if (!size.width || !size.height) return;
    const bounds = { x: 0, y: 0, width: layout.width, height: layout.height };
    const fitted = Math.min(
      (size.width - FRAME_PADDING) / Math.max(1, bounds.width),
      (size.height - FRAME_PADDING) / Math.max(1, bounds.height),
    );
    if (fitted >= MIN_INITIAL_ZOOM) {
      latestCanvas.current.fitBounds(bounds, size);
      return;
    }
    const width = (size.width - FRAME_PADDING) / MIN_INITIAL_ZOOM;
    const height = (size.height - FRAME_PADDING) / MIN_INITIAL_ZOOM;
    latestCanvas.current.fitBounds(
      {
        x: selected.x + selected.width / 2 - width / 2,
        y: selected.y + selected.height / 2 - height / 2,
        width,
        height,
      },
      size,
    );
    // Fit only when the selected token or graph size changes, not on pan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  const activate = (node: GraphNode) => {
    if (node.kind === "token") onSelectToken(node.tokenId);
    else if (node.kind === "owner") onSelectOwner(node.id);
    else if (node.kind === "rule") onSelectOwner(ruleNodeId(node.ruleId));
    else if (node.kind === "component") onOpenComponent(node.componentId);
    else onExpandColumn(node.columnId);
  };
  const isFocus = (node: GraphNode) => node.id === graph?.focusId;
  const nodeLabel = (node: GraphNode) =>
    node.kind === "token"
      ? isFocus(node)
        ? `${node.label}, selected token`
        : `Select ${node.label}`
      : node.kind === "owner"
        ? `${node.label}, ${ownerKindLabel(node.ownerKind)} that creates ${plural(node.generated, "token", "tokens")}${isFocus(node) ? ", selected" : ""}`
        : node.kind === "rule"
          ? `${node.label} rule${node.outputLabel ? `, ${node.outputLabel}` : ""}, shapes ${plural(node.shaped, "token", "tokens")}${isFocus(node) ? ", selected" : ""}`
          : node.kind === "component"
            ? `${node.label}, component. Show token usage`
            : `Show ${node.hidden} more`;
  const ownerCount = graph?.owners.length ?? 0;
  const ruleCount = graph?.rules.length ?? 0;
  const focusName = graph?.owner
    ? `${ownerKindLabel(graph.owner.kind)} ${graph.owner.label}`
    : graph?.rule
      ? `Rule ${graph.rule.label}`
      : (selected?.node.label ?? "token");

  return (
    <section className="tokenGraphPane" aria-label="Dependency graph">
      <header className="tokenGraphHeader">
        <div className="tokenGraphTitle">
          <h2 className={headingStyles}>Dependency graph</h2>
          {graph && (
            <span className={countStyles}>
              {plural(graph.tokenCount, "token", "tokens")} ·{" "}
              {ownerCount > 0 &&
                `${plural(ownerCount, "Structure or Style", "Structures and Styles")} · `}
              {ruleCount > 0 && `${plural(ruleCount, "rule", "rules")} · `}
              {plural(graph.componentCount, "component", "components")}
            </span>
          )}
        </div>
        {graph && (
          <Button
            variant="secondary"
            size="S"
            aria-label={`Open ${focusName}`}
            onPress={() =>
              graph.tokenId
                ? onOpenToken(graph.tokenId)
                : onOpenOwner(graph.focusId)
            }
          >
            Open
          </Button>
        )}
      </header>
      <div className="tokenGraphCanvas">
        {!graph || !layout ? (
          <div className={messageStyles}>
            {status?.kind === "loading" ? (
              <ProgressCircle
                isIndeterminate
                size="S"
                aria-label="Loading token usage"
              />
            ) : status?.kind === "error" ? (
              status.message
            ) : (
              "Select a token to see what it resolves through, the Structures, Styles and rules that create it, what aliases it and which components use it."
            )}
          </div>
        ) : (
          <>
            <div
              ref={stage}
              className="tokenGraphStage"
              aria-label={`Dependency graph for ${focusName}`}
              aria-roledescription="Pannable graph"
              {...canvas.stageProps}
            >
              <div
                ref={content}
                style={{ ...canvas.viewportStyle, transformOrigin: "0 0" }}
              >
                <div
                  className="tokenGraphContent"
                  style={{ width: layout.width, height: layout.height }}
                >
                  <svg
                    className="tokenGraphEdges"
                    width={layout.width}
                    height={layout.height}
                    aria-hidden="true"
                  >
                    {layout.edges.map((edge) => (
                      <path
                        key={`${edge.from}->${edge.to}`}
                        d={edge.path}
                        data-on-path={edge.onPath || undefined}
                      />
                    ))}
                  </svg>
                  {layout.columns.map((column) => (
                    <div
                      key={column.id}
                      className="tokenGraphColumnLabel"
                      aria-hidden="true"
                      style={{
                        left: column.x,
                        width: column.width,
                        height: GRAPH_HEADER_HEIGHT,
                      }}
                    >
                      {column.label}
                    </div>
                  ))}
                  {layout.nodes.map(({ node, x, y, width, height }) => {
                    const swatch =
                      node.kind === "token"
                        ? swatchFor?.(node.tokenId)
                        : undefined;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        className="tokenGraphNode"
                        data-kind={node.kind}
                        data-owner-kind={
                          node.kind === "owner" ? node.ownerKind : undefined
                        }
                        data-selected={isFocus(node) || undefined}
                        aria-label={nodeLabel(node)}
                        aria-current={isFocus(node) ? "true" : undefined}
                        style={{ left: x, top: y, width, height }}
                        onClick={() => activate(node)}
                      >
                        {swatch && (
                          <span
                            className="tokenGraphSwatch"
                            style={{ backgroundColor: swatch }}
                          />
                        )}
                        {(node.kind === "owner" || node.kind === "rule") && (
                          <CategoryIcon
                            category={
                              node.kind === "rule"
                                ? "rules"
                                : ownerCategory[node.ownerKind]
                            }
                            UNSAFE_className="tokenGraphNodeIcon"
                            aria-hidden
                          />
                        )}
                        {node.kind === "token" ? (
                          <TokenNameTag name={node.label} />
                        ) : (
                          <span className="tokenGraphNodeText">
                            {node.kind === "rule"
                              ? ruleNodeText(node)
                              : node.label}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <ZoomBar canvas={canvas} stage={stage} content={content} />
          </>
        )}
      </div>
      {graph && (
        <div className="tokenGraphLists">
          <Disclosure>
            <DisclosureTitle>Show as lists</DisclosureTitle>
            <DisclosurePanel>
              <div className={listsStyles}>
                {graph.columns.map((column) => (
                  <section key={column.id} aria-label={column.label}>
                    <h3 className={listHeadingStyles}>
                      {column.label} ({column.total})
                    </h3>
                    <ul className="tokenGraphList">
                      {column.nodes.map((node) => (
                        <li key={node.id}>
                          {isFocus(node) ? (
                            node.kind === "token" ? (
                              <TokenNameTag name={node.label} />
                            ) : (
                              node.label
                            )
                          ) : (
                            <Link
                              isStandalone
                              isQuiet
                              onPress={() => activate(node)}
                            >
                              {node.kind === "owner"
                                ? `${ownerKindLabel(node.ownerKind)}: ${node.label}`
                                : node.kind === "rule"
                                  ? `Rule: ${ruleNodeText(node)}`
                                  : node.label}
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </DisclosurePanel>
          </Disclosure>
        </div>
      )}
      <div className="tokenGraphLive" role="status" aria-live="polite">
        {graph && selected
          ? `${focusName}: ${plural(graph.tokenCount, "token", "tokens")}, ${plural(graph.componentCount, "component", "components")}`
          : ""}
      </div>
    </section>
  );
}
