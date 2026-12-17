// Copyright 2026 Adobe. All rights reserved.
// Pure: one engine scene in, one blueprint drawing out. No DOM, so tests run it in Node over every
// recipe. Coordinates are CSS pixels in the drawing; the component sits at `origin`.

export interface SceneToken {
  prop: string;
  token: string;
  value: string;
  chain: string[];
  relationship?: { uuid: string; context: string; property: string };
}

export interface SceneNode {
  part: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string | null;
  stroke?: string | null;
  radius: number;
  text?: string | null;
  font_size: number;
  color?: string | null;
  icon?: { drawing?: { viewBox: string; paths: { d: string }[] } } | null;
  tokens: SceneToken[];
}

export interface SceneMeasurement {
  kind: string;
  part: string;
  prop: string;
  x: number;
  y: number;
  w: number;
  h: number;
  token: SceneToken;
}

export interface Scene {
  component: string;
  width: number;
  height: number;
  nodes: SceneNode[];
  measurements?: SceneMeasurement[];
  diagnostics?: unknown[];
}

export type Side = "top" | "bottom" | "left" | "right";

export type OutlineRole = "primary" | "detail" | "content" | "guide" | "focus";

export interface Outline {
  part: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  role: OutlineRole;
  text?: { value: string; x: number; y: number; size: number; length: number };
  icon?: { viewBox: [number, number, number, number]; paths: string[] };
}

export interface DimMark {
  kind: "dim";
  axis: "h" | "v";
  side: Side;
  lane: number;
  a: number;
  b: number;
  at: number;
  from: number;
  label: string;
  token: string;
  part: string;
  context?: string;
}

export interface LeaderMark {
  kind: "leader";
  points: [number, number][];
  label: string;
  token: string;
  part: string;
  context?: string;
}

export interface BalloonMark {
  kind: "balloon";
  n: number;
  part: string;
  x: number;
  y: number;
  anchor: [number, number];
}

export type Mark = DimMark | LeaderMark | BalloonMark;

export interface LabelBox {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}

export interface Plan {
  width: number;
  height: number;
  scale: number;
  outlines: Outline[];
  marks: Mark[];
  labels: LabelBox[];
}

export interface PlanOptions {
  // Width available for the whole drawing.
  frameWidth: number;
  // The drawing module (spacing-100) and the label type, from tokens.
  unit: number;
  fontSize: number;
  // Average advance of the label font, as a share of its size. Source Code Pro is 0.6.
  advance?: number;
  // Anatomy part names in parts-list order; balloons number parts by this list.
  anatomy: string[];
  maxScale?: number;
  // Caps the drawing so square and tall components stay proportionate on wide screens.
  maxWidth?: number;
  maxHeight?: number;
}

const PX = /^(-?[\d.]+)px$/;
const toPx = (value: string) => {
  const match = PX.exec(value);
  return match ? Number(match[1]) : undefined;
};
const fmt = (n: number) => String(Math.round(n * 10) / 10);

const ROLE_ORDER: Record<OutlineRole, number> = {
  guide: 0,
  detail: 1,
  primary: 2,
  content: 3,
  focus: 4,
};

function hasVisiblePaint(paint: string | null | undefined): boolean {
  if (!paint) return false;
  const value = paint.trim().toLowerCase();
  if (value === "" || value === "none" || value === "transparent") return false;
  if (/^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,\s*0(?:\.0+)?%?\s*\)$/.test(value))
    return false;
  if (/\/\s*0(?:\.0+)?%?\s*\)$/.test(value)) return false;
  if (/^#(?:[0-9a-f]{3}0|[0-9a-f]{6}00)$/.test(value)) return false;
  return true;
}

const isFocusNode = (n: SceneNode) => /focus/.test(n.part);
const isContentNode = (n: SceneNode) =>
  n.kind === "text" || n.kind === "icon" || n.kind === "component";
const isPaintedShape = (n: SceneNode) =>
  !isFocusNode(n) &&
  !isContentNode(n) &&
  (hasVisiblePaint(n.fill) || hasVisiblePaint(n.stroke));
// Normalizes indexed slot/item segments so peer items (buttons-1/buttons-2, options-1.box/options-2.box) share weight.
const partTemplate = (part: string) => part.replace(/-\d+(?=\.|$)/g, "-*");

function primaryPartTemplate(nodes: SceneNode[]): string | undefined {
  if (nodes.length === 0) return undefined;
  if (isPaintedShape(nodes[0])) return partTemplate(nodes[0].part);
  const painted = nodes.filter(isPaintedShape);
  // Deeply nested composites (e.g. recursive tree rows) have no single primary silhouette;
  // keep all their painted parts at uniform detail weight.
  const primaryCandidate = painted.find((n) => Math.min(n.w, n.h) > 2);
  if (!primaryCandidate || primaryCandidate.part.split(".").length > 2)
    return undefined;
  return partTemplate(primaryCandidate.part);
}

function outlineRole(
  n: SceneNode,
  primaryTemplate: string | undefined,
): OutlineRole {
  if (isFocusNode(n)) return "focus";
  if (isContentNode(n)) return "content";
  if (!hasVisiblePaint(n.fill) && !hasVisiblePaint(n.stroke)) return "guide";
  if (primaryTemplate && partTemplate(n.part) === primaryTemplate)
    return "primary";
  return "detail";
}

function axisOf(m: SceneMeasurement): "h" | "v" {
  if (m.kind === "height") return "v";
  if (m.kind === "width") return "h";
  if (/block|top|bottom|vertical/i.test(m.prop)) return "v";
  if (/inline|left|right|start|end|horizontal/i.test(m.prop)) return "h";
  return m.w <= m.h ? "h" : "v";
}

// The token's value, marked min or max when the line spans the drawn size instead of the bound.
function labelOf(m: SceneMeasurement, span: number) {
  const bound = /^(min|max)/i.exec(m.prop)?.[1].toLowerCase();
  const px = toPx(m.token.value);
  if (px !== undefined)
    return bound && Math.abs(px - span) > 0.5 ? `${bound} ${fmt(px)}` : fmt(px);
  if (bound) return `${bound} ${m.token.value}×`;
  return fmt(span);
}

const overlaps = (a: [number, number], b: [number, number]) =>
  a[0] < b[1] && b[0] < a[1];

// Puts each interval in the first lane where it overlaps nothing. Shortest spans go nearest the part.
function allocate<T extends { interval: [number, number] }>(
  items: T[],
): (T & { lane: number })[] {
  const lanes: [number, number][][] = [];
  return [...items]
    .sort(
      (x, y) => x.interval[1] - x.interval[0] - (y.interval[1] - y.interval[0]),
    )
    .map((item) => {
      let lane = lanes.findIndex((used) =>
        used.every((iv) => !overlaps(iv, item.interval)),
      );
      if (lane < 0) lane = lanes.push([]) - 1;
      lanes[lane].push(item.interval);
      return { ...item, lane };
    });
}

function layout(scene: Scene, scale: number, o: Required<PlanOptions>) {
  const U = o.unit;
  const charW = o.fontSize * o.advance;
  const lineH = o.fontSize * 1.25;
  const minX = Math.min(...scene.nodes.map((n) => n.x));
  const minY = Math.min(...scene.nodes.map((n) => n.y));
  const maxX = Math.max(...scene.nodes.map((n) => n.x + n.w));
  const maxY = Math.max(...scene.nodes.map((n) => n.y + n.h));
  const compW = (maxX - minX) * scale;
  const compH = (maxY - minY) * scale;
  const X = (x: number) => (x - minX) * scale;
  const Y = (y: number) => (y - minY) * scale;

  // One mark per distinct span and value; symmetric paddings keep both sides.
  const seen = new Set<string>();
  const dims: {
    m: SceneMeasurement;
    axis: "h" | "v";
    side: Side;
    a: number;
    b: number;
    label: string;
    interval: [number, number];
  }[] = [];
  const leaders: SceneMeasurement[] = [];
  for (const m of scene.measurements ?? []) {
    if (m.kind === "radius" || m.kind === "border") {
      const key = `${m.kind}|${m.token.token}|${m.part}`;
      if (!seen.has(key)) {
        seen.add(key);
        leaders.push(m);
      }
      continue;
    }
    const axis = axisOf(m);
    const a = axis === "h" ? X(m.x) : Y(m.y);
    const span = axis === "h" ? m.w : m.h;
    if (span <= 0) continue;
    const b = a + span * scale;
    const label = labelOf(m, span);
    const key = `${axis}|${Math.round(a)}|${Math.round(b)}|${label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const side: Side =
      axis === "h"
        ? m.kind === "width"
          ? "bottom"
          : "top"
        : m.kind === "height"
          ? "right"
          : "left";
    const pad = U / 2;
    let interval: [number, number];
    if (axis === "h") {
      const c = (a + b) / 2;
      const lw = label.length * charW;
      interval = [Math.min(a, c - lw / 2) - pad, Math.max(b, c + lw / 2) + pad];
    } else {
      const c = (a + b) / 2;
      interval = [
        Math.min(a, c - lineH / 2) - pad,
        Math.max(b, c + lineH / 2) + pad,
      ];
    }
    dims.push({ m, axis, side, a, b, label, interval });
  }

  const bySide = (side: Side) => allocate(dims.filter((d) => d.side === side));
  const top = bySide("top");
  const bottom = bySide("bottom");
  const left = bySide("left");
  const right = bySide("right");
  const hPitch = U * 3;
  const gap = U * 2.5;
  // Vertical lanes are as wide as their longest label.
  const laneWidths = (items: typeof left) => {
    const widths: number[] = [];
    for (const item of items)
      widths[item.lane] = Math.max(
        widths[item.lane] ?? 0,
        item.label.length * charW + U * 2,
      );
    return widths;
  };
  const leftW = laneWidths(left);
  const rightW = laneWidths(right);
  const offset = (widths: number[], lane: number) =>
    widths.slice(0, lane).reduce((n, w) => n + w, 0);
  const topLanes = Math.max(0, ...top.map((d) => d.lane + 1));
  const bottomLanes = Math.max(0, ...bottom.map((d) => d.lane + 1));

  const marks: Mark[] = [];
  const labels: LabelBox[] = [];
  const context = (m: SceneMeasurement) => m.token.relationship?.context;
  for (const d of top) {
    const at = -gap - d.lane * hPitch;
    marks.push({
      kind: "dim",
      axis: "h",
      side: "top",
      lane: d.lane,
      a: d.a,
      b: d.b,
      at,
      from: 0,
      label: d.label,
      token: d.m.token.token,
      part: d.m.part,
      context: context(d.m),
    });
    labels.push({
      x: (d.a + d.b) / 2 - (d.label.length * charW) / 2,
      y: at - U / 2 - o.fontSize,
      w: d.label.length * charW,
      h: o.fontSize,
      text: d.label,
    });
  }
  for (const d of bottom) {
    const at = compH + gap + d.lane * hPitch + U;
    marks.push({
      kind: "dim",
      axis: "h",
      side: "bottom",
      lane: d.lane,
      a: d.a,
      b: d.b,
      at,
      from: compH,
      label: d.label,
      token: d.m.token.token,
      part: d.m.part,
      context: context(d.m),
    });
    labels.push({
      x: (d.a + d.b) / 2 - (d.label.length * charW) / 2,
      y: at - U / 2 - o.fontSize,
      w: d.label.length * charW,
      h: o.fontSize,
      text: d.label,
    });
  }
  for (const d of right) {
    const at = compW + gap + offset(rightW, d.lane);
    marks.push({
      kind: "dim",
      axis: "v",
      side: "right",
      lane: d.lane,
      a: d.a,
      b: d.b,
      at,
      from: compW,
      label: d.label,
      token: d.m.token.token,
      part: d.m.part,
      context: context(d.m),
    });
    labels.push({
      x: at + U / 2,
      y: (d.a + d.b) / 2 - o.fontSize / 2,
      w: d.label.length * charW,
      h: o.fontSize,
      text: d.label,
    });
  }
  for (const d of left) {
    const at = -gap - offset(leftW, d.lane);
    marks.push({
      kind: "dim",
      axis: "v",
      side: "left",
      lane: d.lane,
      a: d.a,
      b: d.b,
      at,
      from: 0,
      label: d.label,
      token: d.m.token.token,
      part: d.m.part,
      context: context(d.m),
    });
    labels.push({
      x: at - U / 2 - d.label.length * charW,
      y: (d.a + d.b) / 2 - o.fontSize / 2,
      w: d.label.length * charW,
      h: o.fontSize,
      text: d.label,
    });
  }

  // Radius and border leaders rise from the part's top-right corner to their own rows above the
  // top dimensions, so they never cross the drawing sideways.
  const leaderTop = -gap - topLanes * hPitch - U;
  leaders.forEach((m, i) => {
    const node = scene.nodes.find((n) => n.part === m.part) ?? scene.nodes[0];
    const r = Math.min(node.radius, node.h / 2, node.w / 2) * scale;
    const corner: [number, number] = [
      X(node.x + node.w) - r * 0.3,
      Y(node.y) + r * 0.3,
    ];
    const y = leaderTop - i * U * 2.5;
    const value = toPx(m.token.value);
    const label =
      m.kind === "radius"
        ? `R ${value !== undefined ? fmt(value) : fmt(r / scale)}`
        : `${value !== undefined ? fmt(value) : m.token.value} border`;
    const x = corner[0] + U * 2;
    marks.push({
      kind: "leader",
      points: [corner, [corner[0], y], [x, y]],
      label,
      token: m.token.token,
      part: m.part,
      context: context(m),
    });
    labels.push({
      x: x + U / 2,
      y: y - o.fontSize / 2,
      w: label.length * charW,
      h: o.fontSize,
      text: label,
    });
  });

  // Balloons number the anatomy parts the drawing shows, below everything else.
  const balloonY = compH + gap + bottomLanes * hPitch + U * 3;
  let lastX = -Infinity;
  const shown = scene.nodes
    .map((n) => ({ n, index: o.anatomy.indexOf(n.part) }))
    .filter(
      ({ index }, i, all) =>
        index >= 0 && all.findIndex((x) => x.index === index) === i,
    )
    .sort((p, q) => p.n.x + p.n.w / 2 - (q.n.x + q.n.w / 2));
  for (const { n, index } of shown) {
    const cx = X(n.x + n.w / 2);
    const x = Math.max(cx, lastX + U * 3);
    lastX = x;
    marks.push({
      kind: "balloon",
      n: index + 1,
      part: n.part,
      x,
      y: balloonY,
      anchor: [cx, Y(n.y + n.h)],
    });
  }

  const primaryTemplate = primaryPartTemplate(scene.nodes);
  const outlines: Outline[] = scene.nodes
    .map((n) => {
      const outline: Outline = {
        part: n.part,
        kind: n.kind,
        x: X(n.x),
        y: Y(n.y),
        w: n.w * scale,
        h: n.h * scale,
        r: Math.min(n.radius * scale, (n.h * scale) / 2, (n.w * scale) / 2),
        role: outlineRole(n, primaryTemplate),
      };
      if (n.kind === "text" && n.text) {
        outline.text = {
          value: n.text,
          x: X(n.x),
          y: Y(n.y + n.h * 0.72),
          size: Math.max(1, n.font_size * scale),
          length: n.w * scale,
        };
      }
      const drawing = n.icon?.drawing;
      if (drawing) {
        const box = drawing.viewBox.split(/\s+/).map(Number) as [
          number,
          number,
          number,
          number,
        ];
        outline.icon = { viewBox: box, paths: drawing.paths.map((p) => p.d) };
      }
      return outline;
    })
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);

  // Bounds of everything, so the drawing can be shifted into positive space.
  const xs = [
    0,
    compW,
    ...labels.flatMap((l) => [l.x, l.x + l.w]),
    ...marks.flatMap((m) =>
      m.kind === "balloon"
        ? [m.x - U * 1.5, m.x + U * 1.5]
        : m.kind === "dim" && m.axis === "v"
          ? [m.at]
          : [],
    ),
  ];
  const ys = [
    0,
    compH,
    ...labels.flatMap((l) => [l.y, l.y + l.h]),
    ...marks.flatMap((m) =>
      m.kind === "balloon"
        ? [m.y + U * 1.5]
        : m.kind === "dim" && m.axis === "h"
          ? [m.at]
          : [],
    ),
  ];
  const minDX = Math.min(...xs) - U;
  const minDY = Math.min(...ys) - U;
  const width = Math.max(...xs) - minDX + U;
  const height = Math.max(...ys) - minDY + U;
  return {
    compW,
    topLanes,
    minDX,
    minDY,
    width,
    height,
    outlines,
    marks,
    labels,
  };
}

function shift(plan: ReturnType<typeof layout>, scale: number): Plan {
  const dx = -plan.minDX;
  const dy = -plan.minDY;
  const p = (pt: [number, number]): [number, number] => [
    pt[0] + dx,
    pt[1] + dy,
  ];
  return {
    width: Math.ceil(plan.width),
    height: Math.ceil(plan.height),
    scale,
    outlines: plan.outlines.map((o) => ({
      ...o,
      x: o.x + dx,
      y: o.y + dy,
      text: o.text
        ? { ...o.text, x: o.text.x + dx, y: o.text.y + dy }
        : undefined,
    })),
    marks: plan.marks.map((m) => {
      if (m.kind === "balloon")
        return { ...m, x: m.x + dx, y: m.y + dy, anchor: p(m.anchor) };
      if (m.kind === "leader") return { ...m, points: m.points.map(p) };
      return m.axis === "h"
        ? { ...m, a: m.a + dx, b: m.b + dx, at: m.at + dy, from: m.from + dy }
        : { ...m, a: m.a + dy, b: m.b + dy, at: m.at + dx, from: m.from + dx };
    }),
    labels: plan.labels.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy })),
  };
}

const SCALES = [8, 6, 5, 4, 3, 2, 1.5, 1, 0.75, 0.5];

// Picks the largest scale whose whole drawing, marks included, fits the frame and height budget.
export function sceneToPlan(scene: Scene, options: PlanOptions): Plan {
  if (scene.nodes.length === 0)
    return {
      width: 0,
      height: 0,
      scale: 1,
      outlines: [],
      marks: [],
      labels: [],
    };
  const o: Required<PlanOptions> = {
    advance: 0.6,
    maxScale: 4,
    maxWidth: 760,
    maxHeight: 460,
    ...options,
  };
  const maxW = Math.min(o.frameWidth, o.maxWidth);
  for (const scale of SCALES.filter((x) => x <= o.maxScale)) {
    const laid = layout(scene, scale, o);
    if (laid.width <= maxW && laid.height <= o.maxHeight)
      return shift(laid, scale);
  }
  const smallest = SCALES[SCALES.length - 1];
  return shift(layout(scene, smallest, o), smallest);
}

// Pairs of labels whose boxes intersect. A correct plan has none.
export function labelCollisions(plan: Plan): [LabelBox, LabelBox][] {
  const hits: [LabelBox, LabelBox][] = [];
  plan.labels.forEach((a, i) => {
    for (const b of plan.labels.slice(i + 1)) {
      if (
        a.x < b.x + b.w &&
        b.x < a.x + a.w &&
        a.y < b.y + b.h &&
        b.y < a.y + a.h
      )
        hits.push([a, b]);
    }
  });
  return hits;
}
