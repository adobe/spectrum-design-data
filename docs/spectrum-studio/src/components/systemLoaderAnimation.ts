// Copyright 2026 Adobe. All rights reserved.

/** Matches the home hero's dot grid spacing. */
export const LOADER_GAP = 16;
/** Matches PageSkeleton: quick loads finish before anything shows. */
export const LOADER_DELAY = 500;
export const LOADER_TIMING = {
  link: 520,
  appear: 260,
  hold: 200,
  fade: 600,
  stagger: 70,
  restMin: 150,
  restMax: 700,
} as const;

export type LoaderNodeKind = "base" | "alias" | "output";

export interface LoaderNode {
  x: number;
  y: number;
  parent: number;
  depth: number;
  kind: LoaderNodeKind;
}

export interface LoaderGrid {
  columns: number;
  rows: number;
  left: number;
  top: number;
}

export function loaderGrid(width: number, height: number): LoaderGrid {
  const columns = Math.floor(Math.max(0, width) / LOADER_GAP) + 1;
  const rows = Math.floor(Math.max(0, height) / LOADER_GAP) + 1;
  return {
    columns,
    rows,
    left: (width - (columns - 1) * LOADER_GAP) / 2,
    top: (height - (rows - 1) * LOADER_GAP) / 2,
  };
}

/**
 * One centered chain on the dot grid: a base value flows through aliases to an output, and the
 * last link forks into a second output, like a token reaching two components.
 */
export function planLoaderChain(
  grid: LoaderGrid,
  count = 3,
  random: () => number = Math.random,
): LoaderNode[] {
  const int = (min: number, max: number) =>
    min + Math.min(max - min, Math.floor(random() * (max - min + 1)));
  const clampRow = (row: number) =>
    Math.min(Math.max(row, 2), Math.max(2, grid.rows - 3));
  const steps = Array.from({ length: Math.max(1, count - 1) }, () => ({
    columns: int(3, 5),
    rows: int(-2, 2),
  }));
  const span = steps.reduce((total, step) => total + step.columns, 0);
  const rise = steps.reduce((total, step) => total + step.rows, 0);
  const cells = [
    {
      column: Math.max(0, Math.round((grid.columns - 1 - span) / 2)),
      row: clampRow(Math.round((grid.rows - 1) / 2) - Math.round(rise / 2)),
      parent: -1,
      depth: 0,
    },
  ];
  steps.forEach((step, index) => {
    const previous = cells[index];
    cells.push({
      column: previous.column + step.columns,
      row: clampRow(previous.row + step.rows),
      parent: index,
      depth: index + 1,
    });
  });
  if (cells.length >= 3) {
    const parent = cells[cells.length - 2];
    const last = cells[cells.length - 1];
    const offset = int(2, 3);
    cells.push({
      column: last.column + int(0, 1),
      row: clampRow(last.row + (last.row <= parent.row ? offset : -offset)),
      parent: cells.length - 2,
      depth: last.depth,
    });
  }
  const deepest = Math.max(...cells.map((cell) => cell.depth));
  return cells.map((cell) => ({
    x: grid.left + cell.column * LOADER_GAP,
    y: grid.top + cell.row * LOADER_GAP,
    parent: cell.parent,
    depth: cell.depth,
    kind:
      cell.depth === 0 ? "base" : cell.depth === deepest ? "output" : "alias",
  }));
}

const NODE_REACH: Record<LoaderNodeKind, number> = {
  base: 4,
  alias: 3.5,
  output: 5,
};

/** A curve that leaves and arrives level, stopping just short of each node. */
export function loaderEdgePath(from: LoaderNode, to: LoaderNode) {
  const startX = from.x + NODE_REACH[from.kind] + 2;
  const endX = to.x - NODE_REACH[to.kind] - 2;
  const middle = (startX + endX) / 2;
  return `M${startX},${from.y} C${middle},${from.y} ${middle},${to.y} ${endX},${to.y}`;
}

/** When each node appears, and when the whole chain fades and ends, in milliseconds. */
export function loaderChainTimeline(nodes: LoaderNode[]) {
  const { appear, link, hold, fade, stagger } = LOADER_TIMING;
  const starts: number[] = [];
  nodes.forEach((node, index) => {
    starts[index] =
      node.parent < 0 ? 0 : starts[node.parent] + appear * 0.4 + link;
  });
  const fadeStart = Math.max(...starts) + appear + hold;
  const deepest = Math.max(...nodes.map((node) => node.depth));
  return {
    starts,
    fadeStart,
    end: fadeStart + fade + stagger * (deepest + 1),
  };
}

/** A chain's edge box: where its curve sits, padded so the stroke is not clipped. */
export function loaderEdgeBox(from: LoaderNode, to: LoaderNode) {
  const pad = 2;
  const startX = from.x + NODE_REACH[from.kind] + 2;
  const endX = to.x - NODE_REACH[to.kind] - 2;
  const left = startX - pad;
  const top = Math.min(from.y, to.y) - pad;
  return {
    left,
    top,
    width: endX - startX + pad * 2,
    height: Math.abs(to.y - from.y) + pad * 2,
  };
}

export interface LoaderCycleChain {
  nodes: LoaderNode[];
  timeline: ReturnType<typeof loaderChainTimeline>;
  /** When this chain starts within the cycle, in milliseconds. */
  at: number;
}

/**
 * Several chains played one after another, planned up front so the whole loop can be handed to the
 * browser at once and keeps playing even while the page is busy loading.
 */
export function planLoaderCycle(
  grid: LoaderGrid,
  random: () => number = Math.random,
  count = 4,
) {
  const { restMin, restMax } = LOADER_TIMING;
  const chains: LoaderCycleChain[] = [];
  let at = 0;
  for (let index = 0; index < count; index++) {
    const nodes = planLoaderChain(grid, 3, random);
    const timeline = loaderChainTimeline(nodes);
    chains.push({ nodes, timeline, at });
    at += timeline.end + restMin + random() * (restMax - restMin);
  }
  return { chains, duration: at };
}

export interface LoaderFrame {
  at: number;
  opacity?: number;
  transform?: string;
  easing?: string;
}

/**
 * Turns timed frames into looping keyframes for one cycle. Only opacity and transform change, so
 * the browser can keep playing them while the page is busy.
 */
export function loaderKeyframes(frames: LoaderFrame[], duration: number) {
  const sorted = [...frames].sort((a, b) => a.at - b.at);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return [
    { ...first, at: 0, easing: undefined },
    ...sorted,
    { ...last, at: duration, easing: undefined },
  ].map(({ at, easing, ...properties }) => ({
    ...properties,
    offset: Math.min(1, Math.max(0, at / duration)),
    ...(easing ? { easing } : {}),
  }));
}

const EASE = "cubic-bezier(.45,0,.25,1)";
const SPOT_RADIUS = 460;
const SPOT_PATH = [
  [0.18, 0.3],
  [0.62, 0.22],
  [0.8, 0.7],
  [0.38, 0.78],
  [0.22, 0.55],
] as const;
const SVG_NS = "http://www.w3.org/2000/svg";

function box(
  className: string,
  {
    left,
    top,
    width,
    height,
  }: { left: number; top: number; width: number; height: number },
) {
  const element = document.createElement("div");
  element.className = className;
  Object.assign(element.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
  });
  return element;
}

function curve(className: string, from: LoaderNode, to: LoaderNode) {
  const { left, top, width, height } = loaderEdgeBox(from, to);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("viewBox", `${left} ${top} ${width} ${height}`);
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", loaderEdgePath(from, to));
  svg.append(path);
  return svg;
}

function nodeBox(node: LoaderNode) {
  const size = node.kind === "output" ? 10 : NODE_REACH[node.kind] * 2;
  const shape = box("systemLoaderNode", {
    left: node.x - size / 2,
    top: node.y - size / 2,
    width: size,
    height: size,
  });
  shape.dataset.kind = node.kind;
  const fill = document.createElement("div");
  fill.className = "systemLoaderFill";
  shape.append(fill);
  return { shape, fill };
}

/**
 * Runs the loader inside `root`. The whole loop (several chains and the spotlight drift) is planned
 * up front and handed to the browser as looping opacity and transform animations, with no timers.
 * The browser can keep those running while the page is busy, which is exactly when a loader shows.
 * Reduced motion, or a browser without the Web Animations API, draws one finished chain instead.
 * `delay` holds the chains back to match the loader's delayed fade-in; the app's boot loader uses 0.
 */
export function startSystemLoader(
  root: HTMLElement,
  random: () => number = Math.random,
  delay = LOADER_DELAY,
) {
  const layer = root.querySelector<HTMLElement>(".systemLoaderChains")!;
  const spot = root.querySelector<HTMLElement>(".systemLoaderSpot")!;
  const spotDots = spot.firstElementChild as HTMLElement;
  const animations: Animation[] = [];
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const canAnimate = typeof root.animate === "function";

  /** Builds one chain's elements; with `cycle`, also hands its looping animations to the browser. */
  function drawChain(chain: LoaderCycleChain, cycle?: number) {
    const { nodes, timeline, at } = chain;
    const { appear, link, fade, stagger } = LOADER_TIMING;
    const fadeAt = (node: LoaderNode) =>
      at + timeline.fadeStart + node.depth * stagger;
    const play = (element: Element, frames: LoaderFrame[]) => {
      if (cycle === undefined) return;
      animations.push(
        element.animate(loaderKeyframes(frames, cycle), {
          duration: cycle,
          delay,
          iterations: Infinity,
          fill: "both",
        }),
      );
    };
    for (const node of nodes) {
      if (node.parent < 0) continue;
      const from = nodes[node.parent];
      const edge = loaderEdgeBox(from, node);
      const start = at + timeline.starts[node.parent] + appear * 0.4;
      const end = start + link;
      // The line is revealed through a window sliding over it, with the line held still inside.
      const reveal = box("systemLoaderEdge", edge);
      const line = curve("systemLoaderCurve", from, node);
      reveal.append(line);
      layer.append(reveal);
      // A short accent window travels along the line as the value flows through it.
      const dash = Math.min(14, edge.width * 0.3);
      const signal = box("systemLoaderSignal", edge);
      const slider = box("systemLoaderEdge", {
        ...edge,
        left: 0,
        top: 0,
        width: dash,
      });
      slider.append(curve("systemLoaderCurve", from, node));
      signal.append(slider);
      layer.append(signal);
      if (cycle === undefined) continue;
      play(reveal, [
        {
          at: start,
          opacity: 1,
          transform: `translateX(${-edge.width}px)`,
          easing: EASE,
        },
        { at: end, opacity: 1, transform: "translateX(0px)" },
        {
          at: fadeAt(node),
          opacity: 1,
          transform: "translateX(0px)",
          easing: "ease-in",
        },
        { at: fadeAt(node) + fade, opacity: 0, transform: "translateX(0px)" },
      ]);
      play(line, [
        { at: start, transform: `translateX(${edge.width}px)`, easing: EASE },
        { at: end, transform: "translateX(0px)" },
      ]);
      play(signal, [
        { at: start, opacity: 0 },
        { at: start + link * 0.25, opacity: 0.9 },
        { at: start + link * 0.8, opacity: 0.9 },
        { at: end, opacity: 0 },
      ]);
      play(slider, [
        { at: start, transform: `translateX(${-dash}px)`, easing: EASE },
        { at: end, transform: `translateX(${edge.width}px)` },
      ]);
      play(slider.firstElementChild!, [
        { at: start, transform: `translateX(${dash}px)`, easing: EASE },
        { at: end, transform: `translateX(${-edge.width}px)` },
      ]);
    }
    nodes.forEach((node, index) => {
      const { shape, fill } = nodeBox(node);
      const halo = box("systemLoaderHalo", {
        left: node.x - 5,
        top: node.y - 5,
        width: 10,
        height: 10,
      });
      layer.append(halo, shape);
      if (cycle === undefined) {
        shape.style.opacity = "1";
        if (node.kind === "alias") fill.style.opacity = "1";
        return;
      }
      const start = at + timeline.starts[index];
      const hidden = fadeAt(node) + fade;
      play(shape, [
        { at: start, opacity: 0, transform: "scale(.3)", easing: "ease-out" },
        {
          at: start + appear * 0.6,
          opacity: 1,
          transform: "scale(1.15)",
          easing: "ease-out",
        },
        { at: start + appear, opacity: 1, transform: "scale(1)" },
        {
          at: fadeAt(node),
          opacity: 1,
          transform: "scale(1)",
          easing: "ease-in",
        },
        { at: hidden, opacity: 0, transform: "scale(1)" },
      ]);
      play(halo, [
        { at: start + 40, opacity: 0, transform: "scale(.6)" },
        {
          at: start + 40,
          opacity: 0.6,
          transform: "scale(.6)",
          easing: "cubic-bezier(.2,.6,.3,1)",
        },
        { at: start + 740, opacity: 0, transform: "scale(2.6)" },
      ]);
      // An alias fills in once its value has flowed on to the next node.
      if (node.kind === "alias") {
        const resolved = start + appear * 0.4 + link;
        play(fill, [
          { at: resolved, opacity: 0, easing: "ease-out" },
          { at: resolved + 280, opacity: 1 },
          { at: fadeAt(node), opacity: 1 },
          { at: hidden, opacity: 0 },
        ]);
      }
    });
  }

  function driftSpotlight(width: number, height: number) {
    const points = SPOT_PATH.map(
      ([x, y]) => [x * width - SPOT_RADIUS, y * height - SPOT_RADIUS] as const,
    );
    const timing = {
      duration: 16_000,
      iterations: Infinity,
      direction: "alternate" as const,
    };
    const frames = (sign: number) =>
      points.map(([x, y]) => ({
        transform: `translate(${sign * x}px, ${sign * y}px)`,
        easing: "ease-in-out",
      }));
    if (motion?.matches || !canAnimate) {
      spot.style.transform = frames(1)[0].transform;
      spotDots.style.transform = frames(-1)[0].transform;
      return;
    }
    animations.push(
      spot.animate(frames(1), timing),
      spotDots.animate(frames(-1), timing),
    );
  }

  let size = "";
  function begin() {
    const width = root.clientWidth;
    const height = root.clientHeight;
    size = `${width}x${height}`;
    animations.forEach((animation) => animation.cancel());
    animations.length = 0;
    layer.replaceChildren();
    const grid = loaderGrid(width, height);
    root.style.setProperty(
      "--system-loader-x",
      `${grid.left - LOADER_GAP / 2}px`,
    );
    root.style.setProperty(
      "--system-loader-y",
      `${grid.top - LOADER_GAP / 2}px`,
    );
    root.style.setProperty("--system-loader-w", `${width}px`);
    root.style.setProperty("--system-loader-h", `${height}px`);
    driftSpotlight(width, height);
    if (motion?.matches || !canAnimate) {
      drawChain(planLoaderCycle(grid, random, 1).chains[0]);
      return;
    }
    const cycle = planLoaderCycle(grid, random);
    for (const chain of cycle.chains) drawChain(chain, cycle.duration);
  }

  const resize =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (`${root.clientWidth}x${root.clientHeight}` !== size) begin();
        })
      : undefined;
  resize?.observe(root);
  motion?.addEventListener?.("change", begin);
  begin();
  return () => {
    resize?.disconnect();
    motion?.removeEventListener?.("change", begin);
    animations.forEach((animation) => animation.cancel());
    layer.replaceChildren();
  };
}
