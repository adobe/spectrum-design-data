// Copyright 2026 Adobe. All rights reserved.
import { Button } from "@react-spectrum/s2";
import {
  focusRing,
  style,
} from "@react-spectrum/s2/style" with { type: "macro" };
import { useState, type CSSProperties, type ReactNode } from "react";
import { Button as AriaButton, ToggleButton } from "react-aria-components";
import { FOUNDATION_PAGES } from "../../features/authoringPages";
import { termWords } from "../../features/taxonomy/termPresentation";
import { useFoundationCardPreviews } from "../../components/FoundationCardPreviews";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { jumpTo, rampAnchor } from "./anchors";
import { useUnpublishedFoundationIds } from "./published";

/** A system name shown as a name: words, each capitalized by CSS ("Illustrator Orange"). */
export function Term({ name }: { name: string }) {
  return <span className="fvTerm">{termWords(name)}</span>;
}

/** Copies a token name and confirms it in the button label. */
export function CopyNameButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <Button
      size="S"
      variant="secondary"
      fillStyle="outline"
      onPress={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("copied");
        } catch {
          setState("failed");
        }
      }}
    >
      {state === "copied"
        ? "Copied"
        : state === "failed"
          ? "Could not copy"
          : "Copy token name"}
    </Button>
  );
}

export function ViewDetailsButton({
  name,
  details,
}: {
  name: string;
  details: { find: (name: string) => unknown; open: (name: string) => void };
}) {
  if (!details.find(name)) return null;
  return (
    <Button
      size="S"
      variant="secondary"
      fillStyle="outline"
      onPress={() => details.open(name)}
    >
      View details
    </Button>
  );
}

const tokenLinkFocusStyles = style(focusRing());

/** Text that opens a token's details dialog; plain text when the token is not in the token set. */
export function TokenLink({
  name,
  details,
  label,
  children,
}: {
  name: string;
  details: {
    find: (name: string) => { name: string } | undefined;
    open: (name: string) => void;
  };
  /** Accessible name when the visible text is not the token name. */
  label?: string;
  children?: ReactNode;
}) {
  const token = details.find(name);
  // Show the token's published name, which can differ from the generator's name after a rename.
  const content = children ?? <TokenNameTag name={token?.name ?? name} />;
  if (!token) return <>{content}</>;
  return (
    <AriaButton
      className={(state) => `fvTokenLink ${tokenLinkFocusStyles(state)}`}
      aria-label={label}
      aria-haspopup="dialog"
      onPress={() => details.open(name)}
    >
      {content}
    </AriaButton>
  );
}

export function RampHead({ name, count }: { name: string; count: number }) {
  return (
    <div className="fvRampHead">
      <span className="fvRampName">
        <Term name={name} />
      </span>
      <span className="fvRampMeta">{`${count} ${count === 1 ? "step" : "steps"}`}</span>
    </div>
  );
}

/** A family summary that jumps to its ramp. */
export function FamilyChip({
  id,
  name,
  colors,
  background,
}: {
  id: string;
  name: string;
  colors: string[];
  background?: string;
}) {
  return (
    <button
      type="button"
      className="fvFamilyChip"
      onClick={() => jumpTo(rampAnchor(id))}
    >
      <div className="fvChipSwatch" style={{ background }}>
        {colors.map((color, index) => (
          <span key={index} style={{ background: color }} />
        ))}
      </div>
      <div className="fvChipName">
        <Term name={name} />
      </div>
    </button>
  );
}

/**
 * Opens and closes a detail bar by growing its height, which pushes the content below it.
 * While closing it keeps showing the last detail so the bar does not empty before it shrinks.
 */
export function DetailReveal({ children }: { children?: ReactNode }) {
  const open = Boolean(children);
  const [last, setLast] = useState<ReactNode>(children);
  if (open && children !== last) setLast(children);
  return (
    <div className="fvReveal" data-open={open || undefined} inert={!open}>
      <div className="fvRevealInner">{open ? children : last}</div>
    </div>
  );
}

export function RampStrip({
  count,
  columns,
  children,
}: {
  count: number;
  columns: number;
  children: ReactNode;
}) {
  return (
    <div
      className="fvRampStrip"
      style={{ "--fv-n": count, "--fv-cols": columns } as CSSProperties}
    >
      {children}
    </div>
  );
}

// Copies the selected ring of S2's ColorSwatchPicker items (a dark border with a light ring inside it).
const rampSwatchSelectedStyles = style({
  position: "absolute",
  pointerEvents: "none",
  inset: 0,
  boxSizing: "border-box",
  borderColor: "gray-900",
  borderStyle: "solid",
  borderWidth: 2,
  outlineColor: "gray-25",
  outlineStyle: "solid",
  outlineWidth: 2,
  outlineOffset: -4,
  forcedColorAdjust: "none",
  borderRadius: "inherit",
});
// The strip clips its swatches, so the S2 focus ring is drawn just inside the edge.
const rampSwatchFocusStyles = style({ ...focusRing(), outlineOffset: -2 });

/** A selectable ramp step, marked selected the way an S2 swatch picker marks its swatch. */
export function RampSwatch({
  isSelected,
  onChange,
  style: inline,
  title,
  checker,
  children,
}: {
  isSelected: boolean;
  onChange: (isSelected: boolean) => void;
  style: CSSProperties;
  title: string;
  checker?: boolean;
  children: ReactNode;
}) {
  return (
    // ToggleButton does not accept `title`, so a box-less wrapper carries the tooltip.
    <span className="fvSwatchCell" title={title}>
      <ToggleButton
        className={(state) => `fvSwatch ${rampSwatchFocusStyles(state)}`}
        style={inline}
        isSelected={isSelected}
        onChange={onChange}
        data-checker={checker || undefined}
      >
        {children}
        {isSelected && <div aria-hidden className={rampSwatchSelectedStyles} />}
      </ToggleButton>
    </span>
  );
}
export function RelatedPages({
  ids,
  onNavigate,
}: {
  ids: string[];
  onNavigate: (id: string) => void;
}) {
  const previews = useFoundationCardPreviews();
  const unpublished = useUnpublishedFoundationIds();
  return (
    <div className="fvRelated">
      {ids
        .filter((id) => !unpublished.has(id))
        .map((id) => {
          const page = FOUNDATION_PAGES.find((item) => item.id === id);
          return page ? (
            <button
              key={id}
              type="button"
              className="fvRelatedCard"
              onClick={() => onNavigate(id)}
            >
              <span className="fvRelatedPreview" aria-hidden="true">
                {previews.get(id)}
              </span>
              <span className="fvRelatedText">
                <span className="fvRelatedTitle">{page.label}</span>
                <span className="fvRelatedDescription">{page.description}</span>
              </span>
            </button>
          ) : null;
        })}
    </div>
  );
}
