// Copyright 2026 Adobe. All rights reserved.
import { useRef, useState } from "react";
import { CopyButton } from "../../components/CopyButton";
import { ExternalLink } from "../../components/ExternalLink";
import { InfoTip } from "../../components/InfoTip";
import { useOverlays } from "../../overlays/OverlayContext";
import { ResponsivePopover } from "../../overlays/ResponsivePopover";
import type { ComponentSection } from "../../location";
import s from "../../site.module.css";
import type { ComponentInfo } from "../../types";
import {
  effectiveOptions,
  sizeLabel,
  sizesOf,
  stateLabel,
  statesOf,
  type DrawState,
} from "../../utils/componentOptions";
import {
  componentFacts,
  packageEntries,
  type ComponentFact,
  type PackageEntry,
} from "../../utils/componentSummary";
import h from "./ComponentHeader.module.css";

const LIVE = "https://opensource.adobe.com/spectrum-design-data";
const REPO = "https://github.com/adobe/spectrum-design-data/blob/main";
const DESC_CLAMP_CHARS = 155;
const INLINE_USED_IN_MAX = 2;

interface ComponentHeaderProps {
  component: ComponentInfo;
  byName: Map<string, ComponentInfo>;
  canStep: boolean;
  onStep: (delta: number) => void;
  railCollapsed: boolean;
  onToggleRail: () => void;
  onSelectSection: (section: ComponentSection) => void;
  draw?: DrawState;
  onChangeDraw?: (next: DrawState, keep?: string) => void;
  selectedPart?: string;
  onSelectPart?: (part: string | undefined) => void;
  onOpenFull: (name: string) => void;
  onOpenCalendar: () => void;
}

type OpenHeaderPopover =
  | { kind: "details"; componentName: string; anchor: HTMLElement }
  | { kind: "usedIn"; componentName: string; anchor: HTMLElement }
  | {
      kind: "package";
      componentName: string;
      pkg: PackageEntry;
      anchor: HTMLElement;
    }
  | {
      kind: "fact";
      componentName: string;
      fact: ComponentFact;
      anchor: HTMLElement;
    }
  | null;

function RailIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      className={h.railIcon}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1.75"
        y="2.5"
        width="12.5"
        height="11"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path d="M5.75 2.5V13.5" stroke="currentColor" strokeWidth="1.4" />
      {collapsed ? (
        <path
          d="M8.5 6L10.75 8L8.5 10"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M10.75 6L8.5 8L10.75 10"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

// Two-column drafting-sheet Title Block: standalone heading + description on the left,
// navigation + structured Spec Passport (Shape, Code, Used in) on the right.
export function ComponentHeader({
  component,
  byName,
  canStep,
  onStep,
  railCollapsed,
  onToggleRail,
  onSelectSection,
  draw,
  onChangeDraw,
  selectedPart,
  onSelectPart,
  onOpenFull,
  onOpenCalendar,
}: ComponentHeaderProps) {
  const { openComponentPreview, closeOverlay } = useOverlays();
  const [descExpandedFor, setDescExpandedFor] = useState<string | null>(null);
  const [rawPopover, setPopover] = useState<OpenHeaderPopover>(null);
  const detailsBtnRef = useRef<HTMLButtonElement>(null);

  const popover =
    rawPopover && rawPopover.componentName === component.name
      ? rawPopover
      : null;
  const facts = componentFacts(component);
  const packages = packageEntries(component);
  const usedIn = component.usedIn ?? [];
  const inlineUsedIn = usedIn.slice(0, INLINE_USED_IN_MAX);
  const overflowUsedIn = usedIn.slice(INLINE_USED_IN_MAX);
  const isLongDesc = (component.description?.length ?? 0) > DESC_CLAMP_CHARS;
  const descExpanded = descExpandedFor === component.name;
  const effective = draw ? effectiveOptions(component, draw) : undefined;

  const renderFactContent = (fact: ComponentFact) => {
    if (fact.id === "states") {
      const states = statesOf(component);
      return (
        <div className={h.popoverBody} data-site-fact-popover="states">
          <p className={h.popoverTitle}>States ({states.length})</p>
          {draw && onChangeDraw ? (
            <p className={h.popoverMeta}>
              Click a state to preview on the drawing.
            </p>
          ) : null}
          <div className={h.factChips}>
            {states.map((st) =>
              draw && onChangeDraw ? (
                <button
                  key={st}
                  type="button"
                  className={h.factChipBtn}
                  aria-pressed={draw.state === st}
                  onClick={() => onChangeDraw({ ...draw, state: st })}
                >
                  {stateLabel(st)}
                </button>
              ) : (
                <span key={st} className={h.factChip}>
                  {stateLabel(st)}
                </span>
              ),
            )}
          </div>
        </div>
      );
    }

    if (fact.id === "parts") {
      const parts = component.anatomy;
      return (
        <div className={h.popoverBody} data-site-fact-popover="parts">
          <p className={h.popoverTitle}>Parts ({parts.length})</p>
          {onSelectPart ? (
            <p className={h.popoverMeta}>
              Click a part to highlight on the drawing.
            </p>
          ) : null}
          <ol className={h.partsList} data-scroll-fade="y">
            {parts.map((part, index) => {
              const active = selectedPart === part.name;
              return (
                <li key={part.name}>
                  {onSelectPart ? (
                    <button
                      type="button"
                      className={h.partRowBtn}
                      aria-pressed={active}
                      onClick={() =>
                        onSelectPart(active ? undefined : part.name)
                      }
                    >
                      <span className={h.partIndex}>{index + 1}</span>
                      <span className={h.partCopy}>
                        <span className={h.partName}>{part.name}</span>
                        {part.description ? (
                          <span className={h.partDesc}>{part.description}</span>
                        ) : null}
                      </span>
                    </button>
                  ) : (
                    <div className={h.partRowStatic}>
                      <span className={h.partIndex}>{index + 1}</span>
                      <span className={h.partCopy}>
                        <span className={h.partName}>{part.name}</span>
                        {part.description ? (
                          <span className={h.partDesc}>{part.description}</span>
                        ) : null}
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      );
    }

    if (fact.id === "variants") {
      const variants = component.options.variant?.values ?? [];
      const activeVariant = effective?.variant;
      return (
        <div className={h.popoverBody} data-site-fact-popover="variants">
          <p className={h.popoverTitle}>Variants ({variants.length})</p>
          {draw && onChangeDraw ? (
            <p className={h.popoverMeta}>
              Click a variant to preview on the drawing.
            </p>
          ) : null}
          <div className={h.factChips}>
            {variants.map((entry) => {
              const str = String(entry.value);
              return draw && onChangeDraw ? (
                <button
                  key={str}
                  type="button"
                  className={h.factChipBtn}
                  aria-pressed={String(activeVariant) === str}
                  onClick={() => {
                    const nextOptions = { ...draw.options };
                    if (component.optionDefaults?.variant === entry.value)
                      delete nextOptions.variant;
                    else nextOptions.variant = entry.value;
                    onChangeDraw({ ...draw, options: nextOptions }, "variant");
                  }}
                >
                  {str}
                </button>
              ) : (
                <span key={str} className={h.factChip}>
                  {str}
                </span>
              );
            })}
          </div>
          <div className={h.popoverFooter}>
            <swc-action-button
              size="s"
              quiet
              onClick={() => {
                setPopover(null);
                onSelectSection("options");
              }}
            >
              Open Options tab
            </swc-action-button>
          </div>
        </div>
      );
    }

    if (fact.id === "sizes") {
      const sizes = sizesOf(component);
      return (
        <div className={h.popoverBody} data-site-fact-popover="sizes">
          <p className={h.popoverTitle}>Sizes ({sizes.length})</p>
          {draw && onChangeDraw ? (
            <p className={h.popoverMeta}>
              Click a size to preview on the drawing.
            </p>
          ) : null}
          <div className={h.factChips}>
            {sizes.map((sz) =>
              draw && onChangeDraw ? (
                <button
                  key={sz}
                  type="button"
                  className={h.factChipBtn}
                  aria-pressed={draw.size === sz}
                  onClick={() => onChangeDraw({ ...draw, size: sz })}
                >
                  {sizeLabel(sz)}
                </button>
              ) : (
                <span key={sz} className={h.factChip}>
                  {sizeLabel(sz)}
                </span>
              ),
            )}
          </div>
          <div className={h.popoverFooter}>
            <swc-action-button
              size="s"
              quiet
              onClick={() => {
                setPopover(null);
                onSelectSection("options");
              }}
            >
              Open Options tab
            </swc-action-button>
          </div>
        </div>
      );
    }

    return (
      <div className={h.popoverBody} data-site-fact-popover="role">
        <p className={h.popoverTitle}>ARIA role</p>
        <p className={h.popoverMeta}>
          <code className={h.codePath}>{component.accessibility?.role}</code>
        </p>
        {component.accessibility?.wcag?.length ? (
          <p className={h.popoverMeta}>
            WCAG: {component.accessibility.wcag.slice(0, 4).join(", ")}
          </p>
        ) : null}
        <div className={h.popoverFooter}>
          <swc-action-button
            size="s"
            quiet
            onClick={() => {
              setPopover(null);
              onSelectSection("accessibility");
            }}
          >
            Open Accessibility tab
          </swc-action-button>
        </div>
      </div>
    );
  };

  const openParentPreview = (name: string) => {
    setPopover(null);
    openComponentPreview({
      componentName: name,
      contextNote: `Uses ${component.displayName} as a child component.`,
      onOpenFull: () => {
        closeOverlay();
        onOpenFull(name);
      },
    });
  };

  const hasPassportRows =
    facts.length > 0 ||
    packages.length > 0 ||
    usedIn.length > 0 ||
    Boolean(component.subcomponent);

  return (
    <header className={h.titleBlock} data-site-component-header="">
      <div className={h.identity}>
        <div className={h.titleRow}>
          <button
            type="button"
            className={`swc-ActionButton swc-ActionButton--quiet swc-ActionButton--iconOnly ${h.railToggle}`}
            aria-label={
              railCollapsed ? "Show components index" : "Hide components index"
            }
            aria-pressed={!railCollapsed}
            title={
              railCollapsed ? "Show components index" : "Hide components index"
            }
            onClick={onToggleRail}
            data-site-rail-toggle=""
          >
            <RailIcon collapsed={railCollapsed} />
          </button>
          <h1 className={h.title}>{component.displayName}</h1>
          <div className={h.mobileActions}>
            <swc-action-button
              size="s"
              quiet
              disabled={!canStep}
              onClick={() => onStep(-1)}
              aria-keyshortcuts="["
            >
              Previous
            </swc-action-button>
            <swc-action-button
              size="s"
              quiet
              disabled={!canStep}
              onClick={() => onStep(1)}
              aria-keyshortcuts="]"
            >
              Next
            </swc-action-button>
            <button
              type="button"
              className={`swc-ActionButton swc-ActionButton--quiet ${h.detailsTrigger}`}
              aria-expanded={popover?.kind === "details"}
              aria-haspopup="dialog"
              onClick={(event) => {
                const anchor = event.currentTarget;
                setPopover((prev) =>
                  prev?.kind === "details" &&
                  prev.componentName === component.name
                    ? null
                    : {
                        kind: "details",
                        componentName: component.name,
                        anchor,
                      },
                );
              }}
            >
              Details
            </button>
          </div>
        </div>
        {component.description ? (
          <div className={h.descWrap}>
            <p
              className={`${s.note} ${h.desc} ${isLongDesc && !descExpanded ? h.descClamped : ""}`}
            >
              {component.description}
            </p>
            {isLongDesc ? (
              <button
                type="button"
                className={h.descToggle}
                aria-expanded={descExpanded}
                onClick={() =>
                  setDescExpandedFor(descExpanded ? null : component.name)
                }
              >
                {descExpanded ? "Show less" : "More"}
              </button>
            ) : null}
          </div>
        ) : null}
        {component.lifecycle?.deprecatedIn ? (
          <div className={h.archiveNotice} data-site-archived="">
            <p className={s.note}>
              <span className={h.archiveLabel}>Archived.</span>
              <InfoTip
                id="component.archived"
                label="Archived component"
              />{" "}
              {component.lifecycle.deprecatedComment ??
                "This component is archived."}
            </p>
            {component.lifecycle.deprecatedComment
              ?.toLowerCase()
              .includes("calendar") ? (
              <div className={s.actions}>
                <swc-button
                  size="s"
                  variant="secondary"
                  fill-style="outline"
                  onClick={onOpenCalendar}
                >
                  Open Calendar
                </swc-button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={h.passportCell}>
        <div className={h.desktopActions}>
          <button
            ref={detailsBtnRef}
            type="button"
            className={`swc-ActionButton swc-ActionButton--quiet ${h.detailsTrigger}`}
            aria-expanded={popover?.kind === "details"}
            aria-haspopup="dialog"
            data-site-details-trigger=""
            onClick={(event) => {
              const anchor = event.currentTarget;
              setPopover((prev) =>
                prev?.kind === "details" &&
                prev.componentName === component.name
                  ? null
                  : {
                      kind: "details",
                      componentName: component.name,
                      anchor,
                    },
              );
            }}
          >
            Details
          </button>
          <div className={h.stepGroup}>
            <swc-action-button
              size="s"
              quiet
              disabled={!canStep}
              onClick={() => onStep(-1)}
              aria-keyshortcuts="["
            >
              Previous
            </swc-action-button>
            <swc-action-button
              size="s"
              quiet
              disabled={!canStep}
              onClick={() => onStep(1)}
              aria-keyshortcuts="]"
            >
              Next
            </swc-action-button>
          </div>
        </div>

        {hasPassportRows ? (
          <dl className={h.passport} data-site-spec-passport="">
            {facts.length > 0 ? (
              <div className={h.passportRow} data-site-summary-facts="">
                <dt>Shape</dt>
                <dd>
                  {facts.map((fact, i) => (
                    <span key={fact.id}>
                      {i > 0 ? (
                        <span className={h.dot} aria-hidden="true">
                          {" "}
                          ·{" "}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className={h.passportLink}
                        aria-haspopup="dialog"
                        aria-expanded={
                          popover?.kind === "fact" &&
                          popover.fact.id === fact.id
                        }
                        onClick={(event) => {
                          const anchor = event.currentTarget;
                          setPopover((prev) =>
                            prev?.kind === "fact" &&
                            prev.fact.id === fact.id &&
                            prev.componentName === component.name
                              ? null
                              : {
                                  kind: "fact",
                                  componentName: component.name,
                                  fact,
                                  anchor,
                                },
                          );
                        }}
                      >
                        {fact.label}
                      </button>
                    </span>
                  ))}
                </dd>
              </div>
            ) : null}

            {packages.length > 0 ? (
              <div className={h.passportRow} data-site-summary-packages="">
                <dt>Code</dt>
                <dd>
                  {packages.map((pkg, i) => (
                    <span key={pkg.importPath}>
                      {i > 0 ? (
                        <span className={h.dot} aria-hidden="true">
                          {" "}
                          ·{" "}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className={h.passportLink}
                        aria-haspopup="dialog"
                        aria-expanded={
                          popover?.kind === "package" &&
                          popover.pkg.importPath === pkg.importPath
                        }
                        onClick={(event) => {
                          const anchor = event.currentTarget;
                          setPopover((prev) =>
                            prev?.kind === "package" &&
                            prev.pkg.importPath === pkg.importPath &&
                            prev.componentName === component.name
                              ? null
                              : {
                                  kind: "package",
                                  componentName: component.name,
                                  pkg,
                                  anchor,
                                },
                          );
                        }}
                      >
                        {pkg.label}
                      </button>
                    </span>
                  ))}
                </dd>
              </div>
            ) : null}

            {component.subcomponent || usedIn.length > 0 ? (
              <div className={h.passportRow} data-site-summary-used-in="">
                <dt>Used in</dt>
                <dd className={h.usedInValues}>
                  {component.subcomponent ? (
                    <swc-badge size="s" variant="neutral" subtle>
                      Subcomponent
                    </swc-badge>
                  ) : null}
                  {inlineUsedIn.map((name, i) => (
                    <span key={name} className={h.usedInEntry}>
                      <button
                        type="button"
                        className={h.passportLink}
                        onClick={() => openParentPreview(name)}
                      >
                        {byName.get(name)?.displayName ?? name}
                      </button>
                      {i < inlineUsedIn.length - 1 ? (
                        <span aria-hidden="true">,</span>
                      ) : null}
                    </span>
                  ))}
                  {overflowUsedIn.length > 0 ? (
                    <button
                      type="button"
                      className={h.overflowChip}
                      aria-haspopup="dialog"
                      aria-expanded={popover?.kind === "usedIn"}
                      data-site-used-in-more=""
                      onClick={(event) => {
                        const anchor = event.currentTarget;
                        setPopover((prev) =>
                          prev?.kind === "usedIn" &&
                          prev.componentName === component.name
                            ? null
                            : {
                                kind: "usedIn",
                                componentName: component.name,
                                anchor,
                              },
                        );
                      }}
                    >
                      +{overflowUsedIn.length} more
                    </button>
                  ) : null}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </div>

      {popover?.kind === "fact" ? (
        <ResponsivePopover
          anchor={popover.anchor}
          anchorKey={`fact-${component.name}-${popover.fact.id}`}
          accessibleLabel={`${component.displayName} ${popover.fact.label}`}
          placement="bottom"
          modalTitle={`${component.displayName} · ${popover.fact.label}`}
          onClose={() => setPopover(null)}
          renderPopoverContent={() => renderFactContent(popover.fact)}
          renderModalContent={() => renderFactContent(popover.fact)}
        />
      ) : null}

      {popover?.kind === "details" ? (
        <ResponsivePopover
          anchor={popover.anchor}
          anchorKey={`details-${component.name}`}
          accessibleLabel={`${component.displayName} source details`}
          placement="bottom-end"
          modalTitle={`${component.displayName} details`}
          onClose={() => setPopover(null)}
          renderPopoverContent={() => (
            <div className={h.popoverBody}>
              <p className={h.popoverTitle}>Source and links</p>
              <ul className={h.popoverLinks}>
                <li>
                  <ExternalLink
                    href={`${REPO}/packages/design-data/components/${component.name}.json`}
                  >
                    Declaration on GitHub
                  </ExternalLink>
                </li>
                <li>
                  <ExternalLink href={`${LIVE}/r/${component.name}.json`}>
                    shadcn item JSON
                  </ExternalLink>
                </li>
                {component.documentationUrl ? (
                  <li>
                    <ExternalLink href={component.documentationUrl}>
                      spectrum.adobe.com
                    </ExternalLink>
                  </li>
                ) : null}
              </ul>
            </div>
          )}
          renderModalContent={() => (
            <ul className={h.popoverLinks}>
              <li>
                <ExternalLink
                  href={`${REPO}/packages/design-data/components/${component.name}.json`}
                >
                  Declaration on GitHub
                </ExternalLink>
              </li>
              <li>
                <ExternalLink href={`${LIVE}/r/${component.name}.json`}>
                  shadcn item JSON
                </ExternalLink>
              </li>
              {component.documentationUrl ? (
                <li>
                  <ExternalLink href={component.documentationUrl}>
                    spectrum.adobe.com
                  </ExternalLink>
                </li>
              ) : null}
            </ul>
          )}
        />
      ) : null}

      {popover?.kind === "package" ? (
        <ResponsivePopover
          anchor={popover.anchor}
          anchorKey={`pkg-${component.name}-${popover.pkg.importPath}`}
          accessibleLabel={`${popover.pkg.label} import path`}
          placement="bottom"
          modalTitle={popover.pkg.label}
          onClose={() => setPopover(null)}
          renderPopoverContent={() => (
            <div className={h.popoverBody}>
              <p className={h.popoverTitle}>{popover.pkg.label}</p>
              <div className={h.copyRow}>
                <code className={h.codePath}>{popover.pkg.importPath}</code>
                <CopyButton
                  text={popover.pkg.importPath}
                  label={`Copy ${popover.pkg.importPath}`}
                />
              </div>
              {popover.pkg.componentName ? (
                <p className={h.popoverMeta}>
                  Component export: {popover.pkg.componentName}
                </p>
              ) : null}
            </div>
          )}
          renderModalContent={() => (
            <div className={h.popoverBody}>
              <div className={h.copyRow}>
                <code className={h.codePath}>{popover.pkg.importPath}</code>
                <CopyButton
                  text={popover.pkg.importPath}
                  label={`Copy ${popover.pkg.importPath}`}
                />
              </div>
              {popover.pkg.componentName ? (
                <p className={h.popoverMeta}>
                  Component export: {popover.pkg.componentName}
                </p>
              ) : null}
            </div>
          )}
        />
      ) : null}

      {popover?.kind === "usedIn" ? (
        <ResponsivePopover
          anchor={popover.anchor}
          anchorKey={`used-in-${component.name}`}
          accessibleLabel={`Components using ${component.displayName}`}
          placement="bottom-end"
          modalTitle={`Used in ${usedIn.length} components`}
          onClose={() => setPopover(null)}
          renderPopoverContent={() => (
            <div className={h.popoverBody}>
              <p className={h.popoverTitle}>
                Used in {usedIn.length} components
              </p>
              <ul className={h.usedInList}>
                {usedIn.map((name) => (
                  <li key={name}>
                    <button
                      type="button"
                      className={s.textButton}
                      onClick={() => openParentPreview(name)}
                    >
                      {byName.get(name)?.displayName ?? name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          renderModalContent={() => (
            <ul className={h.usedInList}>
              {usedIn.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    className={s.textButton}
                    onClick={() => openParentPreview(name)}
                  >
                    {byName.get(name)?.displayName ?? name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        />
      ) : null}
    </header>
  );
}
