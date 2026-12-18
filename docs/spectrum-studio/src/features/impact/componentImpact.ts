// Copyright 2026 Adobe. All rights reserved.
import type {
  ComponentAssignment,
  ComponentsDocument,
} from "../components/model";
import {
  componentTokenCatalog,
  type ComponentToken,
} from "../components/references";
import { exportComponentRecipe } from "../components/recipeExport";
import { canonicalJson } from "../design-data/canonicalJson";
import {
  createNumericValidationStore,
  type EditSessionSnapshot,
} from "../edit-session/state";
import { componentEditorRequest } from "../edit-session/editorPreviewWork";
import type { Ratio } from "./model";
import { ratio } from "./summaries";

export interface ComponentImpactRow {
  id: string;
  name: string;
  /** Values in this component whose effective value changed, out of all of its values. */
  affected: Ratio;
}
export interface ComponentImpactSummary {
  /** Values whose effective value changed, out of all values in all components. */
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
/** Exported values for one editor-built component, keyed by part, property and condition. */
export type EditorValues = ReadonlyMap<string, string>;

function entries(
  document: ComponentsDocument | undefined,
  tokens: ReadonlyMap<string, ComponentToken>,
  editorValues: ReadonlyMap<string, EditorValues> = new Map(),
) {
  const result = new Map<string, Entry>();
  for (const component of document?.components ?? []) {
    const name = component.declaration.displayName;
    for (const row of component.assignments) {
      result.set(`${component.id}/${row.id}`, {
        component: component.id,
        name,
        value: effectiveValue(row, tokens),
      });
    }
    for (const [key, value] of editorValues.get(component.id) ?? [])
      result.set(`${component.id}/editor/${key}`, {
        component: component.id,
        name,
        value,
      });
  }
  return result;
}

/**
 * The values each editor-built component exports: every recipe property
 * entry, every Style token link and when each part is present, so Structure,
 * Style and token edits reach Impact through the same export the output uses.
 */
export function componentEditorValues(
  snapshot: EditSessionSnapshot,
): Map<string, EditorValues> {
  const result = new Map<string, EditorValues>();
  const built = (snapshot.components?.components ?? []).filter(
    (component) => component.editor,
  );
  if (!built.length) return result;
  const store = createNumericValidationStore(snapshot);
  for (const component of built) {
    const editor = component.editor!;
    const exported = exportComponentRecipe(
      component,
      editor,
      undefined,
      componentEditorRequest(store, editor),
    );
    const values = new Map<string, string>();
    const parts = (exported.recipe.parts ?? {}) as Record<
      string,
      { props?: Record<string, unknown> }
    >;
    for (const [part, record] of Object.entries(parts))
      for (const [prop, value] of Object.entries(record?.props ?? {}))
        values.set(`recipe/${part}/${prop}`, canonicalJson(value));
    for (const row of exported.styleRows)
      values.set(
        `style/${row.part}/${row.prop}/${canonicalJson(row.when ?? null)}`,
        row.tokenId,
      );
    for (const [part, present] of Object.entries(exported.presentWhen))
      values.set(`presence/${part}`, canonicalJson(present));
    result.set(component.id, values);
  }
  return result;
}

/**
 * Component impact counts values, not components. Every assignment counts once, so twenty references to one
 * token in one component weigh twenty. A component built in the editor also counts each exported recipe
 * property entry and each Style token link. The denominator is every value in every component, in either the
 * shipped or the working data (additions and removals use the union). A value is affected when it exists on
 * only one side or its effective value differs. Literal values are included in the denominator.
 */
export function summarizeComponentImpact(
  shipped: ComponentsDocument | undefined,
  working: ComponentsDocument | undefined,
  shippedTokens: ReadonlyMap<string, ComponentToken>,
  workingTokens: ReadonlyMap<string, ComponentToken>,
  shippedEditors?: ReadonlyMap<string, EditorValues>,
  workingEditors?: ReadonlyMap<string, EditorValues>,
): ComponentImpactSummary {
  const before = entries(shipped, shippedTokens, shippedEditors),
    after = entries(working, workingTokens, workingEditors);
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
    const shippedTokens = catalog(shipped, shipped.components),
      workingTokens = catalog(working, working.components);
    // Name a missing token before building editor values, which need a valid snapshot.
    entries(shipped.components, shippedTokens);
    entries(working.components, workingTokens);
    return {
      status: "ready",
      summary: summarizeComponentImpact(
        shipped.components,
        working.components,
        shippedTokens,
        workingTokens,
        componentEditorValues(shipped),
        componentEditorValues(working),
      ),
    };
  } catch (failure) {
    return {
      status: "unavailable",
      error: failure instanceof Error ? failure.message : String(failure),
    };
  }
}
