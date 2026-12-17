// Copyright 2026 Adobe. All rights reserved.
import { useId } from "react";
import { Balloon, Defs, DimH, DimV, U, hatch } from "../components/marks";
import type { OverlayAnchor } from "../overlays/types";
import s from "../site.module.css";
import type { OutlineRole, Plan } from "../utils/plan";

const OUTLINE_CLASS: Record<OutlineRole, string> = {
  primary: s.part,
  detail: s.partDetail,
  content: s.dashedPart,
  guide: s.layoutGuide,
  focus: s.focusRing,
};

interface ComponentPlanProps {
  plan: Plan;
  label: string;
  // The part to hatch, from the parts list or a balloon.
  selectedPart?: string;
  // The token(s) a spec row or preview points at; matching marks turn accent.
  hotToken?: string | ReadonlySet<string>;
  onHoverPart?: (part: string | undefined) => void;
  onPickPart?: (part: string | undefined) => void;
  onPickToken?: (token: string, anchor: OverlayAnchor) => void;
}

// One component drawn in plan: outlines from the engine's part boxes, dimensions and leaders from
// its token-bound measurements, and balloons that match the parts list.
export function ComponentPlan({
  plan,
  label,
  selectedPart,
  hotToken,
  onHoverPart,
  onPickPart,
  onPickToken,
}: ComponentPlanProps) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      className={s.drawing}
      width={plan.width}
      height={plan.height}
      role="img"
      aria-label={label}
      data-site-plan=""
    >
      <Defs id={id} />
      {plan.outlines.map((o, i) => {
        const className = OUTLINE_CLASS[o.role];
        return (
          <g key={i} data-part={o.part} data-outline-role={o.role}>
            <rect
              className={className}
              x={o.x}
              y={o.y}
              width={o.w}
              height={o.h}
              rx={o.r}
            />
            {o.part === selectedPart ? (
              <rect
                className={s.hatch}
                x={o.x}
                y={o.y}
                width={o.w}
                height={o.h}
                rx={o.r}
                fill={hatch(id)}
                data-site-hatched=""
              />
            ) : null}
            {o.icon ? (
              <g
                transform={`translate(${o.x + (o.w - Math.min(o.w, o.h)) / 2} ${o.y + (o.h - Math.min(o.w, o.h)) / 2}) scale(${Math.min(o.w, o.h) / o.icon.viewBox[2]})`}
              >
                {o.icon.paths.map((d, n) => (
                  <path key={n} className={s.iconPath} d={d} />
                ))}
              </g>
            ) : null}
            {o.text ? (
              <text
                className={s.planText}
                x={o.text.x}
                y={o.text.y}
                style={{ fontSize: o.text.size }}
                textLength={o.text.length}
                lengthAdjust="spacingAndGlyphs"
              >
                {o.text.value}
              </text>
            ) : null}
          </g>
        );
      })}
      {/* Balloons go first, so dimension labels' halos sit over their leaders. */}
      {plan.marks.map((m, i) => {
        if (m.kind !== "balloon") return null;
        const active = m.part === selectedPart;
        const toggle = () => onPickPart?.(active ? undefined : m.part);
        return (
          <g
            key={i}
            className={onPickPart ? s.balloonTrigger : undefined}
            role={onPickPart ? "button" : undefined}
            tabIndex={onPickPart ? 0 : undefined}
            aria-label={onPickPart ? `Part ${m.n}: ${m.part}` : undefined}
            aria-pressed={onPickPart ? active : undefined}
            onPointerEnter={onHoverPart ? () => onHoverPart(m.part) : undefined}
            onPointerLeave={
              onHoverPart ? () => onHoverPart(undefined) : undefined
            }
            onFocus={onHoverPart ? () => onHoverPart(m.part) : undefined}
            onBlur={onHoverPart ? () => onHoverPart(undefined) : undefined}
            onClick={onPickPart ? toggle : undefined}
            onKeyDown={
              onPickPart
                ? (event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      toggle();
                    }
                  }
                : undefined
            }
          >
            <polyline
              className={s.mark}
              points={`${m.anchor[0]},${m.anchor[1]} ${m.anchor[0]},${m.y - U * 3} ${m.x},${m.y - U * 1.25}`}
            />
            <circle
              className={s.leaderDot}
              cx={m.anchor[0]}
              cy={m.anchor[1]}
              r={U / 4}
            />
            <Balloon x={m.x} y={m.y} n={m.n} active={active} />
          </g>
        );
      })}
      {/* Paint leaders and outer dimension lanes first so nested inner lanes sit cleanly on top. */}
      {[...plan.marks]
        .filter((m) => m.kind !== "balloon")
        .sort((a, b) => {
          const rank = (mark: typeof a) =>
            mark.kind === "leader" ? 100 : mark.lane;
          return rank(b) - rank(a);
        })
        .map((m, i) => {
          const title = `${m.context ? `${m.context}: ` : ""}${m.token} = ${m.label}`;
          const ariaLabel = `Inspect token ${m.token} (${m.label})`;
          const hot =
            typeof hotToken === "string"
              ? m.token === hotToken
              : Boolean(hotToken?.has(m.token));
          if (m.kind === "leader") {
            const end = m.points[m.points.length - 1];
            const stem = m.points.slice(0, -1);
            const shelf = m.points.slice(-2);
            const stemPts = stem.map((p) => p.join(",")).join(" ");
            const shelfPts = shelf.map((p) => p.join(",")).join(" ");
            const groupClass = [s.dimGroup, hot ? s.dimHot : ""]
              .filter(Boolean)
              .join(" ");
            const pick = (el: SVGGElement) =>
              onPickToken?.(m.token, {
                getBoundingClientRect: () =>
                  el
                    .querySelector("[data-site-label]")
                    ?.getBoundingClientRect() ?? el.getBoundingClientRect(),
              });
            return (
              <g key={i} className={groupClass}>
                <circle
                  className={s.leaderDot}
                  cx={m.points[0][0]}
                  cy={m.points[0][1]}
                  r={U / 4}
                />
                {stem.length >= 2 ? (
                  <polyline className={s.witness} points={stemPts} />
                ) : null}
                <g
                  className={onPickToken ? s.dimTrigger : undefined}
                  data-site-mark="leader"
                  role={onPickToken ? "button" : undefined}
                  tabIndex={onPickToken ? 0 : undefined}
                  aria-label={onPickToken ? ariaLabel : undefined}
                  onClick={
                    onPickToken
                      ? (event) => pick(event.currentTarget)
                      : undefined
                  }
                  onKeyDown={
                    onPickToken
                      ? (event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            pick(event.currentTarget);
                          }
                        }
                      : undefined
                  }
                >
                  <title>{title}</title>
                  <polyline className={s.mark} points={shelfPts} />
                  {onPickToken ? (
                    <polyline className={s.dimHit} points={shelfPts} />
                  ) : null}
                  <text
                    className={s.dimText}
                    x={end[0] + U / 2}
                    y={end[1] + U / 2.8}
                    data-site-label=""
                  >
                    {m.label}
                  </text>
                </g>
              </g>
            );
          }
          const Dim = m.axis === "h" ? DimH : DimV;
          return (
            <Dim
              key={i}
              a={m.a}
              b={m.b}
              at={m.at}
              from={m.from}
              label={m.label}
              title={title}
              ariaLabel={ariaLabel}
              hot={hot}
              onPick={
                onPickToken
                  ? (anchor) => onPickToken(m.token, anchor)
                  : undefined
              }
            />
          );
        })}
    </svg>
  );
}
