// Copyright 2026 Adobe. All rights reserved.
import { useId, type KeyboardEvent, type MouseEvent } from "react";
import { DimH, Defs, U, arrow } from "../components/marks";
import { useTextWidth } from "../components/useWidth";
import type { OverlayAnchor } from "../overlays/types";
import s from "../site.module.css";
import type { TokenEntry, TokenMode } from "../types";
import { MODE_LABEL, TIER_LABEL, modesOf, pxOf } from "../utils/tokens";

export type ColorFormat = "hex" | "rgb";

interface CascadeProps {
  token: TokenEntry;
  width: number;
  current: TokenMode;
  // Tier of any token in a chain, for the line under each station.
  tierOf: (name: string) => string | undefined;
  format: ColorFormat;
  onSelect?: (name: string, anchor: OverlayAnchor) => void;
}

export const valueText = (
  value: { value: string; hex?: string },
  format: ColorFormat,
) => (format === "hex" && value.hex ? value.hex : value.value);

function compactTerminalText(
  token: TokenEntry,
  value: {
    value: string;
    hex?: string;
    shadow?: unknown[];
    typeStyle?: {
      fontSize: { value: string };
      lineHeight: { value: string };
      fontWeight: { value: string };
    };
  },
  format: ColorFormat,
) {
  if (token.kind === "shadow" && value.shadow)
    return `${value.shadow.length}-layer shadow`;
  if (value.typeStyle)
    return `${value.typeStyle.fontSize.value}, ${value.typeStyle.fontWeight.value}`;
  const text = valueText(value, format);
  return text.length > 26 ? `${text.slice(0, 25)}…` : text;
}

// One token's alias chain drawn left to right per mode: dashed lines between references, a solid
// line into the resolved value, and projection guides where both modes pass through the same token.
// Alias stations are keyboard-focusable buttons that jump to the referenced token.
export function CascadeElevation({
  token,
  width,
  current,
  tierOf,
  format,
  onSelect,
}: CascadeProps) {
  const id = useId().replace(/:/g, "");
  const modes = modesOf(token);
  const chains = modes.map((mode) => [token.name, ...token.modes[mode]!.chain]);
  const longest = chains
    .flat()
    .reduce((a, b) => (b.length > a.length ? b : a), "");
  const [nameWidth, probe] = useTextWidth(longest, s.stationName);

  const depth = Math.max(...chains.map((c) => c.length));
  const labelW = U * 9;
  const terminalW = token.kind === "color" ? U * 22 : U * 26;
  const boxW = Math.max(nameWidth + U * 3, U * 14);
  const pitch = boxW + U * 5;
  const boxH = U * 6;
  const horizontal = labelW + depth * pitch + terminalW <= width;
  const label = `${token.name}. ${modes.map((m, i) => `${MODE_LABEL[m]}: ${chains[i].join(" to ")}, ${valueText(token.modes[m]!, format)}`).join(". ")}`;

  const stationHandlers = (name: string, index: number) =>
    index > 0 && onSelect
      ? {
          className: s.slabLink,
          role: "button" as const,
          tabIndex: 0,
          "aria-label": `Inspect ${name}`,
          "data-site-cascade-node": name,
          onClick: (e: MouseEvent<SVGGElement>) => {
            const el = e.currentTarget;
            onSelect(name, {
              getBoundingClientRect: () => el.getBoundingClientRect(),
            });
          },
          onKeyDown: (e: KeyboardEvent<SVGGElement>) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              const el = e.currentTarget;
              onSelect(name, {
                getBoundingClientRect: () => el.getBoundingClientRect(),
              });
            }
          },
        }
      : { "data-site-cascade-node": name };

  if (!horizontal) {
    const pitchY = boxH + U * 3;
    // Modes sit side by side when both columns fit, and one under the other when they don't.
    const colW = Math.min(boxW + U * 4, width);
    const columns =
      modes.length > 1 &&
      modes.length * colW + (modes.length - 1) * U * 4 <= width;
    let y = U;
    const blocks = modes.map((mode, i) => {
      const top = columns ? U : y;
      if (!columns) y += U * 3 + chains[i].length * pitchY + U * 6;
      return {
        mode,
        chain: chains[i],
        top,
        left: columns ? i * (colW + U * 4) : 0,
      };
    });
    if (columns) y = U * 4 + depth * pitchY + U * 6;
    return (
      <>
        {probe}
        <svg
          className={s.drawing}
          width={width}
          height={y}
          role="img"
          aria-label={label}
        >
          <Defs id={id} />
          {blocks.map(({ mode, chain, top, left }) => (
            <g key={mode} transform={`translate(${left} 0)`}>
              <text className={s.modeLabel} x={U} y={top + U * 1.5}>
                {MODE_LABEL[mode]}
                {mode === current ? " · on screen" : ""}
              </text>
              {chain.map((name, i) => {
                const by = top + U * 3 + i * pitchY;
                return (
                  <g key={i} {...stationHandlers(name, i)}>
                    <rect
                      className={`${i === 0 ? s.part : s.partDetail} ${s.diagramBox}`}
                      x={U}
                      y={by}
                      width={Math.min(boxW, width - U * 2)}
                      height={boxH}
                    />
                    <text
                      className={s.stationName}
                      x={U * 2.5}
                      y={by + U * 2.6}
                    >
                      {name}
                    </text>
                    <text
                      className={s.stationFile}
                      x={U * 2.5}
                      y={by + U * 4.6}
                    >
                      {TIER_LABEL[tierOf(name) as keyof typeof TIER_LABEL] ??
                        ""}
                      {i > 0 && onSelect ? " · click to inspect" : ""}
                    </text>
                    <path
                      className={i < chain.length - 1 ? s.flow : s.mark}
                      d={`M${U * 4} ${by + boxH}V${by + pitchY - U * 0.5}`}
                      markerEnd={arrow(id)}
                    />
                  </g>
                );
              })}
              <Terminal
                token={token}
                mode={mode}
                x={U * 2}
                cy={top + U * 3 + chain.length * pitchY + U * 2}
                id={id}
                format={format}
                stacked
              />
            </g>
          ))}
        </svg>
      </>
    );
  }

  const rowH = U * 13;
  const y0 = U * 3;
  const height = y0 + modes.length * rowH;
  // Steps both modes pass through at the same depth get a projection line between the rows.
  const shared =
    chains.length === 2
      ? chains[0].flatMap((name, i) =>
          i > 0 && chains[1][i] === name ? [i] : [],
        )
      : [];

  return (
    <>
      {probe}
      <svg
        className={s.drawing}
        width={width}
        height={height}
        role="img"
        aria-label={label}
      >
        <Defs id={id} />
        {shared.map((index) => {
          const x = labelW + index * pitch + boxW / 2;
          return (
            <path
              key={index}
              className={s.projection}
              d={`M${x} ${y0 + boxH}V${y0 + rowH}`}
            />
          );
        })}
        {modes.map((mode, row) => {
          const chain = chains[row];
          const y = y0 + row * rowH;
          const cy = y + boxH / 2;
          const lastX = labelW + (chain.length - 1) * pitch + boxW;
          return (
            <g key={mode}>
              <text className={s.modeLabel} x={0} y={cy + U / 2}>
                {MODE_LABEL[mode]}
              </text>
              {mode === current ? (
                <text className={s.modeSub} x={0} y={cy + U * 2.5}>
                  on screen
                </text>
              ) : null}
              {chain.map((name, i) => {
                const x = labelW + i * pitch;
                return (
                  <g key={i} {...stationHandlers(name, i)}>
                    <rect
                      className={`${i === 0 ? s.part : s.partDetail} ${s.diagramBox}`}
                      x={x}
                      y={y}
                      width={boxW}
                      height={boxH}
                    />
                    <text
                      className={s.stationName}
                      x={x + U * 1.5}
                      y={y + U * 2.6}
                    >
                      {name}
                    </text>
                    <text
                      className={s.stationFile}
                      x={x + U * 1.5}
                      y={y + U * 4.6}
                    >
                      {TIER_LABEL[tierOf(name) as keyof typeof TIER_LABEL] ??
                        ""}
                      {i > 0 && onSelect ? " · inspect" : ""}
                    </text>
                    {i < chain.length - 1 ? (
                      <path
                        className={s.flow}
                        d={`M${x + boxW} ${cy}H${x + pitch - U * 0.5}`}
                        markerEnd={arrow(id)}
                      />
                    ) : null}
                  </g>
                );
              })}
              <Terminal
                token={token}
                mode={mode}
                x={lastX}
                cy={cy}
                id={id}
                format={format}
              />
            </g>
          );
        })}
      </svg>
    </>
  );
}

function Terminal({
  token,
  mode,
  x,
  cy,
  id,
  format,
  stacked,
}: {
  token: TokenEntry;
  mode: TokenMode;
  x: number;
  cy: number;
  id: string;
  format: ColorFormat;
  stacked?: boolean;
}) {
  const resolved = token.modes[mode]!;
  if (token.kind === "color") {
    const cx = stacked ? x + U * 2 : x + U * 6;
    return (
      <g>
        {stacked ? null : (
          <path
            className={s.mark}
            d={`M${x} ${cy}H${x + U * 3}`}
            markerEnd={arrow(id)}
          />
        )}
        <circle
          className={s.swatchMark}
          cx={cx}
          cy={cy}
          r={U * 2}
          style={{ fill: resolved.value }}
        />
        <text className={s.valueText} x={cx + U * 3} y={cy + U / 2}>
          {valueText(resolved, format)}
        </text>
      </g>
    );
  }
  const px = pxOf(resolved.value);
  if (px === undefined) {
    return (
      <text className={s.valueText} x={stacked ? x : x + U * 2} y={cy + U / 2}>
        {compactTerminalText(token, resolved, format)}
      </text>
    );
  }
  const k = Math.min(4, (U * 18) / Math.max(Math.abs(px), 1));
  const start = stacked ? x : x + U * 3;
  return (
    <g>
      {stacked ? null : (
        <path className={s.mark} d={`M${x} ${cy}H${x + U * 2}`} />
      )}
      <DimH
        a={start}
        b={start + Math.abs(px) * k}
        at={cy}
        from={cy - U * 2}
        label={resolved.value}
        emphasis
      />
    </g>
  );
}
