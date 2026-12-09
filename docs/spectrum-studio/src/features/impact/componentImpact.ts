// Copyright 2026 Adobe. All rights reserved.
import type {
  ComponentAssignment,
  ComponentsDocument,
} from "../components/model";
import {
  componentTokenCatalog,
  type ComponentToken,
} from "../components/references";
import { canonicalJson } from "../design-data/canonicalJson";
import type { EditSessionSnapshot } from "../edit-session/state";
import type { Ratio } from "./model";
import { ratio } from "./summaries";
import { computeEditorPreview } from "../edit-session/editorPreviewWork";
import { modeSelections } from "../modes/combinations";

export interface ComponentImpactRow {
  id: string;
  name: string;
  /** Assignments in this component whose effective value changed, out of all of its assignments. */
  affected: Ratio;
}
export interface ComponentImpactSummary {
  /** Assignments whose effective value changed, out of all assignments in all components. */
  affected: Ratio;
  components: ComponentImpactRow[];
}
export type ComponentImpactResult =
  | { status: "ready"; summary: ComponentImpactSummary }
  | { status: "unavailable"; error: string };

/** The value an assignment gives its component: its literal, or the value of the token it references. */
function effectiveValue(
  row: ComponentAssignment,
  tokens: ReadonlyMap<string, ComponentToken>,
): string {
  if ("$ref" in row && row.$ref !== undefined) {
    const token = tokens.get(row.$ref);
    if (!token)
      throw new Error(
        `Component assignment ${row.id} refers to unavailable token ${row.$ref}.`,
      );
    if (token.outputError) throw token.outputError;
    return canonicalJson(token.value);
  }
  return canonicalJson("value" in row ? row.value : null);
}

interface Entry {
  component: string;
  name: string;
  value: string;
}
function entries(
  document: ComponentsDocument | undefined,
  tokens: ReadonlyMap<string, ComponentToken>,
  visual?: ReadonlyMap<string, Entry>,
) {
  const result = new Map<string, Entry>();
  for (const component of document?.components ?? []) {
    for (const row of component.assignments) {
      result.set(`${component.id}/${row.id}`, {
        component: component.id,
        name: component.declaration.displayName,
        value: effectiveValue(row, tokens),
      });
    }
  }
  for (const [key, entry] of visual ?? []) result.set(key, entry);
  if (!visual && document?.components.some((component) => component.visual))
    throw new Error(
      "Component visual impact needs its projected Structure, Style and token values.",
    );
  return result;
}

function visualEntries(
  snapshot: EditSessionSnapshot,
): ReadonlyMap<string, Entry> {
  const result = new Map<string, Entry>();
  const values = new Map<string, Record<string, unknown>>();
  for (const component of snapshot.components?.components ?? []) {
    if (!component.visual) continue;
    for (const selection of modeSelections(
      snapshot.modeSets.filter((axis) => axis.modes.length),
    )) {
      const output = computeEditorPreview({
        kind: "components",
        source: snapshot,
        selectedId: component.id,
        selection,
        overrides: {},
      });
      if (output.kind !== "components")
        throw new Error("Component visual impact projection is unavailable.");
      for (const sample of output.samples)
        for (const [binding, value] of Object.entries(sample.effects)) {
          const key = `${component.id}/visual/${binding}`;
          const contexts = values.get(key) ?? {};
          contexts[`${JSON.stringify(selection)}/${sample.key}`] = value;
          values.set(key, contexts);
          result.set(key, {
            component: component.id,
            name: component.declaration.displayName,
            value: canonicalJson(contexts),
          });
        }
    }
  }
  return result;
}

/**
 * Component impact counts assignments, not components. Every assignment counts once, so twenty references to one
 * token in one component weigh twenty. The denominator is every assignment in every component, in either the
 * shipped or the working data (additions and removals use the union). An assignment is affected when it exists on
 * only one side or its effective value differs. Literal values are included in the denominator.
 */
export function summarizeComponentImpact(
  shipped: ComponentsDocument | undefined,
  working: ComponentsDocument | undefined,
  shippedTokens: ReadonlyMap<string, ComponentToken>,
  workingTokens: ReadonlyMap<string, ComponentToken>,
  visual?: {
    shipped: ReadonlyMap<string, Entry>;
    working: ReadonlyMap<string, Entry>;
  },
): ComponentImpactSummary {
  const before = entries(shipped, shippedTokens, visual?.shipped),
    after = entries(working, workingTokens, visual?.working);
  const rows = new Map<
    string,
    { name: string; affected: number; total: number }
  >();
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(key),
      next = after.get(key);
    const owner = next ?? old!;
    const row = rows.get(owner.component) ?? {
      name: owner.name,
      affected: 0,
      total: 0,
    };
    row.total += 1;
    if (!old || !next || old.value !== next.value) row.affected += 1;
    rows.set(owner.component, row);
  }
  const all = [...rows.values()];
  return {
    affected: ratio(
      all.reduce((sum, row) => sum + row.affected, 0),
      all.reduce((sum, row) => sum + row.total, 0),
    ),
    components: [...rows].map(([id, row]) => ({
      id,
      name: row.name,
      affected: ratio(row.affected, row.total),
    })),
  };
}

function catalog(
  snapshot: EditSessionSnapshot,
  document: ComponentsDocument | undefined,
): ReadonlyMap<string, ComponentToken> {
  // Only build the token list when a component actually references a token.
  const referencesToken = document?.components.some((component) =>
    component.assignments.some(
      (row) => "$ref" in row && row.$ref !== undefined,
    ),
  );
  return referencesToken
    ? new Map(componentTokenCatalog(snapshot).map((token) => [token.id, token]))
    : new Map();
}

/** Missing or unbuildable token data makes the result unavailable; it is never reported as zero impact. */
export function componentImpactForSnapshots(
  shipped: EditSessionSnapshot,
  working: EditSessionSnapshot,
): ComponentImpactResult {
  try {
    return {
      status: "ready",
      summary: summarizeComponentImpact(
        shipped.components,
        working.components,
        catalog(shipped, shipped.components),
        catalog(working, working.components),
        { shipped: visualEntries(shipped), working: visualEntries(working) },
      ),
    };
  } catch (failure) {
    return {
      status: "unavailable",
      error: failure instanceof Error ? failure.message : String(failure),
    };
  }
}
