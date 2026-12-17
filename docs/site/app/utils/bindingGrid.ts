// Copyright 2026 Adobe. All rights reserved.
// Pure: groups a component's token bindings into a color matrix (variant/style x state) and a
// size table (property x size) for the "Tokens for every variant" disclosure.
import type { ComponentInfo, TokenEntry, UsageIndex } from "../types.ts";
import {
  constraintsFor,
  optionLabel,
  sizesOf,
  stateLabel,
  statesOf,
} from "./componentOptions.ts";

export interface GridToken {
  role: string;
  token: string;
  value: string;
  swatch?: string;
}

export interface ColorGrid {
  columns: { id: string; label: string }[];
  roles: string[];
  rows: {
    key: string;
    label: string;
    options: Record<string, string | boolean>;
    cells: Record<string, GridToken[]>;
  }[];
}

export interface SizeGrid {
  columns: string[];
  rows: { key: string; label: string; cells: Record<string, GridToken> }[];
}

export interface BindingGrids {
  colors: ColorGrid | null;
  sizes: SizeGrid | null;
  covered: number;
  total: number;
}

export function colorCellSlots(
  roles: readonly string[],
  cellTokens: readonly GridToken[] | undefined,
): (GridToken | null)[] {
  const byRole = new Map((cellTokens ?? []).map((t) => [t.role, t]));
  return roles.map((role) => byRole.get(role) ?? null);
}

type RawOptionValue = string | boolean | (string | boolean)[];

interface SourceRow {
  idx: number;
  token: string;
  part?: string;
  context: string;
  options: Record<string, RawOptionValue>;
  hasOptions: boolean;
  value: string;
  scaleValue: string;
  swatch?: string;
  hex?: string;
}

const SKIP_COLOR_KEYS = new Set(["state", "isDisabled", "size"]);
const PREFERRED_ROLES = ["Background", "Border", "Label", "Icon"];
const MAX_COLOR_ROWS = 24;

function asList(value: RawOptionValue): (string | boolean)[] {
  return Array.isArray(value) ? value : [value];
}

function columnsForRow(options: Record<string, RawOptionValue>): string[] {
  const dis = options.isDisabled;
  const rawState = options.state;
  const states =
    rawState === undefined ? ["default"] : asList(rawState).map(String);
  if (dis === true) return ["disabled"];
  if (Array.isArray(dis) && dis.includes(true) && dis.includes(false))
    return [...new Set([...states, "disabled"])];
  return states;
}

function compareRoles(a: string, b: string): number {
  const ia = PREFERRED_ROLES.indexOf(a);
  const ib = PREFERRED_ROLES.indexOf(b);
  if (ia >= 0 && ib >= 0) return ia - ib;
  if (ia >= 0) return -1;
  if (ib >= 0) return 1;
  return a.localeCompare(b);
}

function formatRowLabel(
  dims: { key: string }[],
  combo: Record<string, string | boolean>,
): string {
  const parts: string[] = [];
  for (const dim of dims) {
    const val = combo[dim.key];
    if (val === undefined) continue;
    if (typeof val === "boolean") {
      if (val) parts.push(optionLabel(dim.key));
    } else {
      parts.push(String(val));
    }
  }
  const text = parts.length > 0 ? parts.join(", ") : "Default";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function bindingGrids(
  c: ComponentInfo,
  usage: UsageIndex,
  tokens: TokenEntry[],
  colorScheme: "light" | "dark",
  scale: "desktop" | "mobile",
): BindingGrids {
  const byToken = new Map(tokens.map((t) => [t.name, t]));
  const sourceRows: SourceRow[] = [];

  for (const [token, entry] of Object.entries(usage)) {
    for (const use of entry.usedBy) {
      if (use.component !== c.name) continue;
      const t = byToken.get(token);
      const mode =
        t?.modes[colorScheme] ??
        t?.modes.light ??
        t?.modes[scale] ??
        t?.modes.desktop ??
        t?.modes.any;
      const scaleMode =
        t?.modes[scale] ?? t?.modes.desktop ?? t?.modes.any ?? mode;
      const options = (use.options ?? {}) as Record<string, RawOptionValue>;
      sourceRows.push({
        idx: sourceRows.length,
        token,
        part: use.part,
        context: use.context,
        options,
        hasOptions: Object.keys(options).length > 0,
        value: mode?.hex ?? mode?.value ?? "",
        scaleValue: scaleMode?.value ?? mode?.hex ?? mode?.value ?? "",
        swatch: mode?.hex ? mode.value : undefined,
        hex: mode?.hex,
      });
    }
  }

  const covered = new Set<number>();
  const colors = buildColorGrid(c, sourceRows, covered);
  const sizes = buildSizeGrid(c, sourceRows, covered);
  return { colors, sizes, covered: covered.size, total: sourceRows.length };
}

function buildColorGrid(
  c: ComponentInfo,
  sourceRows: SourceRow[],
  covered: Set<number>,
): ColorGrid | null {
  const colorRows = sourceRows.filter((r) => Boolean(r.hex));
  if (colorRows.length === 0) return null;

  const conditioned = colorRows.filter((r) => r.hasOptions);
  const pool = conditioned.length > 0 ? conditioned : colorRows;

  const usedCols = new Set<string>();
  for (const r of pool) {
    for (const col of columnsForRow(r.options)) usedCols.add(col);
  }
  const baseStates = statesOf(c);
  const orderedStates = [
    ...baseStates.filter((s) => s !== "disabled"),
    ...(baseStates.includes("disabled") ? ["disabled"] : []),
  ];
  const extraCols = [...usedCols]
    .filter((s) => !orderedStates.includes(s))
    .sort();
  const colIds = [...orderedStates, ...extraCols].filter((s) =>
    usedCols.has(s),
  );
  if (colIds.length < 2) return null;

  interface Dimension {
    key: string;
    values: (string | boolean | undefined)[];
    declared: (string | boolean)[];
    optional: boolean;
  }

  const dims: Dimension[] = [];
  for (const [key, spec] of Object.entries(c.options)) {
    if (SKIP_COLOR_KEYS.has(key)) continue;
    const declared: (string | boolean)[] = spec.values?.length
      ? spec.values.map((v) => String(v.value))
      : spec.type === "boolean"
        ? [false, true]
        : [];
    if (declared.length < 2) continue;

    const pinnedVals = new Set<string | boolean>();
    let hasOmitted = false;
    for (const r of pool) {
      if (!(key in r.options)) {
        hasOmitted = true;
        continue;
      }
      const list = asList(r.options[key]).map((v) =>
        typeof v === "boolean" ? v : String(v),
      );
      if (list.length < declared.length) {
        for (const v of list) pinnedVals.add(v);
      }
    }
    if (pinnedVals.size === 0) continue;

    // Ignore booleans that only ever pin their default (e.g. isLabelHidden: false, isPending: false).
    if (spec.type === "boolean" && pinnedVals.size === 1) {
      const def = c.optionDefaults?.[key] ?? spec.default ?? false;
      if ([...pinnedVals][0] === def) continue;
    }

    if (spec.type === "boolean") {
      dims.push({ key, values: [false, true], declared, optional: false });
    } else {
      const def = c.optionDefaults?.[key] ?? spec.default;
      const optional = def === undefined && hasOmitted;
      dims.push({
        key,
        values: optional ? [undefined, ...declared] : [...declared],
        declared,
        optional,
      });
    }
  }

  let combos: Record<string, string | boolean>[] = [{}];
  for (const dim of dims) {
    const next: Record<string, string | boolean>[] = [];
    for (const combo of combos) {
      for (const value of dim.values) {
        if (value === undefined) next.push({ ...combo });
        else next.push({ ...combo, [dim.key]: value });
      }
    }
    combos = next;
  }

  const validCombos = combos.filter((combo) => {
    const opts = { ...(c.optionDefaults ?? {}), ...combo };
    return !constraintsFor(c, opts).some((entry) => entry.broken);
  });
  if (validCombos.length === 0 || validCombos.length > MAX_COLOR_ROWS)
    return null;

  const candidateRoles = [...new Set(pool.map((r) => r.context))].sort(
    compareRoles,
  );
  const activeRoles = new Set<string>();
  const rows: ColorGrid["rows"] = [];

  for (const combo of validCombos) {
    const cells: Record<string, GridToken[]> = {};
    for (const col of colIds) {
      const cellTokens: GridToken[] = [];
      for (const role of candidateRoles) {
        let best: SourceRow | null = null;
        let bestScore = -1;
        for (const r of pool) {
          if (r.context !== role) continue;
          if (!columnsForRow(r.options).includes(col)) continue;
          let ok = true;
          let score = 0;
          if (col === "disabled") {
            if (r.options.isDisabled === true) score += 2;
            else if (Array.isArray(r.options.isDisabled)) score += 1;
          } else {
            if ("state" in r.options) score += 2;
            else if (r.options.isDisabled === false) score += 1;
          }
          for (const dim of dims) {
            const comboVal = combo[dim.key];
            if (!(dim.key in r.options)) {
              if (dim.optional && comboVal !== undefined) {
                ok = false;
                break;
              }
              continue;
            }
            const list = asList(r.options[dim.key]).map((v) =>
              typeof v === "boolean" ? v : String(v),
            );
            if (list.length >= dim.declared.length) continue;
            if (comboVal === undefined || !list.includes(comboVal)) {
              ok = false;
              break;
            }
            score += 2;
          }
          if (!ok) continue;
          for (const [k, v] of Object.entries(r.options)) {
            if (SKIP_COLOR_KEYS.has(k) || dims.some((d) => d.key === k))
              continue;
            if (!Array.isArray(v)) score += 0.5;
          }
          if (score > bestScore) {
            bestScore = score;
            best = r;
          }
        }
        if (best) {
          cellTokens.push({
            role,
            token: best.token,
            value: best.value,
            swatch: best.swatch,
          });
          activeRoles.add(role);
          covered.add(best.idx);
        }
      }
      if (cellTokens.length > 0) cells[col] = cellTokens;
    }

    if (Object.keys(cells).length > 0) {
      const key =
        dims.map((d) => `${d.key}=${String(combo[d.key] ?? "")}`).join("|") ||
        "default";
      rows.push({
        key,
        label: formatRowLabel(dims, combo),
        options: combo,
        cells,
      });
    }
  }

  if (rows.length === 0) return null;
  return {
    columns: colIds.map((id) => ({ id, label: stateLabel(id) })),
    roles: candidateRoles.filter((r) => activeRoles.has(r)),
    rows,
  };
}

function buildSizeGrid(
  c: ComponentInfo,
  sourceRows: SourceRow[],
  covered: Set<number>,
): SizeGrid | null {
  const sizeRows = sourceRows.filter((r) => "size" in r.options);
  if (sizeRows.length === 0) return null;

  const declaredSizes = sizesOf(c);
  const seenSizes = new Set<string>();
  const rowMap = new Map<
    string,
    { key: string; label: string; cells: Record<string, GridToken> }
  >();

  for (const r of sizeRows) {
    const sizes = asList(r.options.size).map(String);
    const extras = Object.entries(r.options)
      .filter(([k]) => k !== "size")
      .sort(([a], [b]) => a.localeCompare(b));
    const extraKey = extras
      .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
      .join("&");
    const key = `${r.part ?? ""}|${r.context}|${extraKey}`;
    const suffix = extras.length
      ? ` (${extras.map(([k, v]) => `${optionLabel(k)} ${Array.isArray(v) ? v.join("/") : String(v)}`).join(", ")})`
      : "";
    const label = `${r.context}${suffix}`;
    let entry = rowMap.get(key);
    if (!entry) {
      entry = { key, label, cells: {} };
      rowMap.set(key, entry);
    }
    for (const sz of sizes) {
      seenSizes.add(sz);
      entry.cells[sz] = {
        role: r.context,
        token: r.token,
        value: r.scaleValue,
        swatch: r.swatch,
      };
    }
    covered.add(r.idx);
  }

  const columns = [
    ...declaredSizes.filter((sz) => seenSizes.has(sz)),
    ...[...seenSizes].filter((sz) => !declaredSizes.includes(sz)).sort(),
  ];
  if (columns.length === 0 || rowMap.size === 0) return null;

  return {
    columns,
    rows: [...rowMap.values()].sort((a, b) => a.label.localeCompare(b.label)),
  };
}
