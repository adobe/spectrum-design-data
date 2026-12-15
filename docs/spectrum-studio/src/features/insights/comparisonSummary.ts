// Copyright 2026 Adobe. All rights reserved.
import type { AnalysisReport } from "../design-data/comparison";
import { canonicalJson } from "../design-data/canonicalJson";
import { foundationValueType } from "../design-data/foundationValues";
import type { ManifestComparisonResult } from "../design-data/manifestComparison";
import {
  summarizeModeResults,
  type ModeSelection,
} from "../design-data/modeResults";

export interface ComparisonGroup {
  id: string;
  label: string;
  foundation?: string;
  modes?: ModeSelection;
  counts: Record<string, number>;
  total: number;
  recordIds: string[];
}

export const comparisonLabels: Record<string, string> = {
  changed: "Changed records",
  inherited: "Unchanged inherited records",
  pass: "Pass",
  acceptable: "Acceptable",
  fail: "Fail",
  unassessable: "Unable to evaluate",
};

export function authoringSummary(report: AnalysisReport, stale = false) {
  const assessment = report.colorOpacity;
  if (!assessment) return [];
  const assessable =
    !stale &&
    assessment.exactPercent !== null &&
    !assessment.resolution.app?.error &&
    !assessment.resolution.reference?.error;
  const groups: ComparisonGroup[] = [];
  for (const foundation of [
    ...new Set(assessment.concepts.map((row) => row.type)),
  ]) {
    const concepts = assessment.concepts.filter(
      (row) => row.type === foundation,
    );
    const rows = concepts.flatMap((row) => row.rows);
    const counts = { pass: 0, acceptable: 0, fail: 0, unassessable: 0 };
    for (const row of rows) counts[assessable ? row.verdict : "unassessable"]++;
    groups.push({
      id: canonicalJson(["foundation", foundation]),
      label: foundation,
      foundation,
      counts,
      total: rows.length,
      recordIds: rows.map((row) => row.reference.identity ?? row.reference.id),
    });
  }
  for (const row of summarizeModeResults(assessment.concepts, assessable))
    groups.push({
      id: row.id,
      label: `${row.axis}: ${row.mode ?? "Not mode-specific"}`,
      modes: { [row.axis]: row.mode },
      counts: row.counts,
      total: row.values,
      recordIds: [],
    });
  return groups;
}

export function manifestSummary(
  result: ManifestComparisonResult,
  stale = false,
) {
  if (!result.assessable || stale) return [];
  const changed = new Set([
    ...result.changes
      .filter((row) => row.layer === "token")
      .map((row) => row.id),
    ...result.resolvedIds,
  ]);
  const axes = [
    ...new Set(result.records.flatMap((row) => Object.keys(row.context ?? {}))),
  ].sort();
  const groups = new Map<string, ComparisonGroup>();
  for (const record of result.records) {
    if (!record.identity) continue;
    const foundation = foundationValueType(record) ?? "Unclassified";
    const selections: Omit<
      ComparisonGroup,
      "counts" | "total" | "recordIds"
    >[] = [
      {
        id: canonicalJson(["foundation", foundation]),
        label: foundation,
        foundation,
      },
    ];
    for (const axis of axes) {
      const value = record.context?.[axis];
      const modes =
        typeof value === "string"
          ? [value]
          : Array.isArray(value)
            ? value
            : [null];
      for (const mode of modes)
        selections.push({
          id: canonicalJson(["mode", axis, mode]),
          label: `${axis}: ${mode ?? "Not mode-specific"}`,
          modes: { [axis]: mode },
        });
    }
    for (const selection of selections) {
      let group = groups.get(selection.id);
      if (!group) {
        group = {
          ...selection,
          counts: { changed: 0, inherited: 0 },
          total: 0,
          recordIds: [],
        };
        groups.set(selection.id, group);
      }
      if (group.recordIds.includes(record.identity)) continue;
      group.recordIds.push(record.identity);
      group.counts[changed.has(record.identity) ? "changed" : "inherited"]++;
      group.total++;
    }
  }
  return [...groups.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "en"),
  );
}

export function selectComparisonGroup(
  groups: ComparisonGroup[],
  selection: { foundation?: string; modes?: ModeSelection },
) {
  return groups.find((group) =>
    selection.foundation
      ? group.foundation === selection.foundation
      : selection.modes &&
        canonicalJson(group.modes) === canonicalJson(selection.modes),
  );
}
