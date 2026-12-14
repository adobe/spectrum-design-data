// Copyright 2026 Adobe. All rights reserved.
/**
 * Scores how closely Studio's generated tokens match the semantic tokens
 * sheet's color tab (rows 3-303). The sheet is the intended future state, so
 * this measures progress towards it; it is a report, not an alignment gate.
 */

export const TARGET_FIRST_LINE = 3;
export const TARGET_LAST_LINE = 303;

export type SheetRow = {
  line: number;
  name: string;
  light: string;
  dark: string;
};
export type Mode = "light" | "dark";
export type StudioToken = {
  value: unknown;
  nameOverridden?: boolean;
  valueOverridden?: boolean;
  manual?: boolean;
};
export type StudioTokens = Record<Mode, Map<string, StudioToken>>;

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

/** Every named row in the sheet, keyed by name, with its file line. */
export function sheetRows(text: string): SheetRow[] {
  return parseCsv(text)
    .map(([name = "", light = "", dark = ""], index) => ({
      line: index + 1,
      name: name.trim(),
      light: light.trim(),
      dark: dark.trim(),
    }))
    .filter((row) => row.line > 2 && row.name);
}

export function normalizeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s/]+/g, "-");
}

/** Colors compare as rounded RGBA; numbers numerically; anything else as text. */
export function normalizeValue(value: unknown): string | undefined {
  if (typeof value === "number") return `n:${Number(value.toFixed(4))}`;
  if (typeof value !== "string")
    return value == null ? undefined : JSON.stringify(value);
  const text = value.trim().toLowerCase();
  if (/^-?\d*\.?\d+$/.test(text)) return `n:${Number(Number(text).toFixed(4))}`;
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1];
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full =
      hex.length <= 4 ? [...hex].map((digit) => digit + digit).join("") : hex;
    const channels = [0, 2, 4].map((at) =>
      parseInt(full.slice(at, at + 2), 16),
    );
    const alpha = full.length === 8 ? parseInt(full.slice(6), 16) / 255 : 1;
    return rgba(channels, alpha);
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(text)?.[1];
  if (rgb) {
    const parts = rgb.split(/[\s,/]+/).filter(Boolean);
    const channels = parts.slice(0, 3).map(Number);
    const alphaText = parts[3];
    const alpha =
      alphaText === undefined
        ? 1
        : alphaText.endsWith("%")
          ? Number(alphaText.slice(0, -1)) / 100
          : Number(alphaText);
    if (
      channels.length === 3 &&
      channels.every(Number.isFinite) &&
      Number.isFinite(alpha)
    )
      return rgba(channels, alpha);
  }
  return `t:${text}`;
}

function rgba(channels: number[], alpha: number) {
  return `rgba:${channels.map((channel) => Math.round(channel)).join(",")},${Number(alpha.toFixed(2))}`;
}

const referenceName = (value: string) => /^\{(.+)\}$/.exec(value)?.[1]?.trim();

/**
 * The value a target should have in one mode, normalized. Sheet aliases are
 * followed through the sheet. The chain ends at a primitive (such as blue-900),
 * which takes Studio's generated value so Foundations differences do not count
 * against Styles; a literal in the target row itself is compared as written.
 */
export function expectedValue(
  name: string,
  mode: Mode,
  sheet: Map<string, SheetRow>,
  studio: StudioTokens,
): { value?: string; unresolved?: string } {
  const seen = new Set<string>();
  const raw = sheet.get(normalizeName(name))?.[mode];
  if (!raw) return {};
  for (let reference = referenceName(raw); reference; ) {
    const key = normalizeName(reference);
    if (seen.has(key)) return { unresolved: `${reference} (circular)` };
    seen.add(key);
    const next = sheet.get(key)?.[mode];
    if (next && referenceName(next)) {
      reference = referenceName(next);
      continue;
    }
    const token = studio[mode].get(key);
    if (token) return { value: normalizeValue(token.value) };
    if (next) return { value: normalizeValue(next) };
    return { unresolved: reference };
  }
  return { value: normalizeValue(raw) };
}

export type ScoreReport = {
  targets: number;
  present: number;
  missing: string[];
  valueMatches: number;
  valueChecks: number;
  wrongValues: {
    name: string;
    mode: Mode;
    expected: string;
    actual?: string;
  }[];
  unresolved: { name: string; mode: Mode; reference: string }[];
  overridden: string[];
};

export function scoreStyles(
  sheetText: string,
  studio: StudioTokens,
): ScoreReport {
  const rows = sheetRows(sheetText);
  const sheet = new Map(rows.map((row) => [normalizeName(row.name), row]));
  const targets = rows.filter(
    (row) => row.line >= TARGET_FIRST_LINE && row.line <= TARGET_LAST_LINE,
  );
  const report: ScoreReport = {
    targets: targets.length,
    present: 0,
    missing: [],
    valueMatches: 0,
    valueChecks: 0,
    wrongValues: [],
    unresolved: [],
    overridden: [],
  };
  for (const target of targets) {
    const key = normalizeName(target.name);
    const tokens = (["light", "dark"] as const).map((mode) =>
      studio[mode].get(key),
    );
    if (!tokens.some(Boolean)) {
      report.missing.push(target.name);
      continue;
    }
    report.present++;
    if (
      tokens.some(
        (token) =>
          token?.nameOverridden || token?.valueOverridden || token?.manual,
      )
    )
      report.overridden.push(target.name);
    for (const mode of ["light", "dark"] as const) {
      const expected = expectedValue(target.name, mode, sheet, studio);
      if (expected.unresolved !== undefined) {
        report.unresolved.push({
          name: target.name,
          mode,
          reference: expected.unresolved,
        });
        continue;
      }
      if (expected.value === undefined) continue;
      report.valueChecks++;
      const actual = normalizeValue(studio[mode].get(key)?.value);
      if (actual === expected.value) report.valueMatches++;
      else
        report.wrongValues.push({
          name: target.name,
          mode,
          expected: expected.value,
          actual,
        });
    }
  }
  return report;
}

export function formatScore(report: ScoreReport, detail = 20): string {
  const percent = (part: number, whole: number) =>
    whole ? `${Math.round((part / whole) * 1000) / 10}%` : "n/a";
  const list = (items: string[]) =>
    items
      .slice(0, detail)
      .map((item) => `  - ${item}`)
      .concat(
        items.length > detail ? [`  … and ${items.length - detail} more`] : [],
      );
  return [
    `Styles vs. sheet color tab (lines ${TARGET_FIRST_LINE}-${TARGET_LAST_LINE})`,
    `Names present: ${report.present}/${report.targets} (${percent(report.present, report.targets)})`,
    `Values matching: ${report.valueMatches}/${report.valueChecks} (${percent(report.valueMatches, report.valueChecks)})`,
    `Values not checkable (reference Studio does not have): ${report.unresolved.length}`,
    `Present tokens that rely on hand overrides: ${report.overridden.length}`,
    ...(report.missing.length
      ? ["Missing names:", ...list(report.missing)]
      : []),
    ...(report.wrongValues.length
      ? [
          "Wrong values:",
          ...list(
            report.wrongValues.map(
              (entry) =>
                `${entry.name} (${entry.mode}): expected ${entry.expected}, got ${entry.actual ?? "nothing"}`,
            ),
          ),
        ]
      : []),
    ...(report.unresolved.length
      ? [
          "Not checkable:",
          ...list(
            report.unresolved.map(
              (entry) => `${entry.name} (${entry.mode}) → ${entry.reference}`,
            ),
          ),
        ]
      : []),
    ...(report.overridden.length
      ? ["Hand overrides:", ...list(report.overridden)]
      : []),
  ].join("\n");
}

export function isComplete(report: ScoreReport): boolean {
  return (
    report.missing.length === 0 &&
    report.wrongValues.length === 0 &&
    report.unresolved.length === 0 &&
    report.overridden.length === 0
  );
}
