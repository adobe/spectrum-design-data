// Copyright 2026 Adobe. All rights reserved.
import { useMemo, useState } from "react";
import { loadComponents, loadTokens, useLoaded } from "../../data";
import {
  ResponsivePopover,
  type PopoverCloseSource,
} from "../../overlays/ResponsivePopover";
import s from "../../site.module.css";
import {
  matchingComponentsForTerm,
  matchingTokensForTerm,
} from "../../search/preview";
import type { VocabularyTerm } from "../../types";
import { compactModeLabel } from "../../utils/tokens";
import v from "../VocabularyScene.module.css";

const PEEK_CAP = 12;

export interface ActivePeek {
  term: VocabularyTerm;
  anchor: { getBoundingClientRect: () => DOMRect };
  triggerEl: HTMLButtonElement;
}

export function UsedByPopover({
  active,
  onClose,
  onPickComponent,
  onPickToken,
}: {
  active: ActivePeek;
  onClose: (source?: PopoverCloseSource) => void;
  onPickComponent: (componentName: string) => void;
  onPickToken: (tokenName: string) => void;
}) {
  const allComponents = useLoaded(loadComponents);
  const allTokens = useLoaded(loadTokens);
  const [showAllComponents, setShowAllComponents] = useState(false);
  const [showAllTokens, setShowAllTokens] = useState(false);

  const components = useMemo(
    () =>
      allComponents
        ? matchingComponentsForTerm(active.term.id, allComponents)
        : null,
    [allComponents, active.term.id],
  );
  const tokens = useMemo(
    () => (allTokens ? matchingTokensForTerm(active.term.id, allTokens) : null),
    [allTokens, active.term.id],
  );
  const shownComponents = components
    ? showAllComponents
      ? components
      : components.slice(0, PEEK_CAP)
    : [];
  const shownTokens = tokens
    ? showAllTokens
      ? tokens
      : tokens.slice(0, PEEK_CAP)
    : [];
  const title = `Used by ${active.term.label ?? active.term.id}`;

  const sections =
    !components || !tokens ? (
      <div className={s.loading}>
        <swc-progress-circle size="s" label="Loading matches" />
      </div>
    ) : (
      <>
        <section className={v.peekSection} aria-label="Matching components">
          <h3 className={v.peekSectionTitle}>
            <span>Components</span>
            <span className={s.tag}>
              {components.length.toLocaleString("en-US")}
            </span>
          </h3>
          {components.length > 0 ? (
            <>
              <ul className={v.peekList}>
                {shownComponents.map((component) => (
                  <li key={component.name}>
                    <button
                      type="button"
                      className={v.peekChip}
                      onClick={() => onPickComponent(component.name)}
                    >
                      <span className={v.peekChipName}>
                        {component.displayName}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {components.length > PEEK_CAP ? (
                <button
                  type="button"
                  className={`${s.textButton} ${v.peekToggle}`}
                  onClick={() => setShowAllComponents((prev) => !prev)}
                  aria-expanded={showAllComponents}
                >
                  {showAllComponents
                    ? `Show first ${PEEK_CAP}`
                    : `Show all ${components.length.toLocaleString("en-US")}`}
                </button>
              ) : null}
            </>
          ) : (
            <p className={s.note}>
              No live component declaration references this term.
            </p>
          )}
        </section>

        <section className={v.peekSection} aria-label="Matching tokens">
          <h3 className={v.peekSectionTitle}>
            <span>Tokens</span>
            <span className={s.tag}>
              {tokens.length.toLocaleString("en-US")}
            </span>
          </h3>
          {tokens.length > 0 ? (
            <>
              <ul className={v.peekList}>
                {shownTokens.map((token) => {
                  const mode =
                    token.modes.light ?? token.modes.desktop ?? token.modes.any;
                  return (
                    <li key={token.name}>
                      <button
                        type="button"
                        className={v.peekChip}
                        onClick={() => onPickToken(token.name)}
                      >
                        {mode?.hex ? (
                          <span
                            className={`${s.swatch} ${v.peekSwatch}`}
                            style={{ background: mode.value }}
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className={`${v.peekChipName} ${s.mono}`}>
                          {token.name}
                        </span>
                        {mode ? (
                          <span className={v.peekChipValue}>
                            {compactModeLabel(mode, "hex")}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {tokens.length > PEEK_CAP ? (
                <button
                  type="button"
                  className={`${s.textButton} ${v.peekToggle}`}
                  onClick={() => setShowAllTokens((prev) => !prev)}
                  aria-expanded={showAllTokens}
                >
                  {showAllTokens
                    ? `Show first ${PEEK_CAP}`
                    : `Show all ${tokens.length.toLocaleString("en-US")}`}
                </button>
              ) : null}
            </>
          ) : (
            <p className={s.note}>No live token name contains this term.</p>
          )}
        </section>
      </>
    );

  return (
    <ResponsivePopover
      anchor={active.anchor}
      anchorKey={active.term.id}
      accessibleLabel={title}
      placement="bottom-end"
      popoverClassName={v.peekPopoverHost}
      modalTitle={title}
      modalDataAttrs={{ "data-site-vocab-peek": active.term.id }}
      restoreFocusTo={active.triggerEl}
      onClose={onClose}
      renderModalContent={() => (
        <div className={v.peekModalBody}>{sections}</div>
      )}
      renderPopoverContent={() => (
        <div
          className={v.peekBody}
          data-site-vocab-peek={active.term.id}
          data-scroll-fade="y"
        >
          <div className={v.peekHeader}>
            <p className={v.peekTitle}>{active.term.label ?? active.term.id}</p>
            <span className={s.tag}>{active.term.id}</span>
          </div>
          {sections}
        </div>
      )}
    />
  );
}
