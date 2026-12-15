// Copyright 2026 Adobe. All rights reserved.
import { formatNumber } from "../../features/scales/formulaExplain";

/** A scale as a table: token name, px, rem (px / 16) and a bar sized against the largest value. */
export function DimensionTable({
  label,
  values,
}: {
  label: string;
  values: readonly { name: string; value: number }[];
}) {
  const max = Math.max(...values.map((entry) => entry.value), 1);
  return (
    <table className="fvTable" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">Token</th>
          <th scope="col">px</th>
          <th scope="col">rem</th>
          <th scope="col" className="fvTableVisual">
            Visual
          </th>
        </tr>
      </thead>
      <tbody>
        {values.map((entry) => (
          <tr key={entry.name}>
            <td>
              <code className="fvCode">{entry.name}</code>
            </td>
            <td>{formatNumber(entry.value)}</td>
            <td>{formatNumber(entry.value / 16)}</td>
            <td>
              <div
                className="fvTableBar"
                style={{
                  width: `${Math.max(1, (entry.value / max) * 100)}%`,
                }}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
