// Copyright 2026 Adobe. All rights reserved.
import { useState, type ReactNode } from "react";
import type { StaticExplainerId } from "../content/explainers";
import { CopyButton } from "./CopyButton";
import { InfoTip } from "./InfoTip";
import s from "./Schedule.module.css";

export interface ScheduleColumn<Row> {
  key: string;
  label: string;
  info?: StaticExplainerId;
  width?: string;
  render: (row: Row) => ReactNode;
  // `id` is a mono name that selects whole on one click, so native copy works even across hyphens.
  // `mono` is mono only, `prose` wraps at a reading width.
  kind?: "id" | "mono" | "prose" | "num";
  // A Copy action, only for an `id` whose copied text isn't shown (a schema's $id behind its file).
  copy?: (row: Row) => string;
}

interface ScheduleProps<Row> {
  caption: string;
  // Hide the caption when a visible heading above already names the table.
  captionHidden?: boolean;
  columns: readonly ScheduleColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  limit?: number;
  selectedKey?: string;
  empty?: ReactNode;
  className?: string;
}

// A drawing-set schedule: a dense, ruled table that reads across. The first column is the row
// header. Below 40rem each row stacks into label and value pairs instead of scrolling sideways.
export function Schedule<Row>({
  caption,
  captionHidden = false,
  columns,
  rows,
  rowKey,
  limit = 50,
  selectedKey,
  empty,
  className,
}: ScheduleProps<Row>) {
  const [showAll, setShowAll] = useState(false);
  const selectedPastLimit =
    Boolean(selectedKey) &&
    !showAll &&
    rows.length > limit &&
    rows.findIndex((row) => rowKey(row) === selectedKey) >= limit;
  const expanded = showAll || selectedPastLimit;
  const shown = expanded ? rows : rows.slice(0, limit);
  const hasWidths = columns.some((col) => Boolean(col.width));
  if (rows.length === 0 && empty) return <div className={s.empty}>{empty}</div>;
  return (
    <div
      className={className ? `${s.wrap} ${className}` : s.wrap}
      data-scroll-fade="x"
    >
      <table className={s.table}>
        <caption className={captionHidden ? s.srOnly : s.caption}>
          {caption}
        </caption>
        {hasWidths ? (
          <colgroup className={s.colgroup}>
            {columns.map((col) => (
              <col
                key={col.key}
                style={col.width ? { width: col.width } : undefined}
              />
            ))}
          </colgroup>
        ) : null}
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={col.kind === "num" ? s.num : undefined}
              >
                <span className={s.headInner}>
                  <span>{col.label}</span>
                  {col.info ? (
                    <InfoTip id={col.info} label={col.label} />
                  ) : null}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => {
            const key = rowKey(row);
            return (
              <tr
                key={key}
                className={key === selectedKey ? s.selected : undefined}
                aria-current={key === selectedKey ? "true" : undefined}
              >
                {columns.map((col, i) => {
                  const Cell = i === 0 ? "th" : "td";
                  const content = col.render(row);
                  const hasCopy = col.kind === "id" && Boolean(col.copy);
                  const isEmpty =
                    !hasCopy &&
                    (content === null ||
                      content === undefined ||
                      content === false ||
                      content === "");
                  const className = [
                    col.kind === "id" || col.kind === "mono" ? s.mono : "",
                    col.kind === "prose" ? s.prose : "",
                    col.kind === "num" ? s.num : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <Cell
                      key={col.key}
                      scope={i === 0 ? "row" : undefined}
                      className={className || undefined}
                      data-label={col.label}
                      data-empty={isEmpty ? "" : undefined}
                    >
                      <span className={s.cellBody}>
                        {col.kind === "id" ? (
                          <span className={s.selectAll}>{content}</span>
                        ) : (
                          content
                        )}
                        {hasCopy && col.copy ? (
                          <CopyButton
                            text={col.copy(row)}
                            label={`Copy ${col.copy(row)}`}
                          />
                        ) : null}
                      </span>
                    </Cell>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > limit ? (
        <button
          type="button"
          className={s.more}
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={expanded}
        >
          {expanded
            ? `Show first ${limit}`
            : `Show all ${rows.length.toLocaleString("en-US")}`}
        </button>
      ) : null}
    </div>
  );
}
