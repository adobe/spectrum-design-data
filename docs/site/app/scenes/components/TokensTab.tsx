// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ColorScheme } from "../../types";
import { Choice } from "../../components/Choice";
import { InfoTip } from "../../components/InfoTip";
import { loadAllTokens, loadUsage, useLoaded } from "../../data";
import { useOverlays } from "../../overlays/OverlayContext";
import s from "../../site.module.css";
import type { ComponentInfo } from "../../types";
import { bindingGrids } from "../../utils/bindingGrid";
import type {
  AnnotatedSpecRow,
  DiffBaseline,
  SpecDiffResult,
} from "../../utils/specDiff";
import {
  groupSpecRowsByPart,
  mergeSymmetricSpecRows,
  PART_COLLAPSE_THRESHOLD,
  type MergedSpecRow,
} from "../../utils/specTokens";
import { BindingGridsView } from "./BindingGridsView";
import tk from "./TokensTab.module.css";

export type TokensLens = "drawing" | "colors" | "sizes" | "list";

interface TokensTabProps {
  component: ComponentInfo;
  colorScheme: ColorScheme;
  scale: "desktop" | "mobile";
  onScale?: (scale: "desktop" | "mobile") => void;
  hasVisual: boolean;
  rows?: readonly AnnotatedSpecRow[];
  specDiff?: SpecDiffResult | null;
  baseline?: DiffBaseline | null;
  shownPart?: string;
  selectedPart?: string;
  onClearPartFilter?: () => void;
  onHotToken?: (token: string | undefined) => void;
  onApplyOptions?: (
    options: Record<string, string | boolean>,
    clearKeys: string[],
  ) => void;
}

export function TokensTab({
  component,
  colorScheme,
  scale,
  onScale,
  hasVisual,
  rows = [],
  specDiff,
  baseline,
  shownPart,
  selectedPart,
  onClearPartFilter,
  onHotToken,
  onApplyOptions,
}: TokensTabProps) {
  const { openTokenPopover } = useOverlays();
  const [lensState, setLensState] = useState<{
    component: string;
    lens: TokensLens;
  }>({
    component: component.name,
    lens: hasVisual ? "drawing" : "colors",
  });
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [expandAllPartsFor, setExpandAllPartsFor] = useState<string | null>(
    null,
  );
  const [openPartsState, setOpenPartsState] = useState<{
    component: string;
    parts: Set<string>;
  } | null>(null);
  const accordionRef = useRef<HTMLElementTagNameMap["swc-accordion"]>(null);

  const requestedLens: TokensLens =
    lensState.component === component.name
      ? lensState.lens
      : hasVisual
        ? "drawing"
        : "colors";
  const needsAllBindings = !hasVisual || (component.bindingCount ?? 0) > 0;
  const usage = useLoaded(loadUsage, needsAllBindings);
  const allTokens = useLoaded(loadAllTokens, needsAllBindings);

  const grids = useMemo(
    () =>
      usage && allTokens
        ? bindingGrids(component, usage, allTokens, colorScheme, scale)
        : null,
    [component, usage, allTokens, colorScheme, scale],
  );
  const bindingCount = grids?.total ?? component.bindingCount ?? 0;

  const diffTotal = specDiff
    ? specDiff.changedCount + specDiff.addedCount + specDiff.removed.length
    : 0;
  const filteredRawRows = useMemo(() => {
    const base =
      onlyChanged && diffTotal > 0
        ? rows.filter((row) => row.diff !== "same")
        : rows;
    return selectedPart
      ? base.filter((row) => row.part === selectedPart)
      : base;
  }, [rows, onlyChanged, diffTotal, selectedPart]);

  const mergedRows = useMemo(
    () => mergeSymmetricSpecRows(filteredRawRows),
    [filteredRawRows],
  );
  const anatomyOrder = useMemo(
    () => component.anatomy.map((a) => a.name),
    [component.anatomy],
  );
  const partGroups = useMemo(
    () => groupSpecRowsByPart(mergedRows, anatomyOrder),
    [mergedRows, anatomyOrder],
  );
  const shouldCollapseParts =
    !selectedPart && mergedRows.length > PART_COLLAPSE_THRESHOLD;
  const allPartsExpanded = expandAllPartsFor === component.name;

  const effectiveOpenParts = useMemo(() => {
    if (!shouldCollapseParts || allPartsExpanded)
      return new Set(partGroups.map((g) => g.part));
    if (openPartsState && openPartsState.component === component.name)
      return openPartsState.parts;
    return new Set(partGroups.length > 0 ? [partGroups[0].part] : []);
  }, [
    shouldCollapseParts,
    allPartsExpanded,
    partGroups,
    openPartsState,
    component.name,
  ]);

  // Sync accordion item open/close events when part groups are collapsible.
  useEffect(() => {
    if (!shouldCollapseParts) return;
    const acc = accordionRef.current;
    if (!acc) return;
    const items = [
      ...acc.querySelectorAll<HTMLElementTagNameMap["swc-accordion-item"]>(
        "swc-accordion-item",
      ),
    ];
    const cleanups: (() => void)[] = [];
    items.forEach((item) => {
      const partName = item.getAttribute("data-site-token-part");
      if (!partName) return;
      const onOpen = () =>
        setOpenPartsState((prev) => {
          const base =
            prev && prev.component === component.name
              ? prev.parts
              : new Set(partGroups[0] ? [partGroups[0].part] : []);
          if (base.has(partName)) return prev;
          return {
            component: component.name,
            parts: new Set([...base, partName]),
          };
        });
      const onClose = () =>
        setOpenPartsState((prev) => {
          const base =
            prev && prev.component === component.name
              ? prev.parts
              : new Set(partGroups[0] ? [partGroups[0].part] : []);
          if (!base.has(partName)) return prev;
          const next = new Set(base);
          next.delete(partName);
          return { component: component.name, parts: next };
        });
      item.addEventListener("swc-open", onOpen);
      item.addEventListener("swc-close", onClose);
      cleanups.push(() => {
        item.removeEventListener("swc-open", onOpen);
        item.removeEventListener("swc-close", onClose);
      });
    });
    return () => cleanups.forEach((fn) => fn());
  }, [shouldCollapseParts, component.name, partGroups]);

  const lensOptions = useMemo<{ value: TokensLens; label: string }[]>(() => {
    const out: { value: TokensLens; label: string }[] = [];
    if (hasVisual)
      out.push({
        value: "drawing",
        label: `This drawing (${mergeSymmetricSpecRows(rows).length})`,
      });
    if (bindingCount > 0) {
      if (!grids || grids.colors)
        out.push({ value: "colors", label: "Colors" });
      if (!grids || grids.sizes) out.push({ value: "sizes", label: "Sizes" });
      out.push({ value: "list", label: `All (${bindingCount})` });
    }
    return out;
  }, [hasVisual, rows, bindingCount, grids]);

  const activeLens: TokensLens = lensOptions.some(
    (opt) => opt.value === requestedLens,
  )
    ? requestedLens
    : (lensOptions[0]?.value ?? "list");

  const renderRowsTable = (
    tableRows: readonly MergedSpecRow[],
    label: string,
  ) => (
    <div className={s.tableWrap} data-scroll-fade="x">
      <table className={`${s.table} ${tk.specTable}`}>
        <caption className={tk.srOnly}>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Property</th>
            <th scope="col" className={tk.tokenCol}>
              Token
            </th>
            <th scope="col" className={tk.valueCol}>
              Value
            </th>
          </tr>
        </thead>
        <tbody>
          {tableRows.map((row) => (
            <tr
              key={`${row.part}-${row.prop}-${row.token}`}
              className={
                [
                  row.part === shownPart ? s.rowHatched : "",
                  row.diff !== "same" ? tk.rowChanged : "",
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              data-site-diff={row.diff !== "same" ? row.diff : undefined}
              onPointerEnter={() => onHotToken?.(row.token)}
              onPointerLeave={() => onHotToken?.(undefined)}
            >
              <td>
                <span className={tk.propName}>{row.displayProp}</span>
                {row.context &&
                !row.mergedProps &&
                tableRows.some(
                  (other) => other !== row && other.context === row.context,
                ) ? (
                  <span className={s.tag}> {row.prop}</span>
                ) : null}
                {row.diff === "changed" ? (
                  <span className={tk.diffTag}>Changed</span>
                ) : row.diff === "added" ? (
                  <span className={tk.diffTag}>Added</span>
                ) : null}
              </td>
              <td className={tk.tokenCell}>
                <button
                  type="button"
                  className={`${s.textButton} ${s.mono} ${tk.tokenBtn}`}
                  onFocus={() => onHotToken?.(row.token)}
                  onBlur={() => onHotToken?.(undefined)}
                  onClick={(event) =>
                    openTokenPopover({
                      tokenName: row.token,
                      anchor: event.currentTarget,
                    })
                  }
                >
                  {row.token}
                </button>
                {row.diff === "changed" &&
                row.previousToken &&
                row.previousToken !== row.token ? (
                  <span className={tk.diffPrev}>was {row.previousToken}</span>
                ) : null}
              </td>
              <td className={`${s.value} ${tk.valueCell}`}>
                <span className={tk.valueMain}>
                  {row.swatch ? (
                    <span
                      className={s.swatch}
                      style={{ background: row.swatch }}
                      aria-hidden="true"
                    />
                  ) : null}
                  {row.value}
                </span>
                {row.diff === "changed" &&
                row.previousValue &&
                row.previousValue !== row.value ? (
                  <span className={tk.diffPrev}>
                    was{" "}
                    {row.previousSwatch ? (
                      <span
                        className={s.swatch}
                        style={{ background: row.previousSwatch }}
                        aria-hidden="true"
                      />
                    ) : null}
                    {row.previousValue}
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const toggleAllParts = () => {
    const nextAll = !allPartsExpanded;
    setExpandAllPartsFor(nextAll ? component.name : null);
    const nextSet = nextAll
      ? new Set(partGroups.map((g) => g.part))
      : new Set(partGroups[0] ? [partGroups[0].part] : []);
    setOpenPartsState({ component: component.name, parts: nextSet });
    const items =
      accordionRef.current?.querySelectorAll<
        HTMLElementTagNameMap["swc-accordion-item"]
      >("swc-accordion-item") ?? [];
    items.forEach((item) => {
      const partName = item.getAttribute("data-site-token-part");
      if (partName) item.open = nextSet.has(partName);
    });
  };

  return (
    <div className={tk.wrap} data-site-tokens-tab="">
      <div className={tk.toolbar}>
        <div className={tk.toolbarLeft}>
          {lensOptions.length > 1 ? (
            <Choice<TokensLens>
              legend="View"
              labelPosition="side"
              size="s"
              value={activeLens}
              options={lensOptions}
              onChange={(lens) =>
                setLensState({ component: component.name, lens })
              }
            />
          ) : null}
          <InfoTip id="component.spec" label="Tokens in this drawing" />
        </div>

        <div className={tk.toolbarRight}>
          {!hasVisual && onScale ? (
            <Choice<"desktop" | "mobile">
              legend="Scale"
              labelPosition="side"
              size="s"
              value={scale}
              options={[
                { value: "desktop", label: "Desktop" },
                { value: "mobile", label: "Mobile" },
              ]}
              onChange={onScale}
            />
          ) : null}
          {activeLens === "drawing" && selectedPart && onClearPartFilter ? (
            <button
              type="button"
              className={tk.filterChip}
              onClick={onClearPartFilter}
              data-site-part-filter-chip=""
            >
              <span>Part: {selectedPart}</span>
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
          {activeLens === "drawing" && shouldCollapseParts ? (
            <swc-action-button
              size="s"
              quiet
              onClick={toggleAllParts}
              data-site-parts-expand-all=""
            >
              {allPartsExpanded ? "Collapse parts" : "Expand all parts"}
            </swc-action-button>
          ) : null}
        </div>
      </div>

      {activeLens === "drawing" && baseline && specDiff ? (
        <div className={tk.diffBar} data-site-spec-diff="">
          <swc-badge
            size="s"
            variant={diffTotal > 0 ? "accent" : "neutral"}
            subtle
          >
            {diffTotal > 0
              ? `${diffTotal} changed from ${baseline.label}`
              : `Same as ${baseline.label}`}
          </swc-badge>
          {diffTotal > 0 ? (
            <swc-action-button
              size="s"
              quiet
              aria-pressed={onlyChanged}
              onClick={() => setOnlyChanged((prev) => !prev)}
            >
              {onlyChanged ? "Show all rows" : "Show changed only"}
            </swc-action-button>
          ) : null}
        </div>
      ) : null}

      {activeLens === "drawing" ? (
        partGroups.length === 0 ? (
          <p className={s.note}>
            {selectedPart
              ? `No tokens are bound to ${selectedPart} in this drawing state.`
              : "No token rows for this drawing combination."}
          </p>
        ) : shouldCollapseParts ? (
          <swc-accordion
            ref={accordionRef}
            quiet
            size="s"
            density="compact"
            allow-multiple
            className={tk.partAccordion}
            data-site-token-groups=""
          >
            {partGroups.map((group) => (
              <swc-accordion-item
                key={group.part}
                data-site-token-part={group.part}
                open={effectiveOpenParts.has(group.part)}
              >
                <span slot="label" className={tk.partGroupLabel}>
                  <span className={s.mono}>{group.part}</span>
                  <span className={tk.partCount}>{group.rows.length}</span>
                </span>
                <div className={tk.partGroupBody}>
                  {renderRowsTable(group.rows, `${group.part} tokens`)}
                </div>
              </swc-accordion-item>
            ))}
          </swc-accordion>
        ) : (
          <div className={tk.openGroups} data-site-token-groups="">
            {partGroups.map((group) => (
              <div key={group.part} className={tk.openGroup}>
                {partGroups.length > 1 ? (
                  <h3 className={tk.partSubhead}>
                    <span className={s.mono}>{group.part}</span>
                    <span className={tk.partCount}>{group.rows.length}</span>
                  </h3>
                ) : null}
                {renderRowsTable(group.rows, `${group.part} tokens`)}
              </div>
            ))}
          </div>
        )
      ) : !usage || !allTokens ? (
        <div className={s.loading}>
          <swc-progress-circle size="s" label="Loading token bindings" />
        </div>
      ) : bindingCount === 0 ? (
        <p className={s.note}>
          No relationship in this snapshot binds a token to{" "}
          {component.displayName}.
        </p>
      ) : (
        <BindingGridsView
          component={component}
          usage={usage}
          tokens={allTokens}
          colorScheme={colorScheme}
          scale={scale}
          shownPart={shownPart}
          forcedView={activeLens}
          onApplyOptions={onApplyOptions}
        />
      )}

      {activeLens === "drawing" &&
      specDiff &&
      specDiff.removed.length > 0 &&
      !selectedPart ? (
        <div className={tk.removedWrap}>
          <h3 className={tk.partSubhead}>
            Removed from {baseline?.label}{" "}
            <span className={tk.partCount}>{specDiff.removed.length}</span>
          </h3>
          <div className={s.tableWrap} data-scroll-fade="x">
            <table className={`${s.table} ${tk.specTable}`}>
              <tbody>
                {specDiff.removed.map((row) => (
                  <tr
                    key={`removed-${row.part}-${row.prop}-${row.token}`}
                    className={tk.rowRemoved}
                    data-site-diff="removed"
                  >
                    <td>
                      <span className={s.mono}>{row.part}</span> ·{" "}
                      {row.context ?? row.prop}
                    </td>
                    <td className={`${s.mono} ${tk.tokenCell}`}>{row.token}</td>
                    <td className={`${s.value} ${tk.valueCell}`}>
                      {row.swatch ? (
                        <span
                          className={s.swatch}
                          style={{ background: row.swatch }}
                          aria-hidden="true"
                        />
                      ) : null}
                      {row.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
