// Copyright 2026 Adobe. All rights reserved.
// Parts in the Specs view: hovering the drawing reveals each anatomy part's
// outline, a list below names every part, and the hovered or pinned part's
// description shows under the list.
import { ToggleButton, ToggleButtonGroup } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import type { ComponentRecord } from "../../features/components/model";
import { partBoxes } from "./componentPageData";
import type { PlaygroundRender } from "./useComponentPlayground";
import "./ComponentPlaygroundParts.css";

const detailStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  marginY: 0,
});
const listStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 8,
});
const listHeadingStyles = style({ font: "title-sm", marginY: 0 });

/**
 * Every anatomy part as a toggle button: hovering one outlines it on the
 * drawing, and picking one pins it.
 */
export function PartList({
  component,
  pinned,
  onHover,
  onPin,
}: {
  component: ComponentRecord;
  pinned?: string;
  onHover: (part?: string) => void;
  onPin: (part?: string) => void;
}) {
  const parts = (component.declaration.anatomy ?? []).map(
    (entry) => entry.name,
  );
  if (!parts.length) return null;
  const name = component.declaration.displayName;
  // S2 toggle buttons take no hover handlers, so read the part off the
  // button under the pointer or focus; each button's text is its part name.
  const partAt = (target: EventTarget) => {
    const label = (target as Element).closest?.("button")?.textContent;
    return label && parts.includes(label) ? label : undefined;
  };
  return (
    <div className={listStyles}>
      <h3 className={listHeadingStyles}>Parts</h3>
      <div
        onMouseOver={(event) => onHover(partAt(event.target))}
        onMouseLeave={() => onHover(undefined)}
        onFocus={(event) => onHover(partAt(event.target))}
        onBlur={() => onHover(undefined)}
      >
        <ToggleButtonGroup
          aria-label={`${name} parts`}
          size="S"
          selectionMode="single"
          selectedKeys={pinned ? [pinned] : []}
          onSelectionChange={(keys) => onPin([...keys].map(String)[0])}
          UNSAFE_style={{ flexWrap: "wrap" }}
        >
          {parts.map((part) => (
            <ToggleButton key={part} id={part}>
              {part}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </div>
    </div>
  );
}

/** Part outlines over the drawing; `lit` parts are highlighted. */
export function PartOverlay({
  main,
  lit,
  onHover,
  onPin,
}: {
  main: PlaygroundRender;
  lit: ReadonlySet<string>;
  onHover: (part?: string) => void;
  onPin: (part: string) => void;
}) {
  return (
    <div className="componentParts">
      {partBoxes(main.nodes).map((box, index) => (
        <button
          key={index}
          type="button"
          className="componentPart"
          aria-label={`Show ${box.part}`}
          data-lit={lit.has(box.part) || undefined}
          style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
          onMouseEnter={() => onHover(box.part)}
          onMouseLeave={() => onHover(undefined)}
          onFocus={() => onHover(box.part)}
          onBlur={() => onHover(undefined)}
          onClick={() => onPin(box.part)}
        >
          <span className="componentPartTag">{box.part}</span>
        </button>
      ))}
    </div>
  );
}

/** The part's name and description, when it has one. */
export function PartDetail({
  component,
  part,
}: {
  component: ComponentRecord;
  part?: string;
}) {
  const description = component.declaration.anatomy?.find(
    (entry) => entry.name === part,
  )?.description;
  return (
    <p className={`${detailStyles} componentPartDetail`} aria-live="polite">
      {part && description && (
        <>
          <strong>{part}</strong> {description}
        </>
      )}
    </p>
  );
}
