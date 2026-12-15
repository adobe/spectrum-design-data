// Copyright 2026 Adobe. All rights reserved.
import { Button } from "@react-spectrum/s2";
import { useState, type CSSProperties, type ReactNode } from "react";
import { FOUNDATION_PAGES } from "../../features/authoringPages";
import { useFoundationCardPreviews } from "../../components/FoundationCardPreviews";
import { jumpTo, rampAnchor } from "./anchors";
import { useUnpublishedFoundationIds } from "./published";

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

export function RampHead({ name, count }: { name: string; count: number }) {
  return (
    <div className="fvRampHead">
      <span className="fvRampName">{name}</span>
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
      <div className="fvChipName">{name}</div>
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

/** Small horizontal versions of the linked foundations' landing cards. */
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
