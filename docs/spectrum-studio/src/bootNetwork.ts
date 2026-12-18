// Copyright 2026 Adobe. All rights reserved.
// The app's boot loader: a network that grows out from one shared source. The build writes this
// file straight into index.html (see scripts/boot-network-vite.ts), so it starts on the very first
// frame, before any app code downloads. It must stay self-contained: no imports, and every export
// is a plain function or constant.

export const BOOT_NETWORK = {
  grid: 16,
  nodes: 18,
  /** Share of the smaller screen side the network may cover. */
  spread: 0.6,
  minDistance: 16,
  maxDistance: 104,
  /** Closest two nodes may sit. */
  spacing: 40,
  spokes: 7,
  /** How far spokes stray from even spacing, as a share of the gap between them. */
  jitter: 0.45,
  /** How far, in degrees, later nodes may turn from their arm's outward direction. */
  fan: 40,
  /** Chance that a new node also links to a nearby node. */
  cross: 0.75,
  crossRange: 224,
  link: 620,
  /** How much each link overlaps the one before it. */
  overlap: 0.45,
  hold: 550,
  fade: 600,
  /** Pause after one network fades and before the next begins. */
  rest: 200,
  /** Networks per loop. */
  perCycle: 3,
  spotRadius: 460,
  spotDuration: 16_000,
} as const;

export interface BootNetworkNode {
  x: number;
  y: number;
  parent: number;
  arm: number;
  kind: "base" | "alias";
  children: number;
  /** Distance from the shared source. */
  r: number;
}

export interface BootNetworkLink {
  from: number;
  to: number;
  cross: boolean;
}

/** True when a line from a to b would pass close to any node other than its ends. */
function crowds(
  nodes: BootNetworkNode[],
  a: { x: number; y: number },
  b: { x: number; y: number },
  skip: number[],
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy || 1;
  return nodes.some((node, index) => {
    if (skip.includes(index) || node === a) return false;
    const t = Math.max(
      0,
      Math.min(1, ((node.x - a.x) * dx + (node.y - a.y) * dy) / length),
    );
    return Math.hypot(a.x + t * dx - node.x, a.y + t * dy - node.y) < 14;
  });
}

/**
 * One network on the dot grid. Evenly spaced spokes leave the shared source first; then the arm
 * with the fewest nodes always grows next, outward from one of its nodes, so no single branch runs
 * off on its own. New nodes sometimes link across to a nearby node in another arm.
 */
export function planBootNetwork(
  width: number,
  height: number,
  random: () => number = Math.random,
) {
  const N = BOOT_NETWORK;
  const g = N.grid;
  const cx = Math.round(width / 2 / g) * g + g / 2;
  const cy = Math.round(height / 2 / g) * g + g / 2;
  const radius = (Math.min(width, height) * N.spread) / 2;
  const snap = (value: number) => Math.round((value - g / 2) / g) * g + g / 2;
  const nodes: BootNetworkNode[] = [
    { x: cx, y: cy, parent: -1, arm: -1, kind: "base", children: 0, r: 0 },
  ];
  const links: BootNetworkLink[] = [];
  const spokes = Math.min(N.spokes, N.nodes - 1);
  const armSize: number[] = new Array(spokes).fill(0);
  const turn = random() * Math.PI * 2;
  const fan = (N.fan * Math.PI) / 180;
  const pickOne = <T>(items: T[]) =>
    items[Math.min(items.length - 1, Math.floor(random() * items.length))];
  for (
    let tries = 0;
    nodes.length < N.nodes && tries < N.nodes * 300;
    tries++
  ) {
    const placed = nodes.length - 1;
    let parent: number;
    let arm: number;
    let angle: number;
    if (placed < spokes) {
      arm = placed;
      parent = 0;
      angle =
        turn +
        (arm / spokes) * Math.PI * 2 +
        ((random() - 0.5) * N.jitter * Math.PI) / spokes;
    } else {
      const fewest = Math.min(...armSize);
      if (fewest === Infinity) break;
      arm = pickOne(
        armSize.flatMap((size, index) => (size === fewest ? [index] : [])),
      );
      const growable = nodes.flatMap((node, index) =>
        node.arm === arm && node.children < 2 ? [index] : [],
      );
      if (!growable.length) {
        armSize[arm] = Infinity;
        continue;
      }
      parent = pickOne(growable);
      const from = nodes[parent];
      angle = Math.atan2(from.y - cy, from.x - cx) + (random() * 2 - 1) * fan;
    }
    const from = nodes[parent];
    const distance = N.minDistance + random() * (N.maxDistance - N.minDistance);
    const x = snap(from.x + Math.cos(angle) * distance);
    const y = snap(from.y + Math.sin(angle) * distance);
    const r = Math.hypot(x - cx, y - cy);
    if (r > radius || r < from.r + g) continue;
    if (nodes.some((node) => Math.hypot(node.x - x, node.y - y) < N.spacing))
      continue;
    if (crowds(nodes, from, { x, y }, [parent])) continue;
    const id = nodes.length;
    nodes.push({ x, y, parent, arm, kind: "alias", children: 0, r });
    armSize[arm]++;
    from.children++;
    links.push({ from: parent, to: id, cross: false });
    if (random() < N.cross) {
      const nearby = nodes.flatMap((node, index) =>
        index !== id &&
        index !== parent &&
        Math.hypot(node.x - x, node.y - y) <= N.crossRange &&
        !crowds(nodes, node, { x, y }, [index, id])
          ? [index]
          : [],
      );
      if (nearby.length)
        links.push({ from: id, to: pickOne(nearby), cross: true });
    }
  }
  return { nodes, links, cx, cy };
}

/**
 * When each part of one network plays, in milliseconds from its start. Branches start one after
 * another, overlapping; a cross link starts just after the node it leaves appears.
 */
export function bootNetworkTimeline(
  nodes: BootNetworkNode[],
  links: BootNetworkLink[],
) {
  const N = BOOT_NETWORK;
  const step = N.link * (1 - N.overlap);
  const shownAt: number[] = new Array(nodes.length).fill(0);
  const filledAt: number[] = new Array(nodes.length).fill(Infinity);
  let next = 0;
  const linkTimes = links.map((link) => {
    const start = link.cross ? shownAt[link.from] + 120 : next;
    const duration = link.cross ? N.link * 0.9 : N.link;
    if (link.cross) {
      filledAt[link.to] = Math.min(filledAt[link.to], start + duration);
    } else {
      shownAt[link.to] = start + duration;
      filledAt[link.from] = Math.min(filledAt[link.from], start + duration);
      next += step;
    }
    return { start, duration };
  });
  const settled = Math.max(
    ...shownAt.map((at) => at + 320),
    ...linkTimes.map(({ start, duration }) => start + duration + 120),
    ...filledAt.map((at, index) =>
      at < Infinity ? Math.max(at, shownAt[index] + 200) + 280 : 0,
    ),
  );
  const fadeAt = settled + N.hold;
  return { linkTimes, shownAt, filledAt, fadeAt, end: fadeAt + N.fade };
}

export interface BootFrame {
  at: number;
  opacity?: number;
  transform?: string;
  easing?: string;
}

/** Timed frames as keyframes for one loop, holding the first and last frames out to its ends. */
export function bootKeyframes(frames: BootFrame[], duration: number) {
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

const SPOT_PATH = [
  [0.18, 0.3],
  [0.62, 0.22],
  [0.8, 0.7],
  [0.38, 0.78],
  [0.22, 0.55],
];
const GROW = "cubic-bezier(.3,.7,.4,1)";

/**
 * Runs the network inside `root` (the boot markup in index.html). A few networks are planned up
 * front and handed to the browser as one looping set of opacity and transform animations, with no
 * timers, so they keep playing while the app's code downloads and starts. Reduced motion, or a
 * browser without the Web Animations API, draws one finished network instead.
 */
export function startBootNetwork(
  root: HTMLElement,
  random: () => number = Math.random,
) {
  const N = BOOT_NETWORK;
  const layer = root.querySelector<HTMLElement>(".bootNet")!;
  const spot = root.querySelector<HTMLElement>(".bootSpot")!;
  const spotDots = spot.firstElementChild as HTMLElement;
  const animations: Animation[] = [];
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const canAnimate = typeof root.animate === "function";
  // Each network replays the random values recorded when its length was planned.
  let draw = random;

  const place = (element: HTMLElement, x: number, y: number, size: number) =>
    Object.assign(element.style, {
      left: `${x - size / 2}px`,
      top: `${y - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
    });

  function drawNetwork(
    width: number,
    height: number,
    at: number,
    cycle?: number,
  ) {
    const { nodes, links } = planBootNetwork(width, height, draw);
    const timeline = bootNetworkTimeline(nodes, links);
    const group = document.createElement("div");
    group.className = "bootNetGroup";
    layer.append(group);
    const play = (element: Element, frames: BootFrame[]) => {
      if (cycle === undefined) return;
      animations.push(
        element.animate(
          bootKeyframes(
            frames.map((frame) => ({ ...frame, at: at + frame.at })),
            cycle,
          ),
          { duration: cycle, iterations: Infinity, fill: "both" },
        ),
      );
    };
    const edges = document.createElement("div");
    links.forEach((link, index) => {
      const a = nodes[link.from];
      const b = nodes[link.to];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const rotate = `rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)`;
      const { start, duration } = timeline.linkTimes[index];
      const edge = document.createElement("div");
      edge.className = link.cross ? "bootEdge bootEdgeCross" : "bootEdge";
      Object.assign(edge.style, {
        left: `${a.x}px`,
        top: `${a.y}px`,
        width: `${length}px`,
        transform: `${rotate} scaleX(1)`,
      });
      edges.append(edge);
      play(edge, [
        { at: start, transform: `${rotate} scaleX(0)`, easing: GROW },
        { at: start + duration, transform: `${rotate} scaleX(1)` },
      ]);
      if (cycle === undefined) return;
      // A short accent glint travels along the link as it grows.
      const signal = document.createElement("div");
      signal.className = "bootSignal";
      Object.assign(signal.style, {
        left: `${a.x}px`,
        top: `${a.y}px`,
        width: `${length}px`,
        transform: rotate,
      });
      const glint = document.createElement("i");
      signal.append(glint);
      edges.append(signal);
      const span = duration + 120;
      play(signal, [
        { at: start, opacity: 0 },
        { at: start + span * 0.15, opacity: 1 },
        { at: start + span * 0.8, opacity: 1 },
        { at: start + span, opacity: 0 },
      ]);
      play(glint, [
        { at: start, transform: "translateX(0px)", easing: GROW },
        { at: start + duration, transform: `translateX(${length}px)` },
      ]);
    });
    group.append(edges);
    nodes.forEach((node, index) => {
      const shape = document.createElement("div");
      shape.className = "bootNode";
      shape.dataset.kind = node.kind;
      place(shape, node.x, node.y, node.kind === "base" ? 12 : 10);
      const fill = document.createElement("b");
      shape.append(fill);
      group.append(shape);
      const shown = timeline.shownAt[index];
      play(shape, [
        { at: shown, transform: "scale(0)" },
        { at: shown + 192, transform: "scale(1.25)" },
        { at: shown + 320, transform: "scale(1)" },
      ]);
      // A node fills in once something has branched from it or linked to it.
      const filled = timeline.filledAt[index];
      if (node.kind !== "alias" || filled === Infinity) return;
      if (cycle === undefined) {
        fill.style.opacity = "1";
        return;
      }
      const fillAt = Math.max(filled, shown + 200);
      play(fill, [
        { at: fillAt, opacity: 0 },
        { at: fillAt + 280, opacity: 1 },
      ]);
      const halo = document.createElement("div");
      halo.className = "bootHalo";
      place(halo, node.x, node.y, 26);
      group.append(halo);
      play(halo, [
        { at: shown, opacity: 0, transform: "scale(.3)" },
        { at: shown, opacity: 0.7, transform: "scale(.3)", easing: "ease-out" },
        { at: shown + 700, opacity: 0, transform: "scale(1.3)" },
      ]);
    });
    play(group, [
      { at: 0, opacity: 0 },
      { at: 0, opacity: 1 },
      { at: timeline.fadeAt, opacity: 1, easing: "ease-in" },
      { at: timeline.end, opacity: 0 },
    ]);
    return timeline.end;
  }

  function driftSpotlight(width: number, height: number) {
    const points = SPOT_PATH.map(([x, y]) => [
      x * width - N.spotRadius,
      y * height - N.spotRadius,
    ]);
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
    const timing = {
      duration: N.spotDuration,
      iterations: Infinity,
      direction: "alternate" as const,
    };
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
    const g = N.grid;
    const cx = Math.round(width / 2 / g) * g + g / 2;
    const cy = Math.round(height / 2 / g) * g + g / 2;
    root.style.setProperty("--boot-x", `${(((cx - g / 2) % g) + g) % g}px`);
    root.style.setProperty("--boot-y", `${(((cy - g / 2) % g) + g) % g}px`);
    root.style.setProperty("--boot-w", `${width}px`);
    root.style.setProperty("--boot-h", `${height}px`);
    driftSpotlight(width, height);
    if (motion?.matches || !canAnimate) {
      drawNetwork(width, height, 0);
      return;
    }
    // Plan each network's length first, then play them back to back in one loop.
    const lengths: number[] = [];
    const seeds: number[][] = [];
    for (let index = 0; index < N.perCycle; index++) {
      const values: number[] = [];
      const recording = () => {
        const value = random();
        values.push(value);
        return value;
      };
      const { nodes, links } = planBootNetwork(width, height, recording);
      lengths.push(bootNetworkTimeline(nodes, links).end);
      seeds.push(values);
    }
    const cycle = lengths.reduce((total, length) => total + length + N.rest, 0);
    let at = 0;
    seeds.forEach((values, index) => {
      let next = 0;
      draw = () => values[next++] ?? random();
      drawNetwork(width, height, at, cycle);
      at += lengths[index] + N.rest;
    });
    draw = random;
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
