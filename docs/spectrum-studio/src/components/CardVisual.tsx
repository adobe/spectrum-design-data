// Copyright 2026 Adobe. All rights reserved.
import type { CSSProperties, ReactNode } from "react";
import Add from "@react-spectrum/s2/icons/Add";
import Chat from "@react-spectrum/s2/icons/Chat";
import CheckmarkCircle from "@react-spectrum/s2/icons/CheckmarkCircle";
import Copy from "@react-spectrum/s2/icons/Copy";
import Crop from "@react-spectrum/s2/icons/Crop";
import FileText from "@react-spectrum/s2/icons/FileText";
import Folder from "@react-spectrum/s2/icons/Folder";
import Heart from "@react-spectrum/s2/icons/Heart";
import Image from "@react-spectrum/s2/icons/Image";
import Lock from "@react-spectrum/s2/icons/Lock";
import MagicWand from "@react-spectrum/s2/icons/MagicWand";
import Search from "@react-spectrum/s2/icons/Search";
import Settings from "@react-spectrum/s2/icons/Settings";
import Star from "@react-spectrum/s2/icons/Star";
import Text from "@react-spectrum/s2/icons/Text";
import { ValuePreview } from "./value-preview/ValuePreview";
import type {
  CardVisual as CardVisualModel,
  CardVisualEntry,
  CardVisualLayout,
} from "../features/authoringCardVisuals";
import "./CardVisual.css";

const ICONS = [
  Search,
  Folder,
  Image,
  FileText,
  Chat,
  Crop,
  Settings,
  MagicWand,
  Text,
  Heart,
  Lock,
  CheckmarkCircle,
  Star,
  Copy,
  Add,
];

/** Grows a shape from `min` to `min + range` pixels by the entry's ratio. */
function scaled(entry: CardVisualEntry, min: number, range: number) {
  return Math.round(min + (entry.ratio ?? 0.5) * range);
}

function previewNumber(entry: CardVisualEntry) {
  if (entry.preview.kind === "unavailable") return 0;
  const value = Number.parseFloat(String(entry.preview.value));
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function Shape({
  entry,
  index,
  layout,
}: {
  entry: CardVisualEntry;
  index: number;
  layout: CardVisualLayout;
}): ReactNode {
  const emphasized = entry.emphasized || undefined;
  if (layout === "squares") {
    const size = scaled(entry, 8, 56);
    return (
      <span
        className="cardVisualSquare"
        data-emphasized={emphasized}
        style={{ width: size, height: size }}
      />
    );
  }
  if (layout === "corners")
    return (
      <span
        className="cardVisualCorner"
        data-emphasized={emphasized}
        style={{ borderRadius: Math.min(20, previewNumber(entry)) }}
      />
    );
  if (layout === "specimens")
    return (
      <ValuePreview
        preview={entry.preview}
        appearance={{
          ...entry.appearance,
          ...(entry.ratio !== undefined && {
            fontSize: scaled(entry, 14, 18),
          }),
        }}
        compact
      />
    );
  if (layout === "icons") {
    const Icon = ICONS[index % ICONS.length];
    const size = Math.min(28, Math.max(16, previewNumber(entry) || 20));
    return (
      <ValuePreview
        preview={entry.preview}
        appearance={{ ...entry.appearance, width: size, height: size }}
        icon={<Icon />}
        compact
      />
    );
  }
  return (
    <ValuePreview
      preview={entry.preview}
      appearance={entry.appearance}
      compact
    />
  );
}

/** Draws a landing-page card picture from the shared card visual model. */
export function CardVisual({
  visual,
  fallback,
  style,
}: {
  visual: CardVisualModel;
  /** Shown when there are no values to draw. */
  fallback?: ReactNode;
  style?: CSSProperties;
}) {
  if (visual.status === "empty")
    return (
      <div className="cardVisual cardVisual-empty" style={style}>
        {fallback}
      </div>
    );
  if (visual.status === "unavailable")
    return (
      <div className="cardVisual cardVisual-unavailable" style={style}>
        <ValuePreview
          label="Preview"
          preview={{ kind: "unavailable", message: visual.message }}
        />
      </div>
    );
  return (
    <div
      className={`cardVisual cardVisual-${visual.layout}`}
      data-layout={visual.layout}
      style={style}
    >
      <div
        className="cardVisualItems"
        data-grid={visual.columns ? true : undefined}
        style={
          visual.columns
            ? { gridTemplateColumns: `repeat(${visual.columns}, auto)` }
            : undefined
        }
        aria-hidden="true"
      >
        {visual.items.map((entry, index) =>
          visual.layout === "bars" ? (
            <span
              key={entry.id}
              className="cardVisualBar"
              data-emphasized={entry.emphasized || undefined}
              style={{ height: `${Math.max(8, (entry.ratio ?? 0.5) * 100)}%` }}
            />
          ) : (
            <span key={entry.id} className="cardVisualEntry">
              <Shape entry={entry} index={index} layout={visual.layout} />
            </span>
          ),
        )}
      </div>
      {visual.unavailable.length > 0 && (
        <span className="cardVisualNote" title={visual.unavailable.join(" ")}>
          {visual.unavailable.length === 1
            ? "1 value is unavailable"
            : `${visual.unavailable.length} values are unavailable`}
        </span>
      )}
    </div>
  );
}
