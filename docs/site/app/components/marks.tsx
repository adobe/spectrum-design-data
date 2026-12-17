// Copyright 2026 Adobe. All rights reserved.
// Drawing marks shared by every sheet. Geometry is in CSS pixels; strokes, fills, and type come
// from --swc-* tokens in site.module.css, so the marks follow the theme. The drawing module is
// spacing-100 from the pinned token source.
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { stats } from "../data";
import s from "../site.module.css";

export const U = stats.drawingUnit;
const HALF = U / 2;

export function Tick({ x, y }: { x: number; y: number }) {
  return (
    <path
      className={s.mark}
      d={`M${x - HALF / 1.4} ${y + HALF / 1.4}L${x + HALF / 1.4} ${y - HALF / 1.4}`}
    />
  );
}

interface DimProps {
  // Feature edges being measured.
  a: number;
  b: number;
  // Where the dimension line sits, and where the measured feature edge is (for witness lines).
  at: number;
  from: number;
  label: string;
  emphasis?: boolean;
  hot?: boolean;
  // Names the token the value comes from, on hover and in the accessibility tree.
  title?: string;
  ariaLabel?: string;
  onPick?: (anchor: { getBoundingClientRect: () => DOMRect }) => void;
  children?: ReactNode;
}

const dimGroupClass = (emphasis?: boolean, hot?: boolean) =>
  [s.dimGroup, emphasis ? s.dimEmphasis : "", hot ? s.dimHot : ""]
    .filter(Boolean)
    .join(" ");

function triggerProps(onPick?: DimProps["onPick"], ariaLabel?: string) {
  if (!onPick) return {};
  const fire = (el: SVGGElement) =>
    onPick({
      getBoundingClientRect: () =>
        el.querySelector("[data-site-label]")?.getBoundingClientRect() ??
        el.getBoundingClientRect(),
    });
  return {
    role: "button" as const,
    tabIndex: 0,
    "aria-label": ariaLabel,
    onClick: (event: MouseEvent<SVGGElement>) => fire(event.currentTarget),
    onKeyDown: (event: KeyboardEvent<SVGGElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        fire(event.currentTarget);
      }
    },
  };
}

export function DimH({
  a,
  b,
  at,
  from,
  label,
  emphasis,
  hot,
  title,
  ariaLabel,
  onPick,
}: DimProps) {
  const dir = at < from ? -1 : 1;
  const line = `M${Math.min(a, b) - HALF} ${at}H${Math.max(a, b) + HALF}`;
  return (
    <g className={dimGroupClass(emphasis, hot)}>
      <path
        className={s.witness}
        d={`M${a} ${from + dir * HALF}V${at + dir * HALF}M${b} ${from + dir * HALF}V${at + dir * HALF}`}
      />
      <g
        className={onPick ? s.dimTrigger : undefined}
        data-site-mark="dim"
        {...triggerProps(onPick, ariaLabel ?? title ?? label)}
      >
        {title ? <title>{title}</title> : null}
        <path className={s.mark} d={line} />
        {onPick ? <path className={s.dimHit} d={line} /> : null}
        <Tick x={a} y={at} />
        <Tick x={b} y={at} />
        <text
          className={s.dimText}
          x={(a + b) / 2}
          y={at - HALF}
          textAnchor="middle"
          data-site-label=""
        >
          {label}
        </text>
      </g>
    </g>
  );
}

export function DimV({
  a,
  b,
  at,
  from,
  label,
  emphasis,
  hot,
  title,
  ariaLabel,
  onPick,
}: DimProps) {
  const dir = at < from ? -1 : 1;
  const line = `M${at} ${Math.min(a, b) - HALF}V${Math.max(a, b) + HALF}`;
  return (
    <g className={dimGroupClass(emphasis, hot)}>
      <path
        className={s.witness}
        d={`M${from + dir * HALF} ${a}H${at + dir * HALF}M${from + dir * HALF} ${b}H${at + dir * HALF}`}
      />
      <g
        className={onPick ? s.dimTrigger : undefined}
        data-site-mark="dim"
        {...triggerProps(onPick, ariaLabel ?? title ?? label)}
      >
        {title ? <title>{title}</title> : null}
        <path className={s.mark} d={line} />
        {onPick ? <path className={s.dimHit} d={line} /> : null}
        <Tick x={at} y={a} />
        <Tick x={at} y={b} />
        <text
          className={s.dimText}
          x={at + dir * HALF}
          y={(a + b) / 2 + HALF / 1.4}
          textAnchor={dir > 0 ? "start" : "end"}
          data-site-label=""
        >
          {label}
        </text>
      </g>
    </g>
  );
}

export function Balloon({
  x,
  y,
  n,
  active,
}: {
  x: number;
  y: number;
  n: number;
  active?: boolean;
}) {
  return (
    <g className={active ? `${s.balloon} ${s.balloonActive}` : s.balloon}>
      <circle cx={x} cy={y} r={U * 1.25} />
      <text x={x} y={y + HALF / 1.4} textAnchor="middle">
        {n}
      </text>
    </g>
  );
}

// Hatching singles out one selected region; an open arrowhead marks movement or transfer.
export function Defs({ id }: { id: string }) {
  return (
    <defs>
      <pattern
        id={`${id}-hatch`}
        width={U * 0.75}
        height={U * 0.75}
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <line className={s.hatchLine} x1="0" y1="0" x2="0" y2={U * 0.75} />
      </pattern>
      <marker
        id={`${id}-arrow`}
        viewBox="0 0 8 8"
        refX="7"
        refY="4"
        markerWidth={U}
        markerHeight={U}
        orient="auto-start-reverse"
      >
        <path className={s.arrowhead} d="M1 1L7 4L1 7" />
      </marker>
    </defs>
  );
}

export const hatch = (id: string) => `url(#${id}-hatch)`;
export const arrow = (id: string) => `url(#${id}-arrow)`;
