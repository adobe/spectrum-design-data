// Copyright 2026 Adobe. All rights reserved.
import type { ReactNode } from "react";
import { ActionButton, Tooltip, TooltipTrigger } from "@react-spectrum/s2";
import {
  Cell,
  Column,
  Row,
  TableBody,
  TableHeader,
  TableView,
} from "@react-spectrum/s2/TableView";
import OpenIn from "@react-spectrum/s2/icons/OpenIn";
import { tokenValueText } from "../../features/tokens/browserModel";
import { sourceValuePreview } from "../../features/tokens/valuePreview";
import { ValuePreview } from "../../components/value-preview/ValuePreview";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { TokenStatusBadge } from "../tokens/TokenBrowserView";
import { useFoundationTokenDetails } from "./useFoundationTokenDetails";

export interface FoundationTokenRow {
  name: string;
  /** Shown when the page has its own picture of the value, such as a scale bar. */
  preview?: ReactNode;
  /** Shown when no token matches the name. */
  value?: string;
  /** Cells for the table's extra columns, in order. */
  extra?: readonly ReactNode[];
}

export interface FoundationTokenColumn {
  id: string;
  label: string;
  width?: number;
}

/**
 * A read-only token table that matches the Tokens page. Rows open the token's
 * details dialog when a token with the same name exists.
 */
export function FoundationTokenTable({
  label,
  rows,
  extraColumns = [],
}: {
  label: string;
  rows: readonly FoundationTokenRow[];
  extraColumns?: readonly FoundationTokenColumn[];
}) {
  const details = useFoundationTokenDetails();
  const columns = [
    { id: "name", label: "Name", width: 220 },
    { id: "preview", label: "Preview", width: 160 },
    { id: "value", label: "Value", width: 120 },
    ...extraColumns.map((column) => ({ ...column, id: `extra:${column.id}` })),
    { id: "status", label: "Release status", width: 280 },
    { id: "description", label: "Description" },
    { id: "actions", label: "Actions", width: 80 },
  ];
  const items = rows.map((row) => ({
    ...row,
    id: row.name,
    token: details.find(row.name),
  }));
  const extraIndex = new Map(
    extraColumns.map((column, at) => [`extra:${column.id}`, at]),
  );
  const cell = (column: string, row: (typeof items)[number]): ReactNode => {
    const { token } = row;
    switch (column) {
      case "name":
        return <TokenNameTag name={row.name} />;
      case "preview":
        return (
          row.preview ??
          (token && <ValuePreview preview={sourceValuePreview(token)} />)
        );
      case "value":
        return (
          <span className="tokenValue">
            {token ? tokenValueText(token) : row.value}
          </span>
        );
      case "status":
        return token && <TokenStatusBadge token={token} />;
      case "description":
        return (
          <span
            className="tokenDescription"
            title={token?.description || undefined}
          >
            {token?.description}
          </span>
        );
      case "actions":
        return (
          token && (
            <TooltipTrigger>
              <ActionButton
                isQuiet
                aria-label={`Open ${row.name}`}
                onPress={() => details.open(row.name)}
              >
                <OpenIn />
              </ActionButton>
              <Tooltip>Open</Tooltip>
            </TooltipTrigger>
          )
        );
      default:
        return row.extra?.[extraIndex.get(column) ?? -1];
    }
  };
  return (
    <>
      <TableView
        aria-label={label}
        isQuiet
        overflowMode="wrap"
        selectionMode="none"
        onAction={(key) => details.open(String(key))}
      >
        <TableHeader columns={columns}>
          {(column) => (
            <Column
              id={column.id}
              isRowHeader={column.id === "name"}
              width={column.width}
              minWidth={column.width ? undefined : 200}
            >
              {column.label}
            </Column>
          )}
        </TableHeader>
        <TableBody items={items}>
          {(row) => (
            <Row id={row.id} textValue={row.name} columns={columns}>
              {(column) => <Cell>{cell(column.id, row)}</Cell>}
            </Row>
          )}
        </TableBody>
      </TableView>
      {details.dialog}
    </>
  );
}
