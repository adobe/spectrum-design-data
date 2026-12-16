// Copyright 2026 Adobe. All rights reserved.
import { formatNumber } from "../../features/scales/formulaExplain";
import { FoundationTokenTable } from "./FoundationTokenTable";

/** A scale as a token table; previews come from the Tokens page's shared preview logic. */
export function DimensionTable({
  label,
  values,
}: {
  label: string;
  values: readonly { name: string; value: number }[];
}) {
  return (
    <FoundationTokenTable
      label={label}
      rows={values.map((entry) => ({
        name: entry.name,
        value: `${formatNumber(entry.value)}px`,
      }))}
    />
  );
}
