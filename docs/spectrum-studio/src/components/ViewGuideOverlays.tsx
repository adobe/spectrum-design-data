// Copyright 2026 Adobe. All rights reserved.
import {
  createElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  iconKeylines,
  textGuideSpan,
  typeGuideLines,
  type FontMetrics,
  type IconKeylineId,
  type TypeGuideId,
} from "./viewGuides";
import "./ViewGuides.css";

/**
 * View mode guides: decorative lines over a preview that show the structure
 * underneath it. A scope decides when guides show (`faint`: always, stronger on
 * hover; `hover`: only while hovered) and moves a soft spotlight with the
 * pointer. Geometry lives in `viewGuides.ts`. See the `view-mode-guides` skill
 * before adding guides elsewhere.
 */
export type GuideVisibility = "faint" | "hover";

type GuideTag = "div" | "span";
type ScopeProps = HTMLAttributes<HTMLElement> & {
  as?: GuideTag;
  /** Makes this element a guide scope. Omit inside an existing scope. */
  visibility?: GuideVisibility;
  children?: ReactNode;
};

const GUIDE_SELECTOR = "[data-view-guides]";

function useSpotlight() {
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return useCallback((event: PointerEvent<HTMLElement>) => {
    const scope = event.currentTarget;
    const { clientX, clientY } = event;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      // Each overlay masks in its own coordinates.
      for (const overlay of scope.querySelectorAll<SVGElement>(
        GUIDE_SELECTOR,
      )) {
        const box = overlay.getBoundingClientRect();
        overlay.style.setProperty("--guide-x", `${clientX - box.left}px`);
        overlay.style.setProperty("--guide-y", `${clientY - box.top}px`);
      }
    });
  }, []);
}

function scopeAttributes(
  visibility: GuideVisibility | undefined,
  className: string | undefined,
  extra: string,
  onPointerMove: (event: PointerEvent<HTMLElement>) => void,
) {
  const classes = [className, extra, visibility && "viewGuideScope"]
    .filter(Boolean)
    .join(" ");
  return visibility
    ? {
        className: classes,
        "data-guide-visibility": visibility,
        onPointerMove,
      }
    : { className: classes || undefined };
}

/** An element whose hover reveals the guides inside it. */
export function GuideScope({
  as = "div",
  visibility,
  className,
  children,
  ...rest
}: ScopeProps) {
  const spotlight = useSpotlight();
  return createElement(
    as,
    { ...rest, ...scopeAttributes(visibility, className, "", spotlight) },
    children,
  );
}

// Fonts load after first paint, so measurements refresh when they do.
let fontsVersion = 0;
const metricsCache = new Map<string, FontMetrics>();
let context: CanvasRenderingContext2D | null | undefined;
const REFERENCE_SIZE = 100;

function subscribeFonts(onChange: () => void) {
  if (typeof document === "undefined" || !document.fonts) return () => {};
  const bump = () => {
    fontsVersion += 1;
    metricsCache.clear();
    onChange();
  };
  document.fonts.addEventListener("loadingdone", bump);
  return () => document.fonts.removeEventListener("loadingdone", bump);
}
const useFontsVersion = () =>
  useSyncExternalStore(
    subscribeFonts,
    () => fontsVersion,
    () => 0,
  );

function getContext() {
  context ??=
    typeof document === "undefined"
      ? null
      : document.createElement("canvas").getContext("2d");
  return context;
}

/** Cap height, x-height, ascent and descent of a font, measured in the browser. */
function measureFontMetrics(
  family: string,
  weight = "400",
  fontStyle = "normal",
): FontMetrics | undefined {
  const key = `${fontStyle}|${weight}|${family}`;
  const cached = metricsCache.get(key);
  if (cached) return cached;
  const canvas = getContext();
  if (!canvas) return undefined;
  canvas.font = `${fontStyle} ${weight} ${REFERENCE_SIZE}px ${family}`;
  const cap = canvas.measureText("H");
  const x = canvas.measureText("x");
  const metrics: FontMetrics = {
    capHeight: cap.actualBoundingBoxAscent / REFERENCE_SIZE,
    xHeight: x.actualBoundingBoxAscent / REFERENCE_SIZE,
    ascent:
      (cap.fontBoundingBoxAscent ?? cap.actualBoundingBoxAscent) /
      REFERENCE_SIZE,
    descent: (cap.fontBoundingBoxDescent ?? 0) / REFERENCE_SIZE,
  };
  metricsCache.set(key, metrics);
  return metrics;
}

/** Width of `text` as a fraction of the font size. */
function measureTextWidth(text: string, family: string) {
  const canvas = getContext();
  if (!canvas) return 0;
  canvas.font = `normal 400 ${REFERENCE_SIZE}px ${family}`;
  return canvas.measureText(text).width / REFERENCE_SIZE;
}

interface TextBox {
  family: string;
  weight: string;
  fontStyle: string;
  fontSize: number;
  lineHeight: number;
  /** Top of the text's line box within the host. */
  top: number;
  hostHeight: number;
  x1: number;
  x2: number;
}

const sameBox = (a: TextBox | undefined, b: TextBox) =>
  !!a &&
  a.x1 === b.x1 &&
  a.x2 === b.x2 &&
  a.top === b.top &&
  a.hostHeight === b.hostHeight &&
  a.family === b.family &&
  a.weight === b.weight &&
  a.fontStyle === b.fontStyle &&
  a.fontSize === b.fontSize &&
  a.lineHeight === b.lineHeight;

// Keeps 1px strokes on the outer edges inside the overlay.
const edge = (value: number, extent: number) =>
  Math.min(Math.max(value, 0.5), extent - 0.5);

/**
 * Text with baseline, x-height, cap-height and line-box guides. The element
 * holds one line of text; its own font and height define the lines. To run
 * the lines across a composition, such as an icon beside a label, mark the
 * label with `data-guide-line`: its font and line box define the lines, which
 * span every child.
 */
export function TypeGuides({
  as = "div",
  visibility,
  className,
  children,
  guides,
  ...rest
}: ScopeProps & {
  /** Lines to draw; all five when omitted. */
  guides?: readonly TypeGuideId[];
}) {
  const host = useRef<HTMLElement>(null);
  const [box, setBox] = useState<TextBox>();
  const version = useFontsVersion();
  const spotlight = useSpotlight();

  const read = useCallback(() => {
    const element = host.current;
    if (!element) return;
    const text =
      element.querySelector<HTMLElement>("[data-guide-line]") ?? element;
    const computed = getComputedStyle(text);
    // The guides span every child except the overlay, which is last.
    const range = document.createRange();
    range.setStart(element, 0);
    range.setEnd(element, Math.max(0, element.childNodes.length - 1));
    const hostRect = element.getBoundingClientRect();
    const textRect = range.getBoundingClientRect();
    const span = textGuideSpan(
      textRect.left - hostRect.left,
      textRect.right - hostRect.left,
      element.clientWidth,
    );
    const lineRect = text.getBoundingClientRect();
    const next: TextBox = {
      family: computed.fontFamily,
      weight: computed.fontWeight,
      fontStyle: computed.fontStyle,
      fontSize: parseFloat(computed.fontSize),
      lineHeight: text === element ? element.clientHeight : lineRect.height,
      top:
        text === element ? 0 : lineRect.top - hostRect.top - element.clientTop,
      hostHeight: element.clientHeight,
      ...span,
    };
    setBox((current) => (sameBox(current, next) ? current : next));
  }, []);

  useLayoutEffect(read);
  useEffect(() => {
    const element = host.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [read]);

  const lines = useMemo(() => {
    if (!box) return [];
    const metrics = measureFontMetrics(box.family, box.weight, box.fontStyle);
    const all = metrics
      ? typeGuideLines({
          metrics,
          fontSize: box.fontSize,
          lineHeight: box.lineHeight,
        })
      : [];
    return guides ? all.filter((line) => guides.includes(line.id)) : all;
    // `version` refreshes measurements after web fonts load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box, version, guides]);

  return createElement(
    as,
    {
      ...rest,
      ref: host,
      ...scopeAttributes(visibility, className, "viewGuideAnchor", spotlight),
    },
    children,
    <svg
      className="viewGuides"
      data-view-guides=""
      aria-hidden="true"
      focusable="false"
    >
      {lines.map((line) => {
        const y = edge(line.y + (box?.top ?? 0), box?.hostHeight ?? 0);
        return (
          <line
            key={line.id}
            data-guide={line.id}
            x1={box?.x1 ?? 0}
            x2={box?.x2 ?? 0}
            y1={y}
            y2={y}
          />
        );
      })}
    </svg>,
  );
}

/** An icon with keylines drawn over its viewBox. */
export function IconKeylines({
  size,
  visibility,
  className,
  children,
  keylines,
  ...rest
}: Omit<ScopeProps, "as"> & {
  size: number;
  /** Keylines to draw; all when omitted. */
  keylines?: readonly IconKeylineId[];
}) {
  const spotlight = useSpotlight();
  return createElement(
    "span",
    {
      ...rest,
      style: { ...rest.style, width: size, height: size },
      ...scopeAttributes(
        visibility,
        className,
        "viewGuideAnchor viewGuideIcon",
        spotlight,
      ),
    },
    children,
    <svg
      className="viewGuides"
      data-view-guides=""
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      focusable="false"
    >
      {keylineShapes(size, keylines, (value) => edge(value, size))}
    </svg>,
  );
}

function keylineShapes(
  size: number,
  keylines: readonly IconKeylineId[] | undefined,
  inset: (value: number) => number = (value) => value,
) {
  return iconKeylines(size)
    .filter((shape) => !keylines || keylines.includes(shape.id))
    .map((shape) => {
      if (shape.kind === "circle")
        return (
          <circle
            key={shape.id}
            data-guide={shape.id}
            cx={shape.cx}
            cy={shape.cy}
            r={shape.r}
          />
        );
      if (shape.kind === "line")
        return (
          <line
            key={shape.id}
            data-guide={shape.id}
            x1={shape.x1}
            y1={shape.y1}
            x2={shape.x2}
            y2={shape.y2}
          />
        );
      const x = inset(shape.x);
      const y = inset(shape.y);
      return (
        <rect
          key={shape.id}
          data-guide={shape.id}
          x={x}
          y={y}
          width={inset(shape.x + shape.size) - x}
          height={inset(shape.y + shape.size) - y}
        />
      );
    });
}

/** A square in chart units that one glyph fills. */
export interface GlyphBox {
  x: number;
  y: number;
  size: number;
}

/**
 * Guides over a chart of glyphs drawn inside one scaled SVG, such as the
 * "How it works" growth chart. Pass the chart's own `viewBox` and
 * `preserveAspectRatio` so the overlay lines up; place it in the same
 * `viewGuideAnchor` as the chart. Text glyphs get type guides, sized as a
 * line of text whose font size and line height equal the box; icon glyphs get
 * keylines.
 */
export function GlyphGuides({
  viewBox,
  preserveAspectRatio,
  boxes,
  glyph,
}: {
  viewBox: string;
  preserveAspectRatio?: string;
  boxes: readonly GlyphBox[];
  glyph: { kind: "text"; text: string; fontFamily: string } | { kind: "icon" };
}) {
  const version = useFontsVersion();
  const text = useMemo(() => {
    if (glyph.kind !== "text") return undefined;
    const metrics = measureFontMetrics(glyph.fontFamily);
    return metrics
      ? { metrics, width: measureTextWidth(glyph.text, glyph.fontFamily) }
      : undefined;
    // `version` refreshes measurements after web fonts load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glyph, version]);

  return (
    <svg
      className="viewGuides"
      data-view-guides=""
      viewBox={viewBox}
      preserveAspectRatio={preserveAspectRatio}
      aria-hidden="true"
      focusable="false"
    >
      {boxes.map((box, position) => (
        <g
          key={position}
          data-guide-glyph=""
          transform={`translate(${box.x} ${box.y})`}
        >
          {glyph.kind === "icon"
            ? keylineShapes(box.size, undefined)
            : text &&
              typeGuideLines({
                metrics: text.metrics,
                fontSize: box.size,
                lineHeight: box.size,
              }).map((line) => (
                <line
                  key={line.id}
                  data-guide={line.id}
                  x1={0}
                  x2={text.width * box.size}
                  y1={line.y}
                  y2={line.y}
                />
              ))}
        </g>
      ))}
    </svg>
  );
}
