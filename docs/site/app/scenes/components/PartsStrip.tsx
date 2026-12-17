// Copyright 2026 Adobe. All rights reserved.
import { useState } from "react";
import { InfoTip } from "../../components/InfoTip";
import s from "../../site.module.css";
import type { ComponentInfo } from "../../types";
import { stateLabel } from "../../utils/componentOptions";
import c from "../ComponentsScene.module.css";

const PARTS_COLLAPSE_THRESHOLD = 8;

export function PartsStrip({
  ref,
  component,
  drawn,
  selectedPart,
  hoverPart,
  onHover,
  onPick,
}: {
  ref?: React.RefObject<HTMLDivElement | null>;
  component: ComponentInfo;
  drawn?: Set<string>;
  selectedPart?: string;
  hoverPart?: string;
  onHover: (part: string | undefined) => void;
  onPick: (part: string | undefined) => void;
}) {
  const [showAllAbsent, setShowAllAbsent] = useState(false);
  const indexed = component.anatomy.map((part, i) => ({
    part,
    num: i + 1,
    shown: drawn ? drawn.has(part.name) : true,
  }));
  const shouldFoldAbsent = Boolean(
    drawn && indexed.length > PARTS_COLLAPSE_THRESHOLD,
  );
  const hiddenCount =
    shouldFoldAbsent && !showAllAbsent
      ? indexed.filter((item) => !item.shown).length
      : 0;
  const visible =
    shouldFoldAbsent && !showAllAbsent
      ? indexed.filter((item) => item.shown)
      : indexed;

  const activeName = hoverPart ?? selectedPart;
  const activeEntry = activeName
    ? indexed.find((item) => item.part.name === activeName)
    : undefined;

  return (
    <div ref={ref} className={c.partsLegend} data-site-parts="">
      <div className={c.partsHead}>
        <h2 className={c.legendTitle}>
          Parts
          <InfoTip id="component.anatomy" label="Parts" />
          <span className={s.count}>{indexed.length}</span>
        </h2>
        {shouldFoldAbsent && (hiddenCount > 0 || showAllAbsent) ? (
          <swc-action-button
            size="s"
            quiet
            onClick={() => setShowAllAbsent((prev) => !prev)}
          >
            {showAllAbsent ? "Hide undrawn" : `+${hiddenCount} not drawn`}
          </swc-action-button>
        ) : null}
      </div>
      <ol className={c.partsStrip}>
        {visible.map(({ part, num, shown }) => {
          const isSelected = part.name === selectedPart;
          return (
            <li key={part.name}>
              <button
                type="button"
                className={`${c.partChip} ${shown ? "" : c.partChipAbsent}`}
                aria-pressed={isSelected}
                title={part.description}
                onPointerEnter={() => onHover(part.name)}
                onPointerLeave={() => onHover(undefined)}
                onFocus={() => onHover(part.name)}
                onBlur={() => onHover(undefined)}
                onClick={() => onPick(isSelected ? undefined : part.name)}
              >
                <span className={c.partNum} aria-hidden="true">
                  {num}
                </span>
                <span className={s.mono}>{part.name}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className={c.partCaption} data-site-part-caption="">
        {activeEntry ? (
          <>
            <strong className={s.mono}>{activeEntry.part.name}</strong>{" "}
            {activeEntry.part.description}
            {drawn && !activeEntry.shown ? (
              <span className={s.tag}>
                {" "}
                {activeEntry.part.presentIn
                  ? `Only in ${activeEntry.part.presentIn.map(stateLabel).join(", ").toLowerCase()}`
                  : "Not in this drawing"}
              </span>
            ) : null}
          </>
        ) : (
          "Hover a part to inspect it, or click to filter tokens."
        )}
      </p>
    </div>
  );
}
