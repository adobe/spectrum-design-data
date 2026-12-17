// Copyright 2026 Adobe. All rights reserved.
import { useId } from "react";
import { Defs, U, hatch } from "../../components/marks";
import { Caption, Cell } from "../../components/Sheet";
import { useWidth } from "../../components/useWidth";
import s from "../../site.module.css";
import type { VocabularyTerm } from "../../types";
import v from "../VocabularyScene.module.css";

export function VocabularyDrawing({
  file,
  values,
  selectedTerm,
  onSelectTerm,
}: {
  file: "sizes" | "scale-values" | "states";
  values: VocabularyTerm[];
  selectedTerm?: string;
  onSelectTerm: (id: string) => void;
}) {
  const [frameRef, frameWidth] = useWidth<HTMLDivElement>();
  const drawingId = useId().replace(/:/g, "");

  if (file === "sizes") {
    const count = values.length;
    const minWidth = Math.max(560, count * 56);
    const width = Math.max(minWidth, frameWidth);
    const padX = U * 1.25;
    const baselineY = U * 14;
    const labelY = baselineY + U * 2.5;
    const height = labelY + U * 2;
    const gap = U * 1.25;
    const usableW = width - padX * 2 - gap * Math.max(0, count - 1);
    const weights = values.map(
      (_, i) => 0.65 + (i / Math.max(1, count - 1)) * 0.7,
    );
    const weightSum = weights.reduce((a, b) => a + b, 0);
    const minH = U * 2;
    const maxH = U * 10.5;

    let cursorX = padX;
    const boxes = values.map((term, i) => {
      const boxW = (usableW * weights[i]) / weightSum;
      const boxH = minH + ((maxH - minH) * i) / Math.max(1, count - 1);
      const x = cursorX;
      const y = baselineY - boxH;
      cursorX += boxW + gap;
      return { term, x, y, w: boxW, h: boxH };
    });

    const first = boxes[0];
    const last = boxes[boxes.length - 1];
    const captionMeta =
      values.length > 0
        ? `${values.length} steps from ${values[0].id} to ${values[values.length - 1].id}`
        : "0 steps";

    return (
      <Cell as="figure" className={`${s.figure} ${v.drawingCell}`} order={3}>
        <div ref={frameRef} className={v.drawingWrap} data-scroll-fade="x">
          <svg
            className={v.svg}
            width={width}
            height={height}
            role="img"
            aria-label={`Size ladder showing ${captionMeta}`}
          >
            <Defs id={drawingId} />
            <line
              className={v.axisLine}
              x1={padX - U}
              y1={baselineY}
              x2={width - padX + U}
              y2={baselineY}
            />
            {first && last ? (
              <line
                className={v.guideLine}
                x1={first.x + first.w / 2}
                y1={first.y}
                x2={last.x + last.w / 2}
                y2={last.y}
              />
            ) : null}
            {boxes.map(({ term, x, y, w, h }) => {
              const selected = term.id === selectedTerm;
              return (
                <g
                  key={term.id}
                  className={v.svgTrigger}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected}
                  aria-label={`${term.label ?? term.id} (${term.id})`}
                  onClick={() => onSelectTerm(term.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelectTerm(term.id);
                    }
                  }}
                >
                  <rect
                    className={`${v.box} ${selected ? v.boxSelected : ""}`}
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    rx={2}
                  />
                  {selected ? (
                    <rect
                      className={s.hatch}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={2}
                      fill={hatch(drawingId)}
                      opacity={0.7}
                    />
                  ) : null}
                  <text
                    className={`${v.svgMono} ${selected ? v.svgMonoSelected : ""}`}
                    x={x + w / 2}
                    y={labelY}
                    textAnchor="middle"
                  >
                    {term.id}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <Caption title="Size ladder" meta={captionMeta} />
      </Cell>
    );
  }

  if (file === "scale-values") {
    const stops = values
      .map((term) => ({ term, num: Number(term.id) }))
      .filter((entry) => Number.isFinite(entry.num));
    const maxNum = stops.length
      ? Math.max(...stops.map((entry) => entry.num))
      : 1;
    const minNum = stops.length
      ? Math.min(...stops.map((entry) => entry.num))
      : 0;
    const width = Math.max(880, frameWidth);
    const padX = U * 3.5;
    const trackW = width - padX * 2;
    const axisY = U * 7.5;
    const height = U * 13.5;

    const xFor = (num: number) => padX + (num / maxNum) * trackW;
    const captionMeta =
      stops.length > 0
        ? `${stops.length} stops from ${minNum} to ${maxNum}`
        : "0 stops";

    return (
      <Cell as="figure" className={`${s.figure} ${v.drawingCell}`} order={3}>
        <div ref={frameRef} className={v.drawingWrap} data-scroll-fade="x">
          <svg
            className={v.svg}
            width={width}
            height={height}
            role="img"
            aria-label={`Numeric scale ruler with ${captionMeta}`}
          >
            <Defs id={drawingId} />
            <line
              className={v.axisLine}
              x1={padX}
              y1={axisY}
              x2={width - padX}
              y2={axisY}
            />
            {stops.map(({ term, num }) => {
              const x = xFor(num);
              const selected = term.id === selectedTerm;
              const isFineOdd = num < 100 && num % 50 !== 0;
              const isMajor = num % 100 === 0;
              const tickTop = isFineOdd
                ? axisY - U * 2.5
                : isMajor
                  ? axisY - U * 2
                  : axisY - U * 1.25;
              const tickBottom = isFineOdd
                ? axisY + U * 1
                : isMajor
                  ? axisY + U * 2
                  : axisY + U * 1.75;
              const labelY = isFineOdd ? axisY - U * 3.5 : axisY + U * 4.25;
              return (
                <g
                  key={term.id}
                  className={v.svgTrigger}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected}
                  aria-label={`${term.label ?? term.id} (${term.id})`}
                  onClick={() => onSelectTerm(term.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelectTerm(term.id);
                    }
                  }}
                >
                  <rect
                    x={x - U}
                    y={axisY - U * 4}
                    width={U * 2}
                    height={U * 8}
                    fill="transparent"
                  />
                  {selected ? (
                    <rect
                      className={s.hatch}
                      x={x - U}
                      y={tickTop}
                      width={U * 2}
                      height={tickBottom - tickTop}
                      fill={hatch(drawingId)}
                      opacity={0.7}
                    />
                  ) : null}
                  <line
                    className={`${v.tickLine} ${selected ? v.tickSelected : ""}`}
                    x1={x}
                    y1={tickTop}
                    x2={x}
                    y2={tickBottom}
                  />
                  <text
                    className={`${v.svgMono} ${selected ? v.svgMonoSelected : ""}`}
                    x={x}
                    y={labelY}
                    textAnchor="middle"
                  >
                    {term.id}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <Caption title="Scale ruler" meta={captionMeta} />
      </Cell>
    );
  }

  // States: a horizontal strip of labeled boxes in registry file order.
  const padX = U * 2;
  const gap = U;
  const boxH = U * 5;
  const boxY = U * 2;
  const idLabelY = boxY + boxH + U * 2.25;
  const height = idLabelY + U * 1.5;
  const baseWidths = values.map((term) =>
    Math.max(
      66,
      Math.max((term.label ?? term.id).length, term.id.length) * 7.2 + 20,
    ),
  );
  const intrinsicWidth =
    padX * 2 +
    baseWidths.reduce((a, b) => a + b, 0) +
    gap * Math.max(0, values.length - 1);
  const width = Math.max(intrinsicWidth, frameWidth);
  const extraPerBox =
    values.length > 0 && width > intrinsicWidth
      ? (width - intrinsicWidth) / values.length
      : 0;

  let xCursor = padX;
  const items = values.map((term, i) => {
    const w = baseWidths[i] + extraPerBox;
    const x = xCursor;
    xCursor += w + gap;
    return { term, x, w };
  });
  const captionMeta = `${values.length} states in file order`;

  return (
    <Cell as="figure" className={`${s.figure} ${v.drawingCell}`} order={3}>
      <div ref={frameRef} className={v.drawingWrap} data-scroll-fade="x">
        <svg
          className={v.svg}
          width={width}
          height={height}
          role="img"
          aria-label={`Interaction states strip showing ${captionMeta}`}
        >
          <Defs id={drawingId} />
          <line
            className={v.axisLine}
            x1={padX}
            y1={boxY + boxH / 2}
            x2={width - padX}
            y2={boxY + boxH / 2}
          />
          {items.map(({ term, x, w }) => {
            const selected = term.id === selectedTerm;
            const isDisabled = term.id === "disabled";
            return (
              <g
                key={term.id}
                className={v.svgTrigger}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`${term.label ?? term.id} (${term.id})`}
                onClick={() => onSelectTerm(term.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectTerm(term.id);
                  }
                }}
              >
                <rect
                  className={`${v.box} ${isDisabled ? v.boxDashed : ""} ${selected ? v.boxSelected : ""}`}
                  x={x}
                  y={boxY}
                  width={w}
                  height={boxH}
                  rx={4}
                />
                {selected ? (
                  <rect
                    className={s.hatch}
                    x={x}
                    y={boxY}
                    width={w}
                    height={boxH}
                    rx={4}
                    fill={hatch(drawingId)}
                    opacity={0.7}
                  />
                ) : null}
                <text
                  className={v.svgLabel}
                  x={x + w / 2}
                  y={boxY + boxH / 2 + 4}
                  textAnchor="middle"
                >
                  {term.label ?? term.id}
                </text>
                <text
                  className={`${v.svgMono} ${selected ? v.svgMonoSelected : ""}`}
                  x={x + w / 2}
                  y={idLabelY}
                  textAnchor="middle"
                >
                  {term.id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <Caption title="Interaction states" meta={captionMeta} />
    </Cell>
  );
}
