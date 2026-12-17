// Copyright 2026 Adobe. All rights reserved.
// Keyboard shortcut hint adapted from Adobe-Prototype/spectrum-sdk Shortcut.tsx.
// Splits key chords into balanced tonal keycap chips using the UI typeface so modifier glyphs
// and letters align visually across macOS, Windows, and Linux.
import { Fragment } from "react";
import k from "./Shortcut.module.css";

export type ShortcutVariant = "plain" | "subtle" | "keycap";
export type ShortcutSize = "S" | "M" | "L";
export type ShortcutDisplay = "split" | "compact";
export type ShortcutPlatform = "mac" | "other";

interface ShortcutProps {
  keys: string;
  variant?: ShortcutVariant;
  size?: ShortcutSize;
  display?: ShortcutDisplay;
  platform?: ShortcutPlatform;
}

const detectedPlatform: ShortcutPlatform =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
    ? "mac"
    : "other";

const MAC_GLYPHS: Record<string, string> = {
  mod: "⌘",
  meta: "⌘",
  cmd: "⌘",
  ctrl: "⌃",
  control: "⌃",
  alt: "⌥",
  option: "⌥",
  shift: "⇧",
  enter: "↩",
  return: "↩",
  esc: "Esc",
  escape: "Esc",
  backspace: "⌫",
  tab: "Tab",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

const OTHER_GLYPHS: Record<string, string> = {
  mod: "Ctrl",
  meta: "Win",
  cmd: "Ctrl",
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
  enter: "Enter",
  return: "Enter",
  esc: "Esc",
  escape: "Esc",
  backspace: "Backspace",
  tab: "Tab",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
};

function formatGlyph(token: string, platform: ShortcutPlatform) {
  const lower = token.toLowerCase();
  const table = platform === "mac" ? MAC_GLYPHS : OTHER_GLYPHS;
  if (table[lower]) return table[lower];
  return token.length === 1 ? token.toUpperCase() : token;
}

function parseSteps(spec: string, platform: ShortcutPlatform) {
  return spec
    .split(">")
    .map((step) =>
      step
        .trim()
        .split("+")
        .map((raw) => raw.trim())
        .filter(Boolean)
        .map((token) => ({ token, glyph: formatGlyph(token, platform) })),
    )
    .filter((parts) => parts.length > 0);
}

export function Shortcut({
  keys,
  variant = "subtle",
  size = "M",
  display,
  platform = detectedPlatform,
}: ShortcutProps) {
  const steps = parseSteps(keys, platform);
  if (steps.length === 0) return null;

  const resolvedDisplay: ShortcutDisplay =
    display ?? (variant === "plain" ? "compact" : "split");
  const isKeycap = variant === "keycap";
  const showCompact = resolvedDisplay === "compact" && !isKeycap;
  const compactText = steps
    .map((parts) =>
      parts.map((p) => p.glyph).join(platform === "mac" ? "" : "+"),
    )
    .join(" then ");

  return (
    <span
      className={k.root}
      data-variant={variant}
      data-size={size}
      data-site-shortcut=""
      aria-hidden="true"
      translate="no"
      dir="ltr"
    >
      {showCompact ? (
        <kbd className={k.cap}>{compactText}</kbd>
      ) : (
        steps.map((parts, stepIdx) => (
          <Fragment key={stepIdx}>
            {stepIdx > 0 ? (
              <span className={k.sep} aria-hidden="true">
                then
              </span>
            ) : null}
            {parts.map((part, partIdx) => {
              const capKey = `${stepIdx}-${part.token}-${partIdx}`;
              if (isKeycap) {
                return (
                  <span key={capKey} className={k.well}>
                    <kbd className={k.cap}>{part.glyph}</kbd>
                  </span>
                );
              }
              return (
                <kbd key={capKey} className={k.cap}>
                  {part.glyph}
                </kbd>
              );
            })}
          </Fragment>
        ))
      )}
    </span>
  );
}
