// Copyright 2026 Adobe. All rights reserved.
import { useMemo, useState } from "react";
import type { ColorScheme } from "../../types";
import { Choice } from "../../components/Choice";
import { useOverlays } from "../../overlays/OverlayContext";
import s from "../../site.module.css";
import type { ComponentInfo, TokenEntry, UsageIndex } from "../../types";
import { bindingGrids, colorCellSlots } from "../../utils/bindingGrid";
import { sizeLabel, undrawnRows } from "../../utils/componentOptions";
import g from "./BindingGridsView.module.css";

type GridView = "colors" | "sizes" | "list";

interface BindingGridsViewProps {
  component: ComponentInfo;
  usage: UsageIndex;
  tokens: TokenEntry[];
  colorScheme: ColorScheme;
  scale: "desktop" | "mobile";
  shownPart?: string;
  forcedView?: GridView;
  onApplyOptions?: (
    options: Record<string, string | boolean>,
    clearKeys: string[],
  ) => void;
}

export function BindingGridsView({
  component,
  usage,
  tokens,
  colorScheme,
  scale,
  shownPart,
  forcedView,
  onApplyOptions,
}: BindingGridsViewProps) {
  const { openTokenPopover } = useOverlays();
  const grids = useMemo(
    () => bindingGrids(component, usage, tokens, colorScheme, scale),
    [component, usage, tokens, colorScheme, scale],
  );
  const listRows = useMemo(
    () => undrawnRows(component.name, usage, tokens, colorScheme, scale),
    [component.name, usage, tokens, colorScheme, scale],
  );

  const availableViews = useMemo<{ value: GridView; label: string }[]>(() => {
    const out: { value: GridView; label: string }[] = [];
    if (grids.colors) out.push({ value: "colors", label: "Colors" });
    if (grids.sizes) out.push({ value: "sizes", label: "Sizes" });
    out.push({ value: "list", label: "List" });
    return out;
  }, [grids.colors, grids.sizes]);

  const [picked, setPicked] = useState<{
    component: string;
    view: GridView;
  } | null>(null);
  const defaultView = availableViews[0].value;
  const activeView: GridView =
    forcedView && availableViews.some((v) => v.value === forcedView)
      ? forcedView
      : picked &&
          picked.component === component.name &&
          availableViews.some((v) => v.value === picked.view)
        ? picked.view
        : defaultView;

  const colorDimKeys = useMemo(() => {
    if (!grids.colors) return [];
    const keys = new Set<string>();
    for (const row of grids.colors.rows) {
      for (const key of Object.keys(row.options)) keys.add(key);
    }
    return [...keys];
  }, [grids.colors]);

  return (
    <div className={g.wrap} data-site-binding-grids="">
      {!forcedView && availableViews.length > 1 ? (
        <div className={g.toolbar}>
          <Choice<GridView>
            legend="View"
            labelPosition="side"
            size="s"
            value={activeView}
            options={availableViews}
            onChange={(view) => setPicked({ component: component.name, view })}
          />
          <p className={g.coverage}>
            {grids.covered} of {grids.total} bindings in grids
          </p>
        </div>
      ) : null}

      {activeView === "colors" && grids.colors ? (
        <div className={g.section} data-site-color-grid="">
          <p className={g.legend}>
            <span>Swatches in order:</span> {grids.colors.roles.join(" · ")}
            {onApplyOptions ? " · Click a row to draw it." : ""}
          </p>
          <div className={s.tableWrap} data-scroll-fade="x">
            <table className={g.matrix}>
              <caption className={g.srOnly}>
                Color tokens by variant and state
              </caption>
              <thead>
                <tr>
                  <th scope="col">Variant</th>
                  {grids.colors.columns.map((col) => (
                    <th key={col.id} scope="col">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grids.colors.rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">
                      {onApplyOptions && Object.keys(row.options).length > 0 ? (
                        <button
                          type="button"
                          className={s.textButton}
                          onClick={() =>
                            onApplyOptions(row.options, colorDimKeys)
                          }
                        >
                          {row.label}
                        </button>
                      ) : (
                        row.label
                      )}
                    </th>
                    {grids.colors!.columns.map((col) => {
                      const slots = colorCellSlots(
                        grids.colors!.roles,
                        row.cells[col.id],
                      );
                      return (
                        <td key={col.id}>
                          <div className={g.swatchGroup}>
                            {slots.map((t, slotIndex) =>
                              t ? (
                                <button
                                  key={`${t.role}-${t.token}`}
                                  type="button"
                                  className={g.swatchBtn}
                                  aria-label={`${t.role}, ${t.token}`}
                                  title={`${t.role}: ${t.token} (${t.value})`}
                                  onClick={(event) =>
                                    openTokenPopover({
                                      tokenName: t.token,
                                      anchor: event.currentTarget,
                                    })
                                  }
                                >
                                  <span
                                    className={g.swatchChip}
                                    style={{ background: t.swatch }}
                                    aria-hidden="true"
                                  />
                                </button>
                              ) : (
                                <span
                                  key={`empty-${grids.colors!.roles[slotIndex]}`}
                                  className={g.swatchPlaceholder}
                                  aria-hidden="true"
                                />
                              ),
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {activeView === "sizes" && grids.sizes ? (
        <div className={g.section} data-site-size-grid="">
          <div className={s.tableWrap} data-scroll-fade="x">
            <table className={g.matrix}>
              <caption className={g.srOnly}>
                Size tokens at {scale} scale
              </caption>
              <thead>
                <tr>
                  <th scope="col">Property</th>
                  {grids.sizes.columns.map((sz) => (
                    <th key={sz} scope="col">
                      {sizeLabel(sz)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grids.sizes.rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.label}</th>
                    {grids.sizes!.columns.map((sz) => {
                      const cell = row.cells[sz];
                      return (
                        <td key={sz}>
                          {cell ? (
                            <div className={g.sizeCell}>
                              <span className={g.sizeVal}>{cell.value}</span>
                              <button
                                type="button"
                                className={`${s.textButton} ${s.mono} ${g.sizeToken}`}
                                onClick={(event) =>
                                  openTokenPopover({
                                    tokenName: cell.token,
                                    anchor: event.currentTarget,
                                  })
                                }
                              >
                                {cell.token}
                              </button>
                            </div>
                          ) : (
                            <span className={g.emptyCell} aria-hidden="true">
                              -
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {activeView === "list" ? (
        <div
          className={s.tableWrap}
          data-scroll-fade="x"
          data-site-binding-list=""
        >
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Part</th>
                <th scope="col">Context</th>
                <th scope="col">Token</th>
                <th scope="col">Value</th>
              </tr>
            </thead>
            <tbody>
              {listRows.map((row, i) => (
                <tr
                  key={i}
                  className={
                    row.part && row.part === shownPart
                      ? s.rowHatched
                      : undefined
                  }
                >
                  <td>{row.part ?? ""}</td>
                  <td>
                    {row.context}
                    {row.options ? (
                      <span className={s.tag}> {row.options}</span>
                    ) : null}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`${s.textButton} ${s.mono}`}
                      onClick={(event) =>
                        openTokenPopover({
                          tokenName: row.token,
                          anchor: event.currentTarget,
                        })
                      }
                    >
                      {row.token}
                    </button>
                  </td>
                  <td className={s.value}>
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
      ) : null}
    </div>
  );
}
