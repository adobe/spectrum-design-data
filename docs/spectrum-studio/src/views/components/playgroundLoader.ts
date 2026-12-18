// Copyright 2026 Adobe. All rights reserved.
// The playground loader: guide lines rule in along the edges of a sample
// layout, then its parts fill in. The layout follows the component's base-most
// structure (a list, or a single base element), which is known from saved
// editor data before the renderer has drawn anything.
import type {
  ComponentEditorData,
  ComponentLayer,
  StructureLayer,
} from "../../features/components/editorModel";
import type { Structure } from "../../features/structures/model";

export type LoaderKind = "base" | "list";

// Structure Registry terms (see features/taxonomy/orderedVocabulary.ts) whose
// components draw as lists.
const LIST_TERM_IDS = new Set([
  "8de84d9d-f5b9-41fb-a714-1a64e970aca1", // list
  "c0abaa73-3a65-4d2d-854e-410c098f86b0", // list-item
]);

/** The first structure layer: top-level layers in order, then inside layouts. */
function firstStructureLayer(
  layers: readonly ComponentLayer[],
): StructureLayer | undefined {
  const top = layers.find(
    (layer): layer is StructureLayer => layer.kind === "structureReference",
  );
  if (top) return top;
  for (const layer of layers) {
    if (layer.kind !== "layout") continue;
    const found = firstStructureLayer(layer.children);
    if (found) return found;
  }
  return undefined;
}

/** Which loader to show, from the root of the component's base-most structure. */
export function playgroundLoaderKind(
  editor: Pick<ComponentEditorData, "layers"> | undefined,
  structures: readonly Structure[],
): LoaderKind {
  const layer = editor && firstStructureLayer(editor.layers);
  if (!layer) return "base";
  const byId = new Map(structures.map((item) => [item.conceptId, item]));
  let structure = byId.get(layer.structureId);
  const seen = new Set<string>();
  while (structure?.parentStructureId && !seen.has(structure.conceptId)) {
    seen.add(structure.conceptId);
    const parent = byId.get(structure.parentStructureId);
    if (!parent) break;
    structure = parent;
  }
  return structure?.nameRef && LIST_TERM_IDS.has(structure.nameRef.termId)
    ? "list"
    : "base";
}

type PartKind =
  | "box"
  | "icon"
  | "text"
  | "handle"
  | "chevron"
  | "thumb"
  | "row";
type Edge = "top" | "bottom" | "left" | "right";

interface LoaderPart {
  id: string;
  kind: PartKind;
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  edges?: Edge[];
  /** Type guides for text, as offsets from the top of the line box. */
  guides?: { cap?: number; x?: number; base?: number };
}

interface LoaderSpec {
  width: number;
  height: number;
  /** Milliseconds between one line or part starting and the next. */
  step: number;
  parts: LoaderPart[];
}

// Sample layouts at actual size; the loader shows before any part box exists.
const BASE_SPEC: LoaderSpec = {
  width: 86,
  height: 32,
  step: 110,
  parts: [
    { id: "container", kind: "box", x: 0, y: 0, w: 86, h: 32, r: 8 },
    { id: "icon", kind: "icon", x: 12, y: 7, w: 18, h: 18 },
    {
      id: "label",
      kind: "text",
      x: 38,
      y: 7,
      w: 36,
      h: 18,
      guides: { cap: 4, x: 7, base: 14 },
    },
  ],
};

function listSpec(labelWidths: number[]): LoaderSpec {
  const rowHeight = 40;
  const pad = 4;
  const width = 248;
  const height = pad * 2 + rowHeight * labelWidths.length;
  const parts: LoaderPart[] = [
    { id: "container", kind: "box", x: 0, y: 0, w: width, h: height, r: 10 },
  ];
  labelWidths.forEach((labelWidth, row) => {
    const y = pad + row * rowHeight;
    parts.push(
      {
        id: `row-${row}`,
        kind: "row",
        x: pad,
        y,
        w: width - pad * 2,
        h: rowHeight,
        edges: ["top", "bottom"],
      },
      {
        id: `handle-${row}`,
        kind: "handle",
        x: 16,
        y: y + 14,
        w: 8,
        h: 12,
        edges: ["left", "right"],
      },
      {
        id: `chevron-${row}`,
        kind: "chevron",
        x: 32,
        y: y + 14,
        w: 8,
        h: 12,
        edges: ["left", "right"],
      },
      {
        id: `thumbnail-${row}`,
        kind: "thumb",
        x: 50,
        y: y + 8,
        w: 24,
        h: 24,
        r: 6,
        edges: ["left", "right"],
      },
      {
        id: `label-${row}`,
        kind: "text",
        x: 84,
        y: y + 11,
        w: labelWidth,
        h: 18,
        guides: { cap: 4, base: 14 },
        edges: ["left"],
      },
    );
  });
  return { width, height, parts, step: 70 };
}

const SPECS: Record<LoaderKind, LoaderSpec> = {
  base: BASE_SPEC,
  list: listSpec([64, 92, 48, 76]),
};

export interface LoaderLine {
  key: string;
  axis: "h" | "v";
  role: "edge" | "text";
  /** Position across the line's axis, from the layout's top-left corner. */
  pos: number;
  /** Where the line begins along its axis and how long it is. */
  from: number;
  length: number;
  /** The end the line grows from. */
  origin: "start" | "end";
  /** Milliseconds into the loop when it starts drawing. */
  start: number;
}

type ShapeGeometry = {
  /** Outlines draw along their path in the guide color; fills and strokes fade in. */
  look: "outline" | "fill" | "stroke";
} & (
  | {
      element: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      rx: number;
    }
  | { element: "circle"; cx: number; cy: number; r: number }
  | { element: "polyline"; points: string }
);

export type LoaderShape = ShapeGeometry & { key: string; start: number };

export interface LoaderLayout {
  kind: LoaderKind;
  width: number;
  height: number;
  /** How far edge lines run past the layout, fading over `fade`. */
  overshoot: number;
  fade: number;
  lines: LoaderLine[];
  shapes: LoaderShape[];
  /** Loop timing in milliseconds: each item draws over `draw`, then all fade together. */
  draw: number;
  fadeStart: number;
  fadeEnd: number;
  total: number;
}

const OVERSHOOT = 24;
const DRAW = 650;
const HOLD = 1400;
const FADE = 400;
const REST = 500;
const ALL_EDGES: Edge[] = ["top", "bottom", "left", "right"];

interface RawLine {
  axis: "h" | "v";
  role: "edge" | "text";
  pos: number;
  part: LoaderPart;
}

/** Edge and type lines, one per role, axis and position. */
function collectLines(spec: LoaderSpec): RawLine[] {
  const lines: RawLine[] = [];
  const seen = new Set<string>();
  const add = (line: RawLine) => {
    const key = `${line.role}:${line.axis}:${Math.round(line.pos)}`;
    if (seen.has(key)) return;
    seen.add(key);
    lines.push(line);
  };
  for (const part of spec.parts) {
    const at: Record<Edge, number> = {
      top: part.y,
      bottom: part.y + part.h - 1,
      left: part.x,
      right: part.x + part.w - 1,
    };
    for (const edge of part.edges ?? ALL_EDGES) {
      const axis = edge === "top" || edge === "bottom" ? "h" : "v";
      add({ axis, role: "edge", pos: at[edge], part });
    }
    if (part.kind === "text") {
      for (const offset of Object.values(part.guides ?? {})) {
        add({ axis: "h", role: "text", pos: part.y + offset, part });
      }
    }
  }
  return lines;
}

function partShapes(part: LoaderPart): ShapeGeometry[] {
  const { x, y, w, h } = part;
  const outline = (rx: number): ShapeGeometry => ({
    look: "outline",
    element: "rect",
    x: x + 0.5,
    y: y + 0.5,
    width: w - 1,
    height: h - 1,
    rx,
  });
  switch (part.kind) {
    case "box":
      return [outline(part.r ?? 0)];
    case "icon":
      return [
        outline(0),
        {
          look: "outline",
          element: "circle",
          cx: x + w / 2,
          cy: y + h / 2,
          r: w / 2 - 1.5,
        },
        {
          look: "fill",
          element: "rect",
          x: x + 2,
          y: y + 2,
          width: w - 4,
          height: h - 4,
          rx: 3,
        },
      ];
    case "thumb":
      return [
        outline(part.r ?? 0),
        {
          look: "fill",
          element: "rect",
          x,
          y,
          width: w,
          height: h,
          rx: part.r ?? 0,
        },
      ];
    case "text": {
      const guides = part.guides ?? {};
      const top = y + (guides.cap ?? guides.x ?? 0);
      const bottom = y + (guides.base ?? h);
      return [
        {
          look: "fill",
          element: "rect",
          x,
          y: top,
          width: w,
          height: bottom - top,
          rx: 2,
        },
      ];
    }
    case "handle":
      return [0, 1, 2].flatMap((row) =>
        [0, 1].map(
          (col): ShapeGeometry => ({
            look: "fill",
            element: "circle",
            cx: x + 1.5 + col * (w - 3),
            cy: y + 1.5 + row * ((h - 3) / 2),
            r: 1.5,
          }),
        ),
      );
    case "chevron":
      return [
        {
          look: "stroke",
          element: "polyline",
          points: `${x + w * 0.35},${y + 1} ${x + w * 0.7},${y + h / 2} ${x + w * 0.35},${y + h - 1}`,
        },
      ];
    default:
      return [];
  }
}

/**
 * The sweep: horizontal edges top to bottom, then vertical edges left to
 * right, a short pause, the type guides, then each part fills in.
 */
export function loaderLayout(kind: LoaderKind): LoaderLayout {
  const spec = SPECS[kind];
  const raw = collectLines(spec);
  const byPos = (a: RawLine, b: RawLine) => a.pos - b.pos;
  const edges = [
    ...raw
      .filter((line) => line.role === "edge" && line.axis === "h")
      .sort(byPos),
    ...raw
      .filter((line) => line.role === "edge" && line.axis === "v")
      .sort(byPos),
  ];
  const text = raw.filter((line) => line.role === "text");
  let tick = 0;
  const lines: LoaderLine[] = [];
  const place = (line: RawLine, origin: "start" | "end") => {
    const span =
      line.role === "text"
        ? { from: line.part.x - 4, length: line.part.w + 8 }
        : {
            from: -OVERSHOOT,
            length:
              (line.axis === "h" ? spec.width : spec.height) + OVERSHOOT * 2,
          };
    lines.push({
      key: `${line.role}-${line.axis}-${line.pos}`,
      axis: line.axis,
      role: line.role,
      pos: line.pos,
      ...span,
      origin,
      start: tick++ * spec.step,
    });
  };
  // Edges alternate the end they grow from, like a layout being ruled in.
  edges.forEach((line, index) =>
    place(line, index % 2 === 0 ? "start" : "end"),
  );
  tick += 1;
  for (const line of text) place(line, "start");
  const shapes: LoaderShape[] = [];
  for (const part of spec.parts) {
    const start = tick++ * spec.step;
    partShapes(part).forEach((shape, index) =>
      shapes.push({ ...shape, key: `${part.id}-${index}`, start }),
    );
  }
  const endDraw = tick * spec.step + DRAW;
  const fadeStart = endDraw + HOLD;
  const fadeEnd = fadeStart + FADE;
  return {
    kind,
    width: spec.width,
    height: spec.height,
    overshoot: OVERSHOOT,
    fade: Math.round(OVERSHOOT * 0.75),
    lines,
    shapes,
    draw: DRAW,
    fadeStart,
    fadeEnd,
    total: fadeEnd + REST,
  };
}
