// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ColorScheme } from "../types";
import { Choice } from "../components/Choice";
import {
  SURFACE_LAYER_NAMES,
  SURFACE_LAYERS,
  SURFACE_PICKER_ORDER,
  type SurfaceLayerName,
} from "../components/TokenSpecimen";
import { oneOf, usePersisted } from "../components/usePersisted";
import {
  loadDeprecatedTokens,
  loadTokens,
  loadUsage,
  useLoaded,
} from "../data";
import type { Navigate } from "../location";
import s from "../site.module.css";
import type { TokenEntry } from "../types";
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
  compactModeLabel,
  fontWeightToCss,
  MODE_LABEL,
  modesOf,
  primaryMode,
  pxOf,
  TIER_LABEL,
} from "../utils/tokens";
import { formatCount, tokenOpenLocation, tokenUsageCounts } from "./helpers";
import {
  ResponsivePopover,
  type PopoverCloseSource,
} from "./ResponsivePopover";
import p from "./TokenQuickPopover.module.css";
import type { TokenPopoverRequest } from "./types";

interface Props {
  request: TokenPopoverRequest;
  colorScheme: ColorScheme;
  navigate: Navigate;
  onClose: (source?: PopoverCloseSource) => void;
}

const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const DARK_INK: RGBA = { r: 41, g: 41, b: 41, a: 1 };
const LIGHT_BG: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const DARK_BG: RGBA = { r: 17, g: 17, b: 17, a: 1 };

function CompactPreview({
  token,
  colorScheme,
  liveTokens,
}: {
  token: TokenEntry;
  colorScheme: ColorScheme;
  liveTokens: TokenEntry[] | null;
}) {
  const [surfaceLayer, setSurfaceLayer] = usePersisted<SurfaceLayerName>(
    "contrast-surface",
    "background-base-color",
    oneOf(SURFACE_LAYER_NAMES),
  );
  const sk = specimenKindOf(token);

  if (token.kind === "color") {
    const schemes: ("light" | "dark" | "any")[] =
      token.modes.light && token.modes.dark ? ["light", "dark"] : ["any"];
    const isForeground = sk === "content-color" || sk === "border-color";
    const selectedSurface =
      SURFACE_LAYERS.find((layer) => layer.name === surfaceLayer) ??
      SURFACE_LAYERS[3];
    const surfaceEntry = liveTokens?.find(
      (entry) => entry.name === selectedSurface.name,
    );
    return (
      <div className={p.colorBlock}>
        {isForeground ? (
          <Choice
            legend="Test on surface"
            size="s"
            value={surfaceLayer}
            options={SURFACE_PICKER_ORDER.map((layer) => ({
              value: layer.name,
              label: layer.short,
            }))}
            onChange={(next) => setSurfaceLayer(next as SurfaceLayerName)}
          />
        ) : null}
        <div className={p.colorGrid}>
          {schemes.map((mode) => {
            const mv = token.modes[mode];
            if (!mv) return null;
            const parsed = parseColor(mv.value);
            const isDark =
              mode === "dark" || (mode === "any" && colorScheme === "dark");
            const schemeKey: "light" | "dark" = isDark ? "dark" : "light";
            const defaultBgCss = isDark ? "#111111" : "#ffffff";
            const surfaceBgCss = isForeground
              ? (surfaceEntry?.modes[schemeKey]?.value ?? defaultBgCss)
              : defaultBgCss;
            const baseBg =
              (isForeground ? parseColor(surfaceBgCss) : null) ??
              (isDark ? DARK_BG : LIGHT_BG);
            const effective = parsed ? blendOver(parsed, baseBg) : WHITE;
            const isTranslucent = Boolean(parsed && parsed.a < 1);

            let contrastLabel = "";
            let sampleColor = "#ffffff";
            if (parsed) {
              if (isForeground) {
                const ratio = contrastRatio(parsed, baseBg);
                contrastLabel = `${formatRatio(ratio)} ${contrastGrade(ratio)} on ${selectedSurface.short}`;
              } else {
                const vsWhite = contrastRatio(WHITE, effective);
                const vsDark = contrastRatio(DARK_INK, effective);
                const best = Math.max(vsWhite, vsDark);
                sampleColor = vsWhite >= vsDark ? "#ffffff" : "#292929";
                contrastLabel = `${formatRatio(best)} ${contrastGrade(best)}`;
              }
            }

            return (
              <div
                key={mode}
                className={`${p.colorCard} ${isDark ? p.colorCardDark : p.colorCardLight}`}
              >
                <div className={p.colorMeta}>
                  <span>
                    {mode === "any"
                      ? "All themes"
                      : mode === "light"
                        ? "Light"
                        : "Dark"}
                  </span>
                  <span className={s.mono}>{mv.hex ?? mv.value}</span>
                </div>
                <div
                  className={`${p.colorSwatchWrap} ${isTranslucent ? p.checker : ""}`}
                >
                  {isForeground ? (
                    <div
                      className={p.colorSwatch}
                      style={{ background: surfaceBgCss, color: mv.value }}
                    >
                      Aa
                    </div>
                  ) : (
                    <div
                      className={p.colorSwatch}
                      style={{ background: mv.value, color: sampleColor }}
                    >
                      Aa
                    </div>
                  )}
                </div>
                {contrastLabel ? (
                  <span className={p.contrast}>WCAG {contrastLabel}</span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (sk === "shadow") {
    const schemes: ("light" | "dark")[] =
      token.modes.light && token.modes.dark ? ["light", "dark"] : [colorScheme];
    return (
      <div className={p.colorGrid}>
        {schemes.map((scheme) => {
          const mv = token.modes[scheme] ?? token.modes.any;
          if (!mv) return null;
          return (
            <div
              key={scheme}
              className={`${p.colorCard} ${scheme === "dark" ? p.colorCardDark : p.colorCardLight}`}
            >
              <div className={p.colorMeta}>
                <span>{scheme === "light" ? "Light" : "Dark"}</span>
              </div>
              <div
                className={p.shadowStage}
                style={{
                  background: scheme === "light" ? "#f8f8f8" : "#1b1b1b",
                }}
              >
                <div
                  className={p.shadowCard}
                  style={{
                    background: scheme === "light" ? "#ffffff" : "#222222",
                    color: scheme === "light" ? "#292929" : "#ebebeb",
                    boxShadow: mv.value,
                  }}
                >
                  Surface
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (sk === "typography") {
    const active =
      token.modes.desktop ??
      token.modes.any ??
      token.modes[primaryMode(token, colorScheme)];
    const ts = active?.typeStyle;
    const sizePx = ts
      ? ts.fontSize.value
      : token.name.includes("size")
        ? active?.value
        : undefined;
    const clampedSize =
      sizePx && /^\d+(\.\d+)?px$/.test(sizePx)
        ? `min(${sizePx}, 28px)`
        : "var(--swc-body-size-m)";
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
    return (
      <div className={p.typeStage}>
        <p
          className={p.typeSample}
          style={{
            fontSize: clampedSize,
            fontWeight: weightVal ? fontWeightToCss(weightVal) : undefined,
            fontFamily: familyVal
              ? `${familyVal}, var(--swc-font-family)`
              : undefined,
            lineHeight: ts?.lineHeight.value,
          }}
        >
          Aa Spectrum 2
        </p>
      </div>
    );
  }

  if (sk === "radius") {
    const raw = (token.modes.desktop ?? token.modes.any)?.value ?? "0px";
    const cssRadius = raw === "0.5" ? "9999px" : raw;
    return (
      <div className={p.shapeStage}>
        <div className={p.radiusBox} style={{ borderRadius: cssRadius }}>
          {raw === "0.5" ? "50%" : raw}
        </div>
        <span className={s.tag}>Corner radius</span>
      </div>
    );
  }

  if (sk === "stroke") {
    const raw = (token.modes.desktop ?? token.modes.any)?.value ?? "1px";
    const px = pxOf(raw) ?? 1;
    return (
      <div className={p.shapeStage}>
        <div
          className={p.strokeLine}
          style={{ blockSize: `${Math.max(1, px)}px` }}
        />
        <span className={s.mono}>{raw}</span>
      </div>
    );
  }

  if (sk === "opacity") {
    const raw =
      (token.modes[colorScheme] ?? token.modes.light ?? token.modes.any)
        ?.value ?? "1";
    const alpha = Math.max(0, Math.min(1, Number(raw) || 0));
    return (
      <div className={p.shapeStage}>
        <div className={`${p.opacityChip} ${p.checker}`}>
          <div className={p.opacityFill} style={{ opacity: alpha }}>
            {Math.round(alpha * 100)}%
          </div>
        </div>
        <span className={s.tag}>Alpha {raw}</span>
      </div>
    );
  }

  if (sk === "dimension") {
    const raw = (token.modes.desktop ?? token.modes.any)?.value ?? "";
    const px = pxOf(raw);
    if (px !== undefined) {
      const width = Math.max(4, Math.min(160, Math.round(Math.abs(px))));
      return (
        <div className={p.shapeStage}>
          <span className={p.dimBar} style={{ inlineSize: `${width}px` }} />
          <span className={s.mono}>{raw}</span>
        </div>
      );
    }
  }

  return null;
}

let lastCopyMessage = "";

export function TokenQuickPopover({
  request,
  colorScheme,
  navigate,
  onClose,
}: Props) {
  const liveTokens = useLoaded(loadTokens);
  const liveMatch = useMemo(
    () => liveTokens?.find((t) => t.name === request.tokenName) ?? null,
    [liveTokens, request.tokenName],
  );
  const needDeprecated = Boolean(liveTokens && !liveMatch);
  const deprecatedTokens = useLoaded(loadDeprecatedTokens, needDeprecated);
  const usage = useLoaded(loadUsage);

  const [copyFeedback, setCopyFeedback] = useState<{
    token: string;
    text: string;
  }>({ token: "", text: "" });
  const copyTimerRef = useRef<number | undefined>(undefined);
  const copyStatus =
    copyFeedback.token === request.tokenName ? copyFeedback.text : "";

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== undefined)
        window.clearTimeout(copyTimerRef.current);
    };
  }, [request.anchor, request.tokenName]);

  const token = useMemo(
    () =>
      liveMatch ??
      deprecatedTokens?.find((t) => t.name === request.tokenName) ??
      null,
    [liveMatch, deprecatedTokens, request.tokenName],
  );
  const stillLoading = !liveTokens || (needDeprecated && !deprecatedTokens);
  const counts = useMemo(
    () => tokenUsageCounts(usage, request.tokenName),
    [usage, request.tokenName],
  );

  const copyText = async (text: string, label: string) => {
    if (copyTimerRef.current !== undefined)
      window.clearTimeout(copyTimerRef.current);
    let message = `Copied ${label}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      message = "Copy failed";
    }
    // VoiceOver skips identical consecutive status messages even if cleared in between.
    if (message === lastCopyMessage) message += "\u00A0";
    lastCopyMessage = message;
    const targetToken = request.tokenName;
    setCopyFeedback({ token: targetToken, text: message });
    copyTimerRef.current = window.setTimeout(() => {
      setCopyFeedback((current) =>
        current.token === targetToken
          ? { token: targetToken, text: "" }
          : current,
      );
    }, 2000);
  };

  const handleCommit = () => {
    if (request.onCommit) {
      request.onCommit();
      return;
    }
    onClose("programmatic");
    if (token) {
      navigate(tokenOpenLocation(token));
    } else {
      navigate({ scene: "tokens", token: request.tokenName });
    }
  };

  const modeKey = token ? primaryMode(token, colorScheme) : undefined;
  const activeMode = token && modeKey ? token.modes[modeKey] : undefined;
  const chain = activeMode?.chain ?? [];
  const primaryValue = activeMode ? (activeMode.hex ?? activeMode.value) : "";
  const commitLabel = request.commitLabel ?? "Open in Tokens";

  const badges = token ? (
    <div className={p.badges}>
      <swc-badge size="s" variant="neutral" subtle>
        {TIER_LABEL[token.tier]}
      </swc-badge>
      {token.private ? (
        <swc-badge size="s" variant="neutral" subtle>
          Internal
        </swc-badge>
      ) : null}
      {token.deprecated ? (
        <swc-badge size="s" variant="notice" subtle>
          Deprecated
        </swc-badge>
      ) : null}
    </div>
  ) : null;

  const body = stillLoading ? (
    <div className={p.loading}>
      <swc-progress-circle size="s" label="Loading token" />
    </div>
  ) : !token ? (
    <>
      <p className={s.note}>This token is not in the current snapshot.</p>
      <div className={p.copyRow}>
        <swc-action-button
          size="s"
          onClick={() => void copyText(request.tokenName, "name")}
        >
          Copy name
        </swc-action-button>
      </div>
      <span className={p.status} role="status" aria-live="polite">
        {copyStatus}
      </span>
    </>
  ) : (
    <>
      <div className={p.preview}>
        <CompactPreview
          token={token}
          colorScheme={colorScheme}
          liveTokens={liveTokens}
        />
      </div>
      {token.kind !== "color" ? (
        <ul className={p.modes}>
          {modesOf(token).map((mode) => {
            const mv = token.modes[mode];
            if (!mv) return null;
            return (
              <li key={mode} className={p.modeRow}>
                <span className={p.modeLabel}>{MODE_LABEL[mode]}</span>
                <span className={s.mono}>{compactModeLabel(mv)}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {chain.length > 0 ? (
        <p className={p.chain}>{[token.name, ...chain].join(" › ")}</p>
      ) : null}
      <p className={p.usage}>
        Used by {formatCount(counts.components, "component")} · Referenced by{" "}
        {formatCount(counts.tokens, "token")}
      </p>
      <div className={p.copyRow}>
        {token.swcVar ? (
          <swc-action-button
            size="s"
            onClick={() => void copyText(`var(--swc-${token.name})`, "CSS var")}
          >
            Copy CSS var
          </swc-action-button>
        ) : null}
        <swc-action-button
          size="s"
          onClick={() => void copyText(token.name, "name")}
        >
          Copy name
        </swc-action-button>
        {primaryValue ? (
          <swc-action-button
            size="s"
            onClick={() => void copyText(primaryValue, "value")}
          >
            Copy value
          </swc-action-button>
        ) : null}
      </div>
      <span className={p.status} role="status" aria-live="polite">
        {copyStatus}
      </span>
    </>
  );

  return (
    <ResponsivePopover
      anchor={request.anchor}
      anchorKey={request.tokenName}
      accessibleLabel={request.tokenName}
      placement="bottom"
      popoverClassName={p.popover}
      modalTitle={request.tokenName}
      modalTitleClassName={s.mono}
      modalHeaderMeta={badges}
      modalWidth="min(32rem, calc(100vw - var(--swc-spacing-400)))"
      modalDataAttrs={{ "data-site-token-popover": request.tokenName }}
      modalFooter={
        <swc-button
          variant="secondary"
          fill-style="outline"
          size="s"
          onClick={handleCommit}
        >
          {commitLabel}
        </swc-button>
      }
      onClose={onClose}
      renderModalContent={() => <div className={p.contentInModal}>{body}</div>}
      renderPopoverContent={() => (
        <div className={p.content} data-site-token-popover={request.tokenName}>
          <div className={p.header}>
            <p className={`${p.title} ${s.mono}`}>{request.tokenName}</p>
            {badges}
          </div>
          {body}
          <div className={p.footer}>
            <swc-button
              variant="secondary"
              fill-style="outline"
              size="s"
              onClick={handleCommit}
            >
              {commitLabel}
            </swc-button>
          </div>
        </div>
      )}
    />
  );
}
