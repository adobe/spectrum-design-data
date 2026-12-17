// Copyright 2026 Adobe. All rights reserved.
// Dismissible starter guide teaching Spectrum's token tiers and decision rule with live examples.
import { useMemo } from "react";
import type { ColorScheme } from "../types";
import { useOverlays } from "../overlays/OverlayContext";
import s from "../site.module.css";
import type { TokenEntry } from "../types";
import { Cell } from "./Sheet";
import p from "./TokenPrimer.module.css";
import { oneOf, usePersisted } from "./usePersisted";

interface PrimerProps {
  tokens?: readonly TokenEntry[];
  colorScheme?: ColorScheme;
  onPickToken: (name: string, includePrivate?: boolean) => void;
}

const PRESETS = [
  { label: "Button hover color", token: "accent-background-color-hover" },
  { label: "Page surface layers", token: "background-layer-2-color" },
  { label: "Standard control height", token: "base-height-medium" },
  { label: "Elevated card shadow", token: "drop-shadow-elevated" },
] as const;

export function TokenPrimer({
  tokens,
  colorScheme = "light",
  onPickToken,
}: PrimerProps) {
  const { openComponentPreview } = useOverlays();
  const [state, setState] = usePersisted<"open" | "hidden">(
    "tokens-primer",
    "open",
    oneOf<"open" | "hidden">(["open", "hidden"]),
  );

  const swatches = useMemo(() => {
    const colorOf = (name: string) => {
      const entry = tokens?.find((t) => t.name === name);
      return (
        entry?.modes[colorScheme]?.value ??
        entry?.modes.light?.value ??
        "var(--swc-accent-background-color-hover)"
      );
    };
    return {
      alias: colorOf("accent-background-color-hover"),
      semantic: colorOf("accent-color-1000"),
      palette: colorOf("blue-1000"),
    };
  }, [tokens, colorScheme]);

  if (state === "hidden") {
    return (
      <Cell
        className={p.primer}
        as="section"
        label="How Spectrum tokens work"
        order={0}
      >
        <div className={p.collapsed} data-site-primer="hidden">
          <p className={p.collapsedText}>
            New to design tokens? Learn how palette, semantic, and alias tokens
            fit together in 30 seconds.
          </p>
          <swc-button
            size="s"
            variant="secondary"
            fill-style="outline"
            onClick={() => setState("open")}
          >
            Show guide
          </swc-button>
        </div>
      </Cell>
    );
  }

  return (
    <Cell
      className={p.primer}
      as="section"
      label="How Spectrum tokens work"
      order={0}
    >
      <div className={p.open} data-site-primer="open">
        <div className={p.head}>
          <h2 className={p.title}>How Spectrum tokens work</h2>
          <swc-button
            size="s"
            variant="secondary"
            fill-style="outline"
            onClick={() => setState("hidden")}
          >
            Hide guide
          </swc-button>
        </div>
        <p className={p.lead}>
          A design token is one named decision (a color, spacing, corner radius,
          or text size) that adapts automatically when users switch between
          light and dark themes or desktop and mobile layouts. Click any step
          below to inspect it.
        </p>
        <ul className={p.chain}>
          <li>
            <button
              type="button"
              className={p.step}
              onClick={() =>
                openComponentPreview({
                  componentName: "button",
                  part: "container",
                  hotToken: "accent-background-color-hover",
                  contextNote:
                    "Spectrum components consume UI alias tokens like accent-background-color-hover so light and dark themes adapt automatically.",
                })
              }
            >
              <span className={p.stepNum}>Component blueprint</span>
              <span className={p.stepName}>Button › container</span>
              <span className={p.stepNote}>
                Start with Spectrum components first; reach for semantic and
                alias tokens for custom UI.
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={p.step}
              onClick={() => onPickToken("accent-background-color-hover")}
            >
              <span className={p.stepNum}>UI alias (recommended)</span>
              <span className={p.stepName}>
                <span
                  className={s.swatch}
                  style={{ background: swatches.alias }}
                  aria-hidden="true"
                />
                accent-background-color-hover
              </span>
              <span className={p.stepNote}>
                Says where and when to apply it. Switches automatically between
                light and dark themes.
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={p.step}
              onClick={() => onPickToken("accent-color-1000")}
            >
              <span className={p.stepNum}>Semantic meaning</span>
              <span className={p.stepName}>
                <span
                  className={s.swatch}
                  style={{ background: swatches.semantic }}
                  aria-hidden="true"
                />
                accent-color-1000
              </span>
              <span className={p.stepNote}>
                Gives that color a role ("accent") so brand or theme updates
                happen in one place.
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={p.step}
              onClick={() => onPickToken("blue-1000", true)}
            >
              <span className={p.stepNum}>Raw palette (internal)</span>
              <span className={p.stepName}>
                <span
                  className={s.swatch}
                  style={{ background: swatches.palette }}
                  aria-hidden="true"
                />
                blue-1000
              </span>
              <span className={p.stepNote}>
                Defines the raw blue swatch. Avoid using private palette steps
                directly in product UI.
              </span>
            </button>
          </li>
        </ul>
        <div className={p.footer}>
          <ul className={p.rules}>
            <li>
              <strong>Rule 1:</strong> Use Spectrum components first.
            </li>
            <li>
              <strong>Rule 2:</strong> Pick semantic or alias tokens next.
            </li>
            <li>
              <strong>Rule 3:</strong> Avoid internal palette steps unless no
              semantic token fits.
            </li>
          </ul>
          <div className={p.examples}>
            <span className={p.examplesLabel}>Try an example:</span>
            {PRESETS.map((preset) => (
              <swc-action-button
                key={preset.token}
                size="s"
                onClick={() => onPickToken(preset.token)}
              >
                {preset.label}
              </swc-action-button>
            ))}
          </div>
        </div>
      </div>
    </Cell>
  );
}
