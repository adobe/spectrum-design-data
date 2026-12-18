// Copyright 2026 Adobe. All rights reserved.
import { useAtomValue } from "jotai";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useLayoutEffect, useMemo, useRef } from "react";
import type { ComponentEditorData } from "../../features/components/editorModel";
import { structuresDocumentAtom } from "../../features/structures/documentState";
import {
  loaderLayout,
  playgroundLoaderKind,
  type LoaderKind,
  type LoaderLayout,
} from "./playgroundLoader";
import "./StructureLoader.css";

const colors = style({ color: "neutral-subdued" });
const EASING = "cubic-bezier(0.3, 0, 0.2, 1)";

type Frame = Record<string, string | number>;

/** One shared loop: draw in order, hold, fade out together, then rest blank. */
function animateAll(root: HTMLElement, layout: LoaderLayout): Animation[] {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return [];
  const t = (ms: number) => ms / layout.total;
  const run = (node: Element, from: Frame, to: Frame, at: number) =>
    node.animate(
      [
        { offset: 0, ...from },
        { offset: t(at), ...from, easing: EASING },
        { offset: t(at + layout.draw), ...to },
        { offset: t(layout.fadeStart), ...to },
        { offset: t(layout.fadeEnd), ...to, opacity: 0 },
        { offset: 1, ...to, opacity: 0 },
      ],
      { duration: layout.total, iterations: Infinity },
    );
  const animations: Animation[] = [];
  root.querySelectorAll<HTMLElement>("[data-start]").forEach((node) => {
    const at = Number(node.dataset.start);
    if (node.dataset.axis) {
      const scale = node.dataset.axis === "h" ? "scaleX" : "scaleY";
      animations.push(
        run(
          node,
          { transform: `${scale}(0)`, opacity: 0.75 },
          { transform: `${scale}(1)`, opacity: 0.5 },
          at,
        ),
      );
    } else if (node.dataset.look === "outline") {
      animations.push(
        run(
          node,
          { strokeDashoffset: 1, opacity: 1 },
          { strokeDashoffset: 0, opacity: 1 },
          at,
        ),
      );
    } else {
      animations.push(run(node, { opacity: 0 }, { opacity: 1 }, at));
    }
  });
  return animations;
}

/**
 * The playground's loading state: guide lines rule in a sample layout for the
 * component's base-most structure, then the parts fill in. Hidden for 500 ms
 * so quick loads show nothing.
 */
export function StructureLoader({
  kind,
  label,
}: {
  kind: LoaderKind;
  label: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const layout = useMemo(() => loaderLayout(kind), [kind]);
  // Hand the animations to the browser before the first paint.
  useLayoutEffect(() => {
    if (!root.current) return;
    const animations = animateAll(root.current, layout);
    return () => animations.forEach((animation) => animation.cancel());
  }, [layout]);
  const { width, height } = layout;
  return (
    <div
      ref={root}
      className={`structureLoader ${colors}`}
      data-component="StructureLoader"
      data-kind={kind}
      role="status"
      aria-label={label}
    >
      <div className="structureLoaderDots" />
      <div
        className="structureLoaderLayout"
        aria-hidden="true"
        style={{
          width,
          height,
          left: `calc(50% - ${Math.round(width / 2)}px)`,
          top: `calc(50% - ${Math.round(height / 2)}px)`,
          ["--structure-loader-fade" as string]: `${layout.fade}px`,
        }}
      >
        {layout.lines.map((line) => (
          <div
            key={line.key}
            className="structureLoaderLine"
            data-axis={line.axis}
            data-role={line.role}
            data-start={line.start}
            style={
              line.axis === "h"
                ? {
                    top: line.pos,
                    left: line.from,
                    width: line.length,
                    transformOrigin: line.origin === "start" ? "left" : "right",
                  }
                : {
                    left: line.pos,
                    top: line.from,
                    height: line.length,
                    transformOrigin: line.origin === "start" ? "top" : "bottom",
                  }
            }
          />
        ))}
        <svg
          className="structureLoaderShapes"
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
        >
          {layout.shapes.map((shape) => {
            const common = {
              className: `structureLoader-${shape.look}`,
              "data-look": shape.look,
              "data-start": shape.start,
              pathLength: shape.look === "outline" ? 1 : undefined,
            };
            if (shape.element === "rect")
              return (
                <rect
                  key={shape.key}
                  {...common}
                  x={shape.x}
                  y={shape.y}
                  width={shape.width}
                  height={shape.height}
                  rx={shape.rx}
                />
              );
            if (shape.element === "circle")
              return (
                <circle
                  key={shape.key}
                  {...common}
                  cx={shape.cx}
                  cy={shape.cy}
                  r={shape.r}
                />
              );
            return (
              <polyline key={shape.key} {...common} points={shape.points} />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/** The loader for a component, chosen from its saved structure link. */
export function ComponentStructureLoader({
  editor,
  label,
}: {
  editor: Pick<ComponentEditorData, "layers"> | undefined;
  label: string;
}) {
  const structures = useAtomValue(structuresDocumentAtom).structures;
  const kind = useMemo(
    () => playgroundLoaderKind(editor, structures),
    [editor, structures],
  );
  return <StructureLoader kind={kind} label={label} />;
}
