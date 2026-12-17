// Copyright 2026 Adobe. All rights reserved.
import { useMemo, useState, type ReactNode } from "react";
import { valueText, type ColorFormat } from "../../drawings/TokenDrawings";
import type { OverlayAnchor } from "../../overlays/types";
import s from "../../site.module.css";
import type { TokenEntry } from "../../types";
import {
  blendOver,
  contrastGrade,
  contrastRatio,
  formatRatio,
  parseColor,
  type RGBA,
} from "../../utils/colorMath";
import { MODE_LABEL, modesOf, TIER_LABEL } from "../../utils/tokens";
import { AnimatedSelect, type AnimatedSelectOption } from "../AnimatedSelect";
import { Choice } from "../Choice";
import { InfoTip } from "../InfoTip";
import sp from "../TokenSpecimen.module.css";

const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const LIGHT_BG: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const DARK_BG: RGBA = { r: 17, g: 17, b: 17, a: 1 };

export interface ContrastCheck {
  label: string;
  ratio: number;
  grade: ReturnType<typeof contrastGrade>;
}

export function makeContrastCheck(
  label: string,
  fg: RGBA,
  bg: RGBA,
): ContrastCheck {
  const ratio = contrastRatio(fg, bg);
  return { label, ratio, grade: contrastGrade(ratio) };
}

export function ContrastReadout({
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

export function CardContrastSummary({
  checks,
}: {
  checks: readonly ContrastCheck[];
}) {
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

export function WireframeNote({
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

export function FormatToggle({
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

export function CardActions({ actions }: { actions?: ReactNode }) {
  if (!actions) return null;
  return <div className={sp.cardFooter}>{actions}</div>;
}

export function ModeValueRows({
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

export function TokenPairContrast({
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
