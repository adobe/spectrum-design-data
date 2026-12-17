// Copyright 2026 Adobe. All rights reserved.
// Live visual specimen showing what the selected token looks like in UI across modes.
import { useMemo, useState, type ReactNode } from "react";
import type { ColorScheme } from "../types";
import { valueText, type ColorFormat } from "../drawings/TokenDrawings";
import type { OverlayAnchor } from "../overlays/types";
import s from "../site.module.css";
import type { TokenEntry } from "../types";
import { AnimatedSelect, type AnimatedSelectOption } from "./AnimatedSelect";
import { Choice } from "./Choice";
import { InfoTip } from "./InfoTip";
import { oneOf, usePersisted } from "./usePersisted";
import {
  blendOver,
  contrastGrade,
  contrastRatio,
  formatRatio,
  parseColor,
  type RGBA,
} from "../utils/colorMath";
import { specimenKindOf } from "../utils/tokenExplain";
import {
  fontWeightToCss,
  MODE_LABEL,
  modesOf,
  pxOf,
  TIER_LABEL,
} from "../utils/tokens";
import sp from "./TokenSpecimen.module.css";

interface SpecimenProps {
  token: TokenEntry;
  byName: Map<string, TokenEntry>;
  colorScheme: ColorScheme;
  scale: "desktop" | "mobile";
  format: ColorFormat;
  setFormat: (format: ColorFormat) => void;
  onSelectLayer: (name: string) => void;
  onPeekToken: (name: string, anchor: OverlayAnchor) => void;
  actions?: ReactNode;
}

const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const DARK_INK: RGBA = { r: 41, g: 41, b: 41, a: 1 };
const LIGHT_INK: RGBA = { r: 235, g: 235, b: 235, a: 1 };
const LIGHT_BG: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const DARK_BG: RGBA = { r: 17, g: 17, b: 17, a: 1 };

export const SURFACE_LAYERS = [
  {
    name: "background-elevated-color",
    short: "Elevated",
    label: "Elevated (popovers, menus)",
  },
  {
    name: "background-layer-2-color",
    short: "Layer 2",
    label: "Layer 2 (cards, panels)",
  },
  {
    name: "background-layer-1-color",
    short: "Layer 1",
    label: "Layer 1 (grouped sections)",
  },
  {
    name: "background-base-color",
    short: "Base",
    label: "Base (main page canvas)",
  },
  {
    name: "background-pasteboard-color",
    short: "Pasteboard",
    label: "Pasteboard (document backdrop)",
  },
] as const;

export type SurfaceLayerName = (typeof SURFACE_LAYERS)[number]["name"];
export const SURFACE_LAYER_NAMES: readonly SurfaceLayerName[] =
  SURFACE_LAYERS.map((layer) => layer.name);
export const SURFACE_PICKER_ORDER = [...SURFACE_LAYERS].reverse();

const SHADOW_ROLES = ["Ambient", "Transition", "Key"];

interface ContrastCheck {
  label: string;
  ratio: number;
  grade: ReturnType<typeof contrastGrade>;
}

function makeContrastCheck(label: string, fg: RGBA, bg: RGBA): ContrastCheck {
  const ratio = contrastRatio(fg, bg);
  return { label, ratio, grade: contrastGrade(ratio) };
}

function ContrastReadout({
  fg,
  bg,
  label,
}: {
  fg: RGBA;
  bg: RGBA;
  label: string;
}) {
  const check = makeContrastCheck(label, fg, bg);
  return (
    <span className={sp.contrastItem}>
      <span className={sp.contrastLabel}>{check.label}</span>
      <span className={sp.contrastSep} aria-hidden="true">
        ·
      </span>
      <span className={sp.contrastScore}>
        {formatRatio(check.ratio)} {check.grade}
      </span>
    </span>
  );
}

function CardContrastSummary({ checks }: { checks: readonly ContrastCheck[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!checks.length) return null;
  const sorted = [...checks].sort((a, b) => b.ratio - a.ratio);
  const primary = sorted[0];
  const rest = sorted.slice(1);

  return (
    <div className={sp.contrastBlock}>
      <div className={sp.contrastPrimaryRow}>
        <span
          className={sp.contrastItem}
          data-pass={primary.ratio >= 3 ? "true" : "false"}
        >
          <span className={sp.contrastLabel}>{primary.label}</span>
          <span className={sp.contrastSep} aria-hidden="true">
            ·
          </span>
          <span className={sp.contrastScore}>
            {formatRatio(primary.ratio)} {primary.grade}
          </span>
        </span>
        {rest.length > 0 ? (
          <button
            type="button"
            className={sp.contrastToggle}
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "Hide" : `+${rest.length} more`}
          </button>
        ) : null}
      </div>
      {expanded && rest.length > 0 ? (
        <div className={sp.contrastSecondaryRow}>
          {rest.map((check) => (
            <span key={check.label} className={sp.contrastMutedItem}>
              <span>{check.label}</span>
              <span className={sp.contrastSep} aria-hidden="true">
                ·
              </span>
              <span>
                {formatRatio(check.ratio)} {check.grade}
              </span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function WireframeNote({
  token,
  format,
}: {
  token: TokenEntry;
  format: ColorFormat;
}) {
  if (!token.wireframe) return null;
  return (
    <div className={sp.wireframeRow} data-site-wireframe="">
      <span className={sp.wireframeLabel}>
        Wireframe
        <InfoTip id="tokens.wireframe" label="Wireframe" />
      </span>
      <span className={sp.wireframeVal}>
        {token.wireframe.hex ? (
          <span
            className={s.swatch}
            style={{ background: token.wireframe.value }}
            aria-hidden="true"
          />
        ) : null}
        <span className={s.mono}>{valueText(token.wireframe, format)}</span>
        {token.wireframe.chain[0] ? (
          <span className={sp.aliasTag}>{`{${token.wireframe.chain[0]}}`}</span>
        ) : null}
      </span>
    </div>
  );
}

function FormatToggle({
  format,
  setFormat,
}: {
  format: ColorFormat;
  setFormat: (format: ColorFormat) => void;
}) {
  return (
    <Choice<ColorFormat>
      legend="Color format"
      hideLegend
      size="xs"
      value={format}
      options={[
        { value: "hex", label: "Hex" },
        { value: "rgb", label: "RGB" },
      ]}
      onChange={setFormat}
    />
  );
}

function CardActions({ actions }: { actions?: ReactNode }) {
  if (!actions) return null;
  return <div className={sp.cardFooter}>{actions}</div>;
}

function ModeValueRows({
  token,
  format,
}: {
  token: TokenEntry;
  format: ColorFormat;
}) {
  const modes = modesOf(token);
  if (modes.length === 0 && !token.wireframe) return null;
  return (
    <ul className={sp.valueList}>
      {modes.map((mode) => {
        const mv = token.modes[mode]!;
        return (
          <li key={mode} className={sp.valueRow}>
            <span className={sp.valueModeLabel}>{MODE_LABEL[mode]}</span>
            <span className={sp.valueMeta}>
              <span className={sp.cardVal}>{valueText(mv, format)}</span>
              {mv.chain[0] ? (
                <span className={sp.aliasTag}>{`{${mv.chain[0]}}`}</span>
              ) : null}
            </span>
          </li>
        );
      })}
      {token.wireframe ? (
        <li className={sp.valueRow} data-site-wireframe="">
          <span className={sp.wireframeLabel}>
            Wireframe
            <InfoTip id="tokens.wireframe" label="Wireframe" />
          </span>
          <span className={sp.valueMeta}>
            <span className={sp.cardVal}>
              {valueText(token.wireframe, format)}
            </span>
            {token.wireframe.chain[0] ? (
              <span
                className={sp.aliasTag}
              >{`{${token.wireframe.chain[0]}}`}</span>
            ) : null}
          </span>
        </li>
      ) : null}
    </ul>
  );
}

const QUICK_PAIR_CANDIDATES = [
  "neutral-content-color-default",
  "accent-background-color-default",
  "background-base-color",
  "gray-25",
];

function resolveColorMode(entry: TokenEntry, scheme: "light" | "dark") {
  return entry.modes[scheme] ?? entry.modes.any;
}

function TokenPairContrast({
  token,
  byName,
  defaultAsForeground,
  onPeekToken,
}: {
  token: TokenEntry;
  byName: Map<string, TokenEntry>;
  defaultAsForeground: boolean;
  onPeekToken: (name: string, anchor: OverlayAnchor) => void;
}) {
  const [pairName, setPairName] = useState("");
  const [swapped, setSwapped] = useState(false);

  const colorOptions = useMemo<AnimatedSelectOption[]>(() => {
    const out: AnimatedSelectOption[] = [];
    for (const entry of byName.values()) {
      if (
        entry.kind !== "color" ||
        entry.deprecated ||
        entry.name === token.name
      )
        continue;
      const mv = entry.modes.light ?? entry.modes.any;
      out.push({
        value: entry.name,
        label: entry.name,
        description: mv?.hex ?? mv?.value,
        group: TIER_LABEL[entry.tier],
      });
    }
    out.sort((a, b) => a.label.localeCompare(b.label));
    return out;
  }, [byName, token.name]);

  const quickPicks = useMemo(
    () =>
      QUICK_PAIR_CANDIDATES.filter(
        (name) => name !== token.name && byName.has(name),
      ).slice(0, 3),
    [byName, token.name],
  );

  const pairToken =
    pairName && pairName !== token.name ? (byName.get(pairName) ?? null) : null;
  const tokenIsFg = swapped ? !defaultAsForeground : defaultAsForeground;
  const fgToken = pairToken ? (tokenIsFg ? token : pairToken) : null;
  const bgToken = pairToken ? (tokenIsFg ? pairToken : token) : null;

  return (
    <details className={sp.compareDetails} data-site-pair-contrast="">
      <summary className={sp.compareSummary}>
        Compare contrast with another token
      </summary>
      <div className={sp.pairSection}>
        <div className={sp.pairControls}>
          <div className={sp.pairSelect}>
            <AnimatedSelect
              label="Compare with another color token"
              placeholder="Choose a color token"
              searchPlaceholder="Search color tokens..."
              options={colorOptions}
              value={pairToken ? pairToken.name : ""}
              onChange={(next) => {
                setPairName(next);
                setSwapped(false);
              }}
            />
          </div>
          {pairToken ? (
            <div className={sp.pairActions}>
              <swc-action-button
                size="s"
                quiet
                onClick={() => setSwapped((prev) => !prev)}
              >
                Swap fg / bg
              </swc-action-button>
              <swc-action-button size="s" quiet onClick={() => setPairName("")}>
                Clear
              </swc-action-button>
            </div>
          ) : quickPicks.length > 0 ? (
            <div className={sp.quickPicks}>
              <span className={s.tag}>Try:</span>
              {quickPicks.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`${s.textButton} ${s.mono}`}
                  onClick={() => {
                    setPairName(name);
                    setSwapped(false);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {fgToken && bgToken ? (
          <div className={sp.pair} data-site-pair-cards="">
            {(["light", "dark"] as const).map((scheme) => {
              const fgMv = resolveColorMode(fgToken, scheme);
              const bgMv = resolveColorMode(bgToken, scheme);
              if (!fgMv || !bgMv) return null;
              const baseBg = scheme === "dark" ? DARK_BG : LIGHT_BG;
              const parsedBg = parseColor(bgMv.value);
              const parsedFg = parseColor(fgMv.value);
              const effectiveBg = parsedBg
                ? blendOver(parsedBg, baseBg)
                : baseBg;
              const effectiveFg = parsedFg
                ? blendOver(parsedFg, effectiveBg)
                : WHITE;
              return (
                <div key={scheme} className={sp.card}>
                  <div className={sp.cardMeta}>
                    <span className={sp.cardMode}>
                      {scheme === "light" ? "Light theme" : "Dark theme"}
                    </span>
                    <span className={sp.cardVal}>
                      {fgMv.hex ?? fgMv.value} on {bgMv.hex ?? bgMv.value}
                    </span>
                  </div>
                  <div
                    className={sp.swatchStage}
                    style={{ background: bgMv.value, color: fgMv.value }}
                  >
                    <span className={sp.sampleTextRow}>Aa Sample text</span>
                  </div>
                  <div className={sp.contrastPrimaryRow}>
                    <ContrastReadout
                      fg={effectiveFg}
                      bg={effectiveBg}
                      label="Pair contrast"
                    />
                    <button
                      type="button"
                      className={`${s.textButton} ${s.mono} ${sp.pairLink}`}
                      onClick={(event) =>
                        onPeekToken(pairToken!.name, event.currentTarget)
                      }
                    >
                      {pairToken!.name}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </details>
  );
}

export function TokenSpecimen({
  token,
  byName,
  colorScheme,
  scale,
  format,
  setFormat,
  onSelectLayer,
  onPeekToken,
  actions,
}: SpecimenProps) {
  const [surfaceLayer, setSurfaceLayer] = usePersisted<SurfaceLayerName>(
    "contrast-surface",
    "background-base-color",
    oneOf(SURFACE_LAYER_NAMES),
  );
  const kind = specimenKindOf(token);

  if (kind === "surface-layer") {
    return (
      <div className={sp.wrap} data-site-specimen="surface-layer">
        <div className={sp.head}>
          <h3 className={sp.heading}>
            Five background layers (click any layer to inspect)
          </h3>
          <FormatToggle format={format} setFormat={setFormat} />
        </div>
        <div className={sp.pair}>
          {(["light", "dark"] as const).map((scheme) => (
            <div
              key={scheme}
              className={`${sp.card} ${scheme === "light" ? sp.cardLight : sp.cardDark}`}
            >
              <div className={sp.cardMeta}>
                <span className={sp.cardMode}>
                  {scheme === "light" ? "Light theme" : "Dark theme"}
                </span>
              </div>
              <div className={sp.layerStack}>
                {SURFACE_LAYERS.map((layer) => {
                  const entry = byName.get(layer.name);
                  const mv = entry?.modes[scheme];
                  const bg =
                    mv?.value ?? (scheme === "light" ? "#ffffff" : "#111111");
                  const formatted = mv ? valueText(mv, format) : "";
                  return (
                    <button
                      key={layer.name}
                      type="button"
                      className={sp.layerItem}
                      aria-pressed={layer.name === token.name}
                      style={{
                        background: bg,
                        color: scheme === "light" ? "#292929" : "#ebebeb",
                      }}
                      onClick={() => onSelectLayer(layer.name)}
                    >
                      <span>{layer.label}</span>
                      <span className={sp.cardVal}>{formatted}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <WireframeNote token={token} format={format} />
        <CardActions actions={actions} />
      </div>
    );
  }

  if (kind === "shadow") {
    const activeMode =
      token.modes[colorScheme] ?? token.modes.light ?? token.modes.any;
    const layers = activeMode?.shadow ?? [];
    return (
      <div className={sp.wrap} data-site-specimen="shadow">
        <div className={sp.head}>
          <h3 className={sp.heading}>Live elevation preview</h3>
        </div>
        <div className={sp.pair}>
          {(["light", "dark"] as const).map((scheme) => {
            const mv = token.modes[scheme];
            if (!mv) return null;
            return (
              <div
                key={scheme}
                className={`${sp.card} ${scheme === "light" ? sp.cardLight : sp.cardDark}`}
              >
                <div className={sp.cardMeta}>
                  <span className={sp.cardMode}>
                    {scheme === "light" ? "Light theme" : "Dark theme"}
                  </span>
                </div>
                <div
                  className={sp.shadowStage}
                  style={{
                    background: scheme === "light" ? "#f8f8f8" : "#1b1b1b",
                  }}
                >
                  <div
                    className={sp.shadowCard}
                    style={{
                      background: scheme === "light" ? "#ffffff" : "#222222",
                      color: scheme === "light" ? "#292929" : "#ebebeb",
                      boxShadow: mv.value,
                    }}
                  >
                    Elevated card
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {layers.length > 0 ? (
          <ul className={sp.shadowLayers} data-site-shadow-layers="">
            {layers.map((layer, index) => (
              <li key={index} className={sp.shadowLayerRow}>
                <span>
                  <strong>{SHADOW_ROLES[index] ?? `Layer ${index + 1}`}</strong>{" "}
                  · offset {layer.x} {layer.y}, blur {layer.blur}, spread{" "}
                  {layer.spread}
                </span>
                <span>
                  <span
                    className={s.swatch}
                    style={{ background: layer.color }}
                    aria-hidden="true"
                  />
                  {layer.colorToken ? (
                    <button
                      type="button"
                      className={`${s.textButton} ${s.mono}`}
                      onClick={(event) =>
                        onPeekToken(layer.colorToken!, event.currentTarget)
                      }
                    >
                      {layer.colorToken}
                    </button>
                  ) : (
                    <span className={s.mono}>{layer.color}</span>
                  )}{" "}
                  <span className={s.tag}>{layer.color}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <ModeValueRows token={token} format={format} />
        <CardActions actions={actions} />
      </div>
    );
  }

  if (kind === "typography") {
    const active = token.modes[scale] ?? token.modes.desktop ?? token.modes.any;
    const ts = active?.typeStyle;
    const sizePx = ts
      ? ts.fontSize.value
      : token.name.includes("size")
        ? active?.value
        : undefined;
    const weightVal = ts
      ? ts.fontWeight.value
      : token.name.includes("weight")
        ? active?.value
        : undefined;
    const familyVal = ts
      ? ts.fontFamily.value
      : token.name.includes("family")
        ? active?.value
        : undefined;
    const styleVal = token.name.includes("font-style")
      ? active?.value
      : undefined;
    const lineHeightVal = ts ? ts.lineHeight.value : undefined;
    const sampleStyle = {
      fontSize:
        sizePx && /^\d+(\.\d+)?px$/.test(sizePx)
          ? sizePx
          : "var(--swc-body-size-m)",
      fontWeight: weightVal ? fontWeightToCss(weightVal) : undefined,
      fontFamily: familyVal
        ? `${familyVal}, var(--swc-font-family)`
        : undefined,
      fontStyle: styleVal,
      lineHeight: lineHeightVal,
    };
    return (
      <div className={sp.wrap} data-site-specimen="typography">
        <div className={sp.head}>
          <h3 className={sp.heading}>
            Live type specimen
            {token.modes.desktop && token.modes.mobile
              ? ` · ${scale === "desktop" ? "Desktop" : "Mobile"}`
              : ""}
          </h3>
        </div>
        <div className={sp.typeStage}>
          <div className={sp.typeScroll} data-scroll-fade="x">
            <p className={sp.typeSample} style={sampleStyle}>
              Spectrum 2 design tokens adapt cleanly across devices.
            </p>
          </div>
        </div>
        {ts ? (
          <ul className={sp.typeProps}>
            {(
              [
                ["Font family", ts.fontFamily],
                ["Font size", ts.fontSize],
                ["Font weight", ts.fontWeight],
                ["Line height", ts.lineHeight],
                ["Letter spacing", ts.letterSpacing],
              ] as const
            ).map(([label, prop]) => (
              <li key={label} className={sp.typeProp}>
                <span className={sp.typePropLabel}>{label}</span>
                <span className={s.mono}>{prop.value}</span>
                {prop.token ? (
                  <button
                    type="button"
                    className={`${s.textButton} ${s.mono}`}
                    onClick={(event) =>
                      onPeekToken(prop.token!, event.currentTarget)
                    }
                  >
                    {prop.token}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <ModeValueRows token={token} format={format} />
        <CardActions actions={actions} />
      </div>
    );
  }

  if (
    kind === "background-color" ||
    kind === "content-color" ||
    kind === "border-color" ||
    kind === "palette-color"
  ) {
    const schemes: ("light" | "dark" | "any")[] =
      token.modes.light && token.modes.dark ? ["light", "dark"] : ["any"];
    const isForeground = kind === "content-color" || kind === "border-color";
    const selectedLayerMeta =
      SURFACE_LAYERS.find((layer) => layer.name === surfaceLayer) ??
      SURFACE_LAYERS[3];
    const surfaceEntry = byName.get(selectedLayerMeta.name);
    const layer1Entry = byName.get("background-layer-1-color");

    const modeData = schemes
      .map((mode) => {
        const mv = token.modes[mode];
        if (!mv) return null;
        const parsed = parseColor(mv.value);
        const isDark =
          mode === "dark" || (mode === "any" && colorScheme === "dark");
        const schemeKey = isDark ? "dark" : "light";
        const baseBg = isDark ? DARK_BG : LIGHT_BG;
        const surfaceCss =
          surfaceEntry?.modes[schemeKey]?.value ??
          (isDark ? "#111111" : "#ffffff");
        const surfaceRgba = parseColor(surfaceCss) ?? baseBg;
        const layer1Css =
          layer1Entry?.modes[schemeKey]?.value ??
          (isDark ? "#1b1b1b" : "#f8f8f8");
        const layer1Rgba =
          parseColor(layer1Css) ??
          (isDark
            ? { r: 27, g: 27, b: 27, a: 1 }
            : { r: 248, g: 248, b: 248, a: 1 });
        const isTranslucent = Boolean(parsed && parsed.a < 1);
        const effectiveColor = parsed ? blendOver(parsed, baseBg) : WHITE;
        const bestTextOnFill =
          contrastRatio(WHITE, effectiveColor) >=
          contrastRatio(DARK_INK, effectiveColor)
            ? "#ffffff"
            : "#292929";
        const checks: ContrastCheck[] = parsed
          ? isForeground
            ? [
                makeContrastCheck(
                  `On ${selectedLayerMeta.short}`,
                  parsed,
                  surfaceRgba,
                ),
                selectedLayerMeta.name !== "background-base-color"
                  ? makeContrastCheck("On Base", parsed, baseBg)
                  : makeContrastCheck("On Layer 1", parsed, layer1Rgba),
              ]
            : [
                makeContrastCheck("White ink", WHITE, effectiveColor),
                makeContrastCheck("Dark ink", DARK_INK, effectiveColor),
                ...(isDark
                  ? [makeContrastCheck("Light ink", LIGHT_INK, effectiveColor)]
                  : []),
              ]
          : [];
        const topCheck =
          checks.length > 0
            ? [...checks].sort((a, b) => b.ratio - a.ratio)[0]
            : null;
        return {
          mode,
          mv,
          isDark,
          surfaceCss,
          isTranslucent,
          bestTextOnFill,
          checks,
          topCheck,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    const summaryScores = modeData
      .filter((entry) => entry.topCheck !== null)
      .map(
        (entry) =>
          `${formatRatio(entry.topCheck!.ratio)} ${entry.topCheck!.grade}`,
      );

    return (
      <div className={sp.colorBlock} data-site-specimen={kind}>
        <div className={sp.wrap}>
          <div className={sp.head}>
            <h3 className={sp.heading}>Values</h3>
            <FormatToggle format={format} setFormat={setFormat} />
          </div>
          <ul className={sp.valueList}>
            {modeData.map(({ mode, mv, isTranslucent }) => (
              <li key={mode} className={sp.valueRow}>
                <span className={sp.valueMode}>
                  <span
                    className={
                      isTranslucent
                        ? `${sp.valueSwatch} ${sp.checker}`
                        : sp.valueSwatch
                    }
                    aria-hidden="true"
                  >
                    <span
                      className={sp.valueSwatchFill}
                      style={{ background: mv.value }}
                    />
                  </span>
                  <span className={sp.valueModeLabel}>
                    {mode === "any"
                      ? "Light and dark"
                      : mode === "light"
                        ? "Light"
                        : "Dark"}
                  </span>
                </span>
                <span className={sp.valueMeta}>
                  <span className={sp.cardVal}>{valueText(mv, format)}</span>
                  {mv.chain[0] ? (
                    <span className={sp.aliasTag}>{`{${mv.chain[0]}}`}</span>
                  ) : null}
                </span>
              </li>
            ))}
            {token.wireframe ? (
              <li className={sp.valueRow} data-site-wireframe="">
                <span className={sp.valueMode}>
                  <span className={sp.valueSwatch} aria-hidden="true">
                    <span
                      className={sp.valueSwatchFill}
                      style={{ background: token.wireframe.value }}
                    />
                  </span>
                  <span className={sp.wireframeLabel}>
                    Wireframe
                    <InfoTip id="tokens.wireframe" label="Wireframe" />
                  </span>
                </span>
                <span className={sp.valueMeta}>
                  <span className={sp.cardVal}>
                    {valueText(token.wireframe, format)}
                  </span>
                  {token.wireframe.chain[0] ? (
                    <span
                      className={sp.aliasTag}
                    >{`{${token.wireframe.chain[0]}}`}</span>
                  ) : null}
                </span>
              </li>
            ) : null}
          </ul>
          <CardActions actions={actions} />
        </div>

        <swc-accordion
          quiet
          size="s"
          density="compact"
          className={sp.contrastAccordion}
          data-site-contrast-section=""
        >
          <swc-accordion-item>
            <span slot="label" className={sp.contrastAccordionLabel}>
              <span>Contrast</span>
              {summaryScores.length > 0 ? (
                <span className={sp.contrastSummary}>
                  {summaryScores.join(" · ")}
                </span>
              ) : null}
            </span>
            <div className={sp.contrastPanel}>
              <div className={sp.contrastPanelHead}>
                <span className={sp.contrastPanelNote}>
                  {kind === "background-color"
                    ? "Background fill and WCAG 2.1 text contrast"
                    : kind === "content-color"
                      ? "Text and icon legibility on Spectrum surfaces"
                      : kind === "border-color"
                        ? "Border appearance on Spectrum surfaces"
                        : "Color swatch and WCAG 2.1 contrast"}
                  <InfoTip id="tokens.contrast" label="Contrast" />
                </span>
                {isForeground ? (
                  <div data-site-surface-picker="">
                    <Choice<SurfaceLayerName>
                      legend="Test on surface"
                      size="xs"
                      value={surfaceLayer}
                      options={SURFACE_PICKER_ORDER.map((layer) => ({
                        value: layer.name,
                        label: layer.short,
                      }))}
                      onChange={setSurfaceLayer}
                    />
                  </div>
                ) : null}
              </div>

              <div className={sp.pair}>
                {modeData.map(
                  ({
                    mode,
                    mv,
                    isDark,
                    surfaceCss,
                    isTranslucent,
                    bestTextOnFill,
                    checks,
                  }) => (
                    <div key={mode} className={sp.card}>
                      <div className={sp.cardMeta}>
                        <span className={sp.cardMode}>
                          {mode === "any"
                            ? "Light and dark"
                            : mode === "light"
                              ? "Light theme"
                              : "Dark theme"}
                        </span>
                        <span className={sp.cardVal}>
                          {valueText(mv, format)}
                        </span>
                      </div>

                      {kind === "background-color" ||
                      kind === "palette-color" ? (
                        <div className={isTranslucent ? sp.checker : undefined}>
                          <div
                            className={sp.swatchStage}
                            style={{
                              background: mv.value,
                              color: bestTextOnFill,
                            }}
                          >
                            {kind === "background-color" ? (
                              <span
                                className={sp.sampleLabel}
                                style={{ color: bestTextOnFill }}
                              >
                                Primary action
                              </span>
                            ) : (
                              <span className={sp.sampleTextRow}>Aa</span>
                            )}
                          </div>
                        </div>
                      ) : kind === "content-color" ? (
                        <div
                          className={sp.swatchStage}
                          style={{ background: surfaceCss, color: mv.value }}
                        >
                          <span className={sp.sampleTextRow}>
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 16 16"
                              aria-hidden="true"
                            >
                              <circle
                                cx="8"
                                cy="8"
                                r="6"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.75"
                              />
                              <path
                                d="M8 5v3.5M8 10.75h.01"
                                stroke="currentColor"
                                strokeWidth="1.75"
                                strokeLinecap="round"
                              />
                            </svg>
                            Sample label
                          </span>
                        </div>
                      ) : (
                        <div className={isTranslucent ? sp.checker : undefined}>
                          <div
                            className={sp.sampleBorderBox}
                            style={{
                              background: surfaceCss,
                              color: isDark ? "#ebebeb" : "#292929",
                              border: `2px solid ${mv.value}`,
                            }}
                          >
                            Bordered frame
                          </div>
                        </div>
                      )}

                      {checks.length > 0 ? (
                        <CardContrastSummary
                          key={`${token.name}-${mode}`}
                          checks={checks}
                        />
                      ) : null}
                    </div>
                  ),
                )}
              </div>

              <TokenPairContrast
                key={token.name}
                token={token}
                byName={byName}
                defaultAsForeground={isForeground}
                onPeekToken={onPeekToken}
              />
            </div>
          </swc-accordion-item>
        </swc-accordion>
      </div>
    );
  }

  if (kind === "radius") {
    const raw =
      (token.modes[scale] ?? token.modes.desktop ?? token.modes.any)?.value ??
      "0px";
    const cssRadius = raw === "0.5" ? "9999px" : raw;
    return (
      <div className={sp.wrap} data-site-specimen="radius">
        <div className={sp.head}>
          <h3 className={sp.heading}>Corner radius preview</h3>
        </div>
        <div className={sp.shapeStage}>
          <div className={sp.radiusSample} style={{ borderRadius: cssRadius }}>
            {raw === "0.5" ? "50% pill" : raw}
          </div>
        </div>
        <ModeValueRows token={token} format={format} />
        <CardActions actions={actions} />
      </div>
    );
  }

  if (kind === "stroke") {
    const raw =
      (token.modes[scale] ?? token.modes.desktop ?? token.modes.any)?.value ??
      "1px";
    const px = pxOf(raw) ?? 1;
    return (
      <div className={sp.wrap} data-site-specimen="stroke">
        <div className={sp.head}>
          <h3 className={sp.heading}>Stroke thickness (1 px to 1 px)</h3>
        </div>
        <div className={sp.shapeStage}>
          <div
            className={sp.strokeLine}
            style={{ blockSize: `${Math.max(1, px)}px` }}
          />
          <span className={s.tag}>{raw}</span>
        </div>
        <ModeValueRows token={token} format={format} />
        <CardActions actions={actions} />
      </div>
    );
  }

  if (kind === "opacity") {
    const raw =
      (token.modes[colorScheme] ?? token.modes.light ?? token.modes.any)
        ?.value ?? "1";
    const alpha = Math.max(0, Math.min(1, Number(raw) || 0));
    return (
      <div className={sp.wrap} data-site-specimen="opacity">
        <div className={sp.head}>
          <h3 className={sp.heading}>Opacity over checkerboard</h3>
        </div>
        <div className={sp.shapeStage}>
          <div className={sp.opacityPair}>
            <div className={`${sp.checker} ${sp.opacityBox}`}>
              <div className={sp.opacityFill} style={{ opacity: alpha }}>
                {Math.round(alpha * 100)}%
              </div>
            </div>
            <span className={s.tag}>Alpha {raw} compared with solid 100%</span>
          </div>
        </div>
        <ModeValueRows token={token} format={format} />
        <CardActions actions={actions} />
      </div>
    );
  }

  if (kind === "dimension") {
    const entries = (
      token.modes.desktop && token.modes.mobile
        ? [
            ["Desktop", token.modes.desktop.value],
            ["Mobile", token.modes.mobile.value],
          ]
        : [
            [
              "Value",
              (token.modes.any ?? token.modes.desktop ?? token.modes.light)
                ?.value ?? "",
            ],
          ]
    ) as [string, string][];
    const maxPx = Math.max(
      1,
      ...entries.map(([, v]) => Math.abs(pxOf(v) ?? 0)),
    );
    const scaleFactor = maxPx > 160 ? 160 / maxPx : 1;
    const ratioLabel =
      scaleFactor < 1
        ? `1:${Math.ceil(1 / scaleFactor)} proportional scale`
        : "1:1 actual pixels";
    return (
      <div className={sp.wrap} data-site-specimen="dimension">
        <div className={sp.head}>
          <h3 className={sp.heading}>Dimension preview</h3>
          <span className={sp.dimScaleBadge}>{ratioLabel}</span>
        </div>
        <div className={sp.shapeStage}>
          <div className={sp.dimGrid}>
            {entries.map(([label, val]) => {
              const px = pxOf(val);
              const width =
                px !== undefined
                  ? Math.max(2, Math.round(Math.abs(px) * scaleFactor))
                  : 0;
              return (
                <div key={label} className={sp.dimRow}>
                  <span className={s.tag}>{label}</span>
                  <div className={sp.dimTrack}>
                    {px !== undefined && px < 0 ? (
                      <span className={s.mono}>←</span>
                    ) : null}
                    {px !== undefined ? (
                      <span
                        className={sp.dimBar}
                        style={{ inlineSize: `${width}px` }}
                      />
                    ) : null}
                    <span className={s.mono}>{val}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <ModeValueRows token={token} format={format} />
        <CardActions actions={actions} />
      </div>
    );
  }

  return (
    <div className={sp.wrap} data-site-specimen="number">
      <div className={sp.head}>
        <h3 className={sp.heading}>Values</h3>
      </div>
      <ModeValueRows token={token} format={format} />
      <CardActions actions={actions} />
    </div>
  );
}
