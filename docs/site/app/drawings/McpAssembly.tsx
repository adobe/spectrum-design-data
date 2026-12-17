// Copyright 2026 Adobe. All rights reserved.
import { useId } from "react";
import { Balloon, Defs, U, arrow, hatch } from "../components/marks";
import { useTextWidth } from "../components/useWidth";
import s from "../site.module.css";

export interface AssemblyPart {
  title: string;
  sub: string;
  // Package names, commands, and paths set in code type; product names don't.
  code?: boolean;
}

// Breaks a long title after a space or slash so it fits the box, measured in characters.
function wrap(title: string, maxChars: number): string[] {
  const lines: string[] = [];
  let rest = title;
  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars + 1);
    const breaks = [
      window.lastIndexOf(" "),
      window.lastIndexOf("/") + 1,
    ].filter((index) => index > 0);
    const at = breaks.length > 0 ? Math.max(...breaks) : maxChars;
    lines.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  lines.push(rest);
  return lines;
}

// Setup drawn as an assembly: each part a body, transfer arrows between them, and numbered
// balloons that match the steps beside the drawing. The part you act on is hatched.
export function McpAssembly({
  parts,
  active,
  width,
}: {
  parts: AssemblyPart[];
  active: number;
  width: number;
}) {
  const id = useId().replace(/:/g, "");
  const [tenChars, probe] = useTextWidth("0000000000", s.stationName);
  const charWidth = tenChars > 0 ? tenChars / 10 : U;
  const boxW = Math.min(width - U * 7, U * 44);
  const offsetX = Math.max(0, (width - (U * 7 + boxW)) / 2);
  const x0 = offsetX + U * 6;
  const balloonX = offsetX + U * 2.25;
  const leaderEndX = offsetX + U * 3.5;
  const maxChars = Math.max(8, Math.floor((boxW - U * 3) / charWidth));
  const lineH = U * 2;
  const gapY = U * 5;

  let y = U * 2;
  const laid = parts.map((part) => {
    const lines = wrap(part.title, maxChars);
    const boxH = U * 4.5 + lines.length * lineH;
    const top = y;
    y += boxH + gapY;
    return { part, lines, top, boxH };
  });
  const height = y - gapY + U * 2;

  return (
    <>
      {probe}
      <svg
        className={s.drawing}
        width={width}
        height={height}
        role="img"
        aria-label={parts
          .map((p, i) => `${i + 1}. ${p.title}, ${p.sub}`)
          .join("; ")}
      >
        <Defs id={id} />
        {laid.map(({ part, lines, top, boxH }, i) => {
          const isActive = i === active;
          const next = laid[i + 1];
          return (
            <g key={i}>
              <rect
                className={`${isActive ? s.part : i === parts.length - 1 ? s.hiddenLine : s.partDetail} ${s.diagramBox}`}
                x={x0}
                y={top}
                width={boxW}
                height={boxH}
              />
              {isActive ? (
                <rect
                  className={`${s.hatch} ${s.diagramBox}`}
                  x={x0}
                  y={top}
                  width={boxW}
                  height={boxH}
                  fill={hatch(id)}
                  opacity={0.22}
                />
              ) : null}
              {lines.map((line, n) => (
                <text
                  key={n}
                  className={`${part.code ? s.stationName : s.bodyTitle}${isActive ? ` ${s.hatchLabel} ${s.hatchTitle}` : ""}`}
                  x={x0 + U * 1.5}
                  y={top + U * 2.75 + n * lineH}
                >
                  {line}
                </text>
              ))}
              <text
                className={`${part.code ? s.stationFile : s.bodySub}${isActive ? ` ${s.hatchLabel} ${s.hatchSub}` : ""}`}
                x={x0 + U * 1.5}
                y={top + U * 2.75 + lines.length * lineH + U * 0.25}
              >
                {part.sub}
              </text>
              <path
                className={s.mark}
                d={`M${x0} ${top + boxH / 2}H${leaderEndX}`}
              />
              <Balloon
                x={balloonX}
                y={top + boxH / 2}
                n={i + 1}
                active={isActive}
              />
              {next ? (
                <path
                  className={s.flow}
                  d={`M${x0 + boxW / 2} ${top + boxH}V${next.top - U * 0.5}`}
                  markerEnd={arrow(id)}
                />
              ) : null}
            </g>
          );
        })}
      </svg>
    </>
  );
}
