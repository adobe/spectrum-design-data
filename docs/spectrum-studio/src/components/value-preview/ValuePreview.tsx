// Copyright 2026 Adobe. All rights reserved.
import type { CSSProperties, ReactNode } from "react";
import { useAtomValue } from "jotai";
import {
  valuePreviewPresentation,
  type PreviewTextOptions,
  type ValuePreviewDescriptor,
} from "../../features/tokens/valuePreview";
import { TextValuePreview } from "./TextValuePreview";
import { IconValuePreview } from "./IconValuePreview";
import {
  overCheckerboard,
  transparencyBackground,
} from "../transparencyBackground";
import { elementsSurfaceStyleAtom } from "../../state/view/elementsSurface";
import type { ElementsSurfaceStyle } from "../../features/color-system/previewSurface";
import "./ValuePreview.css";

export interface ValuePreviewProps extends PreviewTextOptions {
  appearance?: CSSProperties;
  preview: ValuePreviewDescriptor;
  label?: string;
  large?: boolean;
  icon?: ReactNode;
  fillSurface?: boolean;
  children?: ReactNode;
  opacitySurface?: ElementsSurfaceStyle;
  compact?: boolean;
  sampleText?: string;
}

/** Checkerboard colors from the authored elements surface, or a local override. */
function useCheckerboardColors(localSurface?: ElementsSurfaceStyle) {
  const authoredSurface = useAtomValue(elementsSurfaceStyleAtom);
  const surface = localSurface ?? authoredSurface;
  return {
    surface,
    colors: {
      "--checkerboard-theme-base": surface["--checkerboard-base"],
      "--checkerboard-theme-alternate": surface["--checkerboard-alternate"],
      ...(localSurface && {
        "--checkerboard-base": localSurface["--checkerboard-base"],
        "--checkerboard-alternate": localSurface["--checkerboard-alternate"],
      }),
    },
  };
}

function OpacityShape({
  value,
  surface: localSurface,
}: {
  value: number;
  surface?: ElementsSurfaceStyle;
}) {
  const { surface, colors } = useCheckerboardColors(localSurface);
  return (
    <span
      aria-hidden="true"
      className="valuePreviewShape valuePreviewShape-opacity"
      style={{
        ...colors,
        ...transparencyBackground(
          localSurface
            ? localSurface["--elements-preview-foreground"]
            : `var(--elements-preview-foreground, ${surface["--elements-preview-foreground"]})`,
          value,
        ),
      }}
    />
  );
}

/** A color drawn over the opacity checkerboard, so alpha values preview accurately. */
function ColorShape({
  color,
  surface,
  edge,
}: {
  color: string;
  surface?: ElementsSurfaceStyle;
  edge?: CSSProperties["boxShadow"];
}) {
  const { colors } = useCheckerboardColors(surface);
  return (
    <span
      aria-hidden="true"
      className="valuePreviewShape valuePreviewShape-color"
      style={{
        ...colors,
        ...overCheckerboard(`linear-gradient(${color}, ${color})`),
        boxShadow: edge,
      }}
    />
  );
}

export function ValuePreview({
  preview,
  label,
  large = false,
  icon,
  fillSurface = false,
  children,
  opacitySurface,
  compact = false,
  appearance,
  sampleText,
  ...textOptions
}: ValuePreviewProps) {
  const presentation = valuePreviewPresentation(preview, textOptions);
  const styles =
    presentation.status !== "ready"
      ? undefined
      : { ...presentation.styles, ...appearance };
  let error =
    presentation.status === "unavailable" ? presentation.message : undefined;
  if (presentation.status === "ready" && typeof CSS !== "undefined") {
    for (const [property, value] of Object.entries(styles ?? {})) {
      if (
        typeof value === "string" &&
        !CSS.supports(
          property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
          value,
        )
      ) {
        error = `The browser cannot preview this ${property.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)} value.`;
      }
    }
  }
  const kind = preview.kind;
  const isText = [
    "text-color",
    "font-size",
    "font-weight",
    "font-family",
    "line-height",
  ].includes(kind);
  const isIcon = kind === "icon-color" || kind === "icon-size";
  return (
    <span
      className={`valuePreview${large ? " valuePreviewLarge" : ""}${compact ? " valuePreviewCompact" : ""}${fillSurface ? " valuePreviewFillSurface" : ""}${sampleText !== undefined ? " valuePreviewSampleText" : ""}`}
      data-value-preview={kind}
      data-preview-unavailable={error ? true : undefined}
      role={label ? (children ? "group" : "img") : undefined}
      aria-label={label ? `${label}${error ? `: ${error}` : ""}` : undefined}
      aria-hidden={!label && !error && !children ? true : undefined}
      title={error ?? label}
    >
      {error ? (
        <span
          className="valuePreviewUnavailable"
          role={label ? undefined : "img"}
          aria-label={label ? undefined : error}
        >
          Unavailable
        </span>
      ) : isText ? (
        <TextValuePreview
          {...textOptions}
          sampleText={sampleText}
          style={styles}
        />
      ) : isIcon ? (
        <IconValuePreview icon={icon} style={styles} />
      ) : preview.kind === "opacity" ? (
        <OpacityShape value={Number(preview.value)} surface={opacitySurface} />
      ) : kind === "color" && typeof styles?.backgroundColor === "string" ? (
        <ColorShape
          color={styles.backgroundColor}
          surface={opacitySurface}
          edge={styles.boxShadow}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`valuePreviewShape valuePreviewShape-${kind}`}
          style={styles}
        />
      )}
      {children}
    </span>
  );
}
