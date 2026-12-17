// Copyright 2026 Adobe. All rights reserved.
import { useId, type KeyboardEvent } from "react";
import { Defs, U, arrow, hatch } from "../components/marks";
import s from "../site.module.css";

export interface Body {
  id: string;
  title: string | readonly string[];
  sub: string;
  here?: boolean;
}

const titleLines = (title: Body["title"]) =>
  Array.isArray(title) ? title : [title];

let measureCtx: CanvasRenderingContext2D | null | undefined;

function textWidthPx(text: string, font: string, fallbackCharPx: number) {
  if (typeof document !== "undefined") {
    if (measureCtx === undefined) {
      measureCtx = document.createElement("canvas").getContext("2d");
    }
    if (measureCtx) {
      measureCtx.font = font;
      return measureCtx.measureText(text).width;
    }
  }
  return text.length * fallbackCharPx;
}

function wrapLine(
  text: string,
  maxWidth: number,
  font: string,
  fallbackCharPx: number,
): string[] {
  if (maxWidth <= 0 || textWidthPx(text, font, fallbackCharPx) <= maxWidth)
    return [text];
  // Split at spaces first; if any single word (like a domain name) is still too wide, break at hyphens or dots.
  const tokens = text.split(/(\s+)/).flatMap((part) => {
    if (!part) return [];
    if (/^\s+$/.test(part)) return [part];
    if (textWidthPx(part, font, fallbackCharPx) <= maxWidth) return [part];
    return part.match(/[^.-]+[.-]?|[.-]/g) ?? [part];
  });
  const lines: string[] = [];
  let current = "";
  for (const token of tokens) {
    if (!current && /^\s+$/.test(token)) continue;
    const candidate = current ? current + token : token;
    if (
      current &&
      textWidthPx(candidate.trimEnd(), font, fallbackCharPx) > maxWidth
    ) {
      lines.push(current.trimEnd());
      current = /^\s+$/.test(token) ? "" : token;
    } else {
      current = candidate;
    }
  }
  if (current.trim()) lines.push(current.trimEnd());
  return lines.length ? lines : [text];
}

// Three bodies in elevation, joined by transfer arrows. Stacks vertically when narrow.
export function EcosystemElevation({
  bodies,
  flows,
  width,
  selected,
  onSelect,
}: {
  bodies: Body[];
  flows: string[];
  width: number;
  selected?: string;
  onSelect?: (
    id: string,
    anchor: { getBoundingClientRect: () => DOMRect },
    triggerEl: SVGGElement,
  ) => void;
}) {
  const id = useId().replace(/:/g, "");
  const vertical = width < U * 100;
  const boxW = vertical
    ? Math.min(width - U * 4, U * 40)
    : (width - U * 4 - U * 14 * (bodies.length - 1)) / bodies.length;
  const maxTextW = Math.max(U * 12, boxW - U * 4);
  const titleFont = '700 14px "Adobe Clean Spectrum VF", system-ui, sans-serif';
  const subFont = '400 12px "Adobe Clean Spectrum VF", system-ui, sans-serif';
  const lineStep = U * 2.2;
  const subStep = U * 1.9;
  const subGap = U * 0.5;

  const laidOut = bodies.map((body) => {
    const lines = titleLines(body.title).flatMap((line) =>
      wrapLine(line, maxTextW, titleFont, 8.2),
    );
    const subLines = wrapLine(body.sub, maxTextW, subFont, 6.8);
    const stackH = lines.length * lineStep + subGap + subLines.length * subStep;
    return { body, lines, subLines, stackH };
  });

  const maxStackH = Math.max(...laidOut.map((item) => item.stackH));
  const boxH = Math.max(U * 10, Math.ceil(maxStackH + U * 4));
  const step = vertical ? boxH + U * 8 : boxW + U * 14;
  const height = vertical
    ? U * 4 + bodies.length * boxH + (bodies.length - 1) * U * 8
    : boxH + U * 12;
  const x0 = vertical ? (width - boxW) / 2 : U * 2;
  const y0 = vertical ? U * 2 : U * 4;

  const interactive = Boolean(onSelect);
  const triggerSelect = (bodyId: string, el: SVGGElement) => {
    onSelect?.(
      bodyId,
      { getBoundingClientRect: () => el.getBoundingClientRect() },
      el,
    );
  };

  return (
    <svg
      className={s.drawing}
      width={width}
      height={height}
      role={interactive ? undefined : "img"}
      aria-label={
        interactive
          ? "Where Spectrum Design Data sits in the Spectrum ecosystem"
          : bodies
              .map((b) => `${titleLines(b.title).join(" and ")}: ${b.sub}`)
              .join("; ")
      }
    >
      <Defs id={id} />
      {laidOut.map(({ body, lines, subLines, stackH }, i) => {
        const x = vertical ? x0 : x0 + i * step;
        const y = vertical ? y0 + i * step : y0;
        const firstY = y + (boxH - stackH) / 2 + U * 1.4;
        const subStartY = firstY + lines.length * lineStep + subGap;
        const active = body.id === selected;
        const label = `${titleLines(body.title).join(" and ")}: ${body.sub}`;
        const content = (
          <>
            <rect
              className={`${body.here || active ? s.part : s.partDetail} ${s.diagramBox}`}
              x={x}
              y={y}
              width={boxW}
              height={boxH}
            />
            {body.here ? (
              <rect
                className={`${s.hatch} ${s.diagramBox}`}
                x={x}
                y={y}
                width={boxW}
                height={boxH}
                fill={hatch(id)}
                opacity={0.5}
              />
            ) : null}
            {lines.map((line, index) => (
              <text
                key={`${index}-${line}`}
                className={s.bodyTitle}
                x={x + boxW / 2}
                y={firstY + index * lineStep}
                textAnchor="middle"
              >
                {line}
              </text>
            ))}
            {subLines.map((line, index) => (
              <text
                key={`sub-${index}-${line}`}
                className={s.bodySub}
                x={x + boxW / 2}
                y={subStartY + index * subStep}
                textAnchor="middle"
              >
                {line}
              </text>
            ))}
          </>
        );
        if (!interactive) {
          return <g key={body.id}>{content}</g>;
        }
        return (
          <g
            key={body.id}
            className={s.slabLink}
            role="button"
            tabIndex={0}
            aria-expanded={active}
            aria-label={label}
            data-site-eco-node={body.id}
            onClick={(event) => triggerSelect(body.id, event.currentTarget)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                triggerSelect(body.id, event.currentTarget);
              }
            }}
          >
            {content}
          </g>
        );
      })}
      {flows.map((flow, i) => {
        if (vertical) {
          const x = width / 2;
          const ya = y0 + i * step + boxH + U;
          const yb = y0 + (i + 1) * step - U;
          return (
            <g key={flow}>
              <path
                className={s.flow}
                d={`M${x} ${ya}V${yb}`}
                markerEnd={arrow(id)}
              />
              <text className={s.flowText} x={x + U} y={(ya + yb) / 2 + U / 2}>
                {flow}
              </text>
            </g>
          );
        }
        const xa = x0 + i * step + boxW + U;
        const xb = x0 + (i + 1) * step - U;
        const y = y0 + boxH / 2;
        return (
          <g key={flow}>
            <path
              className={s.flow}
              d={`M${xa} ${y}H${xb}`}
              markerEnd={arrow(id)}
            />
            <text
              className={s.flowText}
              x={(xa + xb) / 2}
              y={y - U}
              textAnchor="middle"
            >
              {flow}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export interface Slab {
  id: string;
  title: string;
  note: string;
}

// The five layers as a section: one slab each, constraint flowing down. Selecting a slab hatches it
// and shows its plain-language explanation beside the drawing.
export function LayerSection({
  slabs,
  selected,
  onSelect,
  width,
}: {
  slabs: Slab[];
  selected: string;
  onSelect: (id: string) => void;
  width: number;
}) {
  const id = useId().replace(/:/g, "");
  const slabH = U * 6;
  const gap = U * 2;
  const left = U * 6;
  const slabW = Math.max(U * 20, width - left - U * 2);
  const height = U * 4 + slabs.length * slabH + (slabs.length - 1) * gap;
  const y0 = U * 2;
  const activate = (slab: Slab) => (event: KeyboardEvent<SVGGElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(slab.id);
    }
  };
  return (
    <svg
      className={s.drawing}
      width={width}
      height={height}
      aria-label="Five layers, top to bottom"
    >
      <Defs id={id} />
      <path
        className={s.flow}
        d={`M${U * 2.5} ${y0 + slabH / 2}V${y0 + height - U * 4 - slabH / 2}`}
        markerEnd={arrow(id)}
      />
      <text
        className={s.flowText}
        x={U * 1.5}
        y={y0 + (height - U * 4) / 2}
        transform={`rotate(-90 ${U * 1.5} ${y0 + (height - U * 4) / 2})`}
        textAnchor="middle"
      >
        constrains
      </text>
      {slabs.map((slab, i) => {
        const y = y0 + i * (slabH + gap);
        const active = slab.id === selected;
        return (
          <g
            key={slab.id}
            className={s.slabLink}
            role="button"
            tabIndex={0}
            aria-pressed={active}
            aria-label={`${slab.title}: ${slab.note}`}
            onClick={() => onSelect(slab.id)}
            onKeyDown={activate(slab)}
          >
            <rect
              className={`${active ? s.part : s.partDetail} ${s.diagramBox}`}
              x={left}
              y={y}
              width={slabW}
              height={slabH}
            />
            {active ? (
              <rect
                className={`${s.hatch} ${s.diagramBox}`}
                x={left}
                y={y}
                width={slabW}
                height={slabH}
                fill={hatch(id)}
                opacity={0.5}
              />
            ) : null}
            <text
              className={s.slabTitle}
              x={left + U * 2}
              y={y + slabH / 2 + U / 2}
            >
              {slab.title}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
