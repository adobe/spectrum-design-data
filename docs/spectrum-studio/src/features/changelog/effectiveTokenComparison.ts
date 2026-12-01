// Copyright 2026 Adobe. All rights reserved.
import type { EditSessionSnapshot } from "../edit-session/state";
import {
  canonicalAliasRows,
  completeAliasSource,
  type CanonicalAliasRow,
} from "../tokens/aliasTargets";
import { buildTshirtArtifacts } from "../design-data/tshirtArtifacts";
import { sourceValuePreview } from "../tokens/valuePreview";
import {
  canonicalTokenModeKey,
  tokenValueText,
  type BrowserToken,
} from "../tokens/browserModel";
import { modePairs } from "../tokens/tokenAssignments";
import type { TokenComparison } from "./tokenComparison";
import type { AuthoringComparison } from "./registry";
import type { ChangeField } from "./changes";
import { sameValue, type SourcePath } from "./contract";
import { buildStylesForSource } from "../styles/artifacts";
import { modeCombinationCount, modeSelections } from "../modes/combinations";

const inventories = new WeakMap<EditSessionSnapshot, CanonicalAliasRow[]>();

/** Every full mode context an owner-scoped context covers, so a reset can target one exactly. */
function fullContexts(snapshot: EditSessionSnapshot, context: string) {
  const seed = Object.fromEntries(modePairs(context));
  const axes = snapshot.modeSets.filter(
    (axis) => axis.modes.length && seed[axis.id] === undefined,
  );
  if (modeCombinationCount(axes) > 4096)
    throw new Error(
      "Too many authored mode combinations to assess Changes. No values were omitted.",
    );
  return modeSelections(axes, seed).map((selection) => {
    const key = canonicalTokenModeKey(selection);
    return {
      key,
      label:
        modePairs(key)
          .map(([setId, modeId]) => {
            const set = snapshot.modeSets.find((axis) => axis.id === setId);
            return `${set?.name ?? setId}: ${set?.modes.find((mode) => mode.id === modeId)?.name ?? modeId}`;
          })
          .join(" / ") || "Default",
    };
  });
}

/** Where a manual value change lives in the authored source, so its Changes row can be reset alone. */
export function manualValueAddress(
  working: EditSessionSnapshot,
  id: string,
  token: BrowserToken | undefined,
  editKey: string | undefined,
): ChangeField["address"] {
  const staticScale = token?.dataVis?.static
    ? working.colorSystem.dataVisScales.find(
        (scale) => scale.id === token.dataVis?.scaleId,
      )
    : undefined;
  const staticColor =
    staticScale?.kind === "categorical"
      ? staticScale.staticColors?.find(
          (color) => color.id === token?.dataVis?.memberId,
        )
      : undefined;
  if (staticColor?.overrideValue !== undefined)
    return {
      path: [
        "colorSystem",
        "dataVisScales",
        { key: "id", id: staticScale!.id },
        "staticColors",
        { key: "id", id: staticColor.id },
        "overrideValue",
      ],
      expected: staticColor.overrideValue,
    };
  if (token?.dataVis?.static) return undefined;
  const edit = editKey && working.browserTokenEdits?.[id]?.values[editKey];
  if (edit)
    return {
      path: ["browserTokenEdits", id, "values", editKey!],
      expected: edit,
    };
  const legacy = working.tokenOverrides[id];
  return legacy?.value !== undefined
    ? { path: ["tokenOverrides", id, "value"], expected: legacy.value }
    : undefined;
}
function inventory(snapshot: EditSessionSnapshot) {
  const cached = inventories.get(snapshot);
  if (cached) return cached;
  const styles = buildStylesForSource(snapshot);
  if (styles.issues.length)
    throw new Error(styles.issues.map((issue) => issue.message).join(" "));
  const rows = canonicalAliasRows(
    completeAliasSource(snapshot),
    buildTshirtArtifacts(snapshot),
    "preserve-for-review",
  );
  const blocked = rows.find((row) => row.outputError);
  if (blocked?.outputError) throw blocked.outputError;
  inventories.set(snapshot, rows);
  return rows;
}

type AlignedRows = [
  CanonicalAliasRow | undefined,
  CanonicalAliasRow | undefined,
];

// When owning modes change (for example, component size scaling is turned off),
// compare each value on the combined scope so unchanged contexts stay unchanged.
function alignContexts(
  left: Map<string, CanonicalAliasRow> | undefined,
  right: Map<string, CanonicalAliasRow> | undefined,
): Map<string, AlignedRows> {
  const aligned = new Map<string, AlignedRows>();
  const leftKeys = [...(left?.keys() ?? [])],
    rightKeys = [...(right?.keys() ?? [])];
  const sameScope =
    leftKeys.length === rightKeys.length &&
    leftKeys.every((key) => right!.has(key));
  if (!left || !right || sameScope) {
    for (const key of new Set([...leftKeys, ...rightKeys]))
      aligned.set(key, [left?.get(key), right?.get(key)]);
    return aligned;
  }
  const matched = new Set<string>();
  for (const leftKey of leftKeys)
    for (const rightKey of rightKeys) {
      const merged: Record<string, string> = Object.fromEntries(
        modePairs(leftKey),
      );
      if (
        modePairs(rightKey).some(
          ([axis, mode]) => merged[axis] !== undefined && merged[axis] !== mode,
        )
      )
        continue;
      for (const [axis, mode] of modePairs(rightKey)) merged[axis] = mode;
      aligned.set(canonicalTokenModeKey(merged), [
        left.get(leftKey),
        right.get(rightKey),
      ]);
      matched.add(`l:${leftKey}`).add(`r:${rightKey}`);
    }
  for (const key of leftKeys)
    if (!matched.has(`l:${key}`)) aligned.set(key, [left.get(key), undefined]);
  for (const key of rightKeys)
    if (!matched.has(`r:${key}`))
      aligned.set(key, [aligned.get(key)?.[0], right.get(key)]);
  return aligned;
}

export function hasEffectiveTokenEdits(...snapshots: EditSessionSnapshot[]) {
  return snapshots.some(
    (snapshot) =>
      !!snapshot.styles?.recipes.length ||
      !!snapshot.styles?.colorRoles.length ||
      Object.values(snapshot.browserTokenEdits ?? {}).some(
        (edit) =>
          edit.authoring &&
          (Object.keys(edit.authoring.assignments).length > 0 ||
            Object.keys(edit.authoring).some(
              (key) => key !== "identity" && key !== "assignments",
            )),
      ),
  );
}

export function compareEffectiveTokens(
  shipped: EditSessionSnapshot,
  working: EditSessionSnapshot,
  authored: AuthoringComparison,
  semantic: boolean,
  /** Authored source paths a token value derives from, so Changes can name its upstream edits. */
  dependencies?: (token: BrowserToken, context: string) => SourcePath[],
): TokenComparison {
  const group = (snapshot: EditSessionSnapshot) => {
    const result = new Map<string, Map<string, CanonicalAliasRow>>();
    for (const row of inventory(snapshot).filter(
      (row) => (!!row.token.semantic || !!row.token.style) === semantic,
    )) {
      const contexts =
        result.get(row.token.id) ?? new Map<string, CanonicalAliasRow>();
      contexts.set(row.context, row);
      result.set(row.token.id, contexts);
    }
    return result;
  };
  const before = group(shipped),
    after = group(working);
  const result: TokenComparison = { items: [], records: [] };
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const left = before.get(id),
      right = after.get(id);
    const original = left?.values().next().value?.token;
    const latest = right?.values().next().value?.token;
    const token = latest ?? original!;
    const styleRecipeIds = new Set(
      [original?.style?.recipeId, latest?.style?.recipeId].filter(
        (id) => id !== undefined,
      ),
    );
    const styleRuleIds = new Set(
      [shipped, working].flatMap((snapshot) =>
        (snapshot.styles?.recipes ?? [])
          .filter((recipe) => styleRecipeIds.has(recipe.id))
          .flatMap((recipe) =>
            recipe.applications.map((application) => application.ruleId),
          ),
      ),
    );
    const edit = working.browserTokenEdits?.[id];
    const fields: ChangeField[] = [];
    for (const [label, property, a, b] of [
      ["Name", "classification", original?.name, latest?.name],
      [
        "Description",
        "description",
        original?.description,
        latest?.description,
      ],
      ["Status", "status", original?.status, latest?.status],
      [
        "Classification",
        "classification",
        original?.projection?.classification,
        latest?.projection?.classification,
      ],
      ["Lifecycle", "lifecycle", original?.lifecycle, latest?.lifecycle],
    ] as const) {
      if (sameValue(a, b)) continue;
      const nested = property === "classification" || property === "lifecycle";
      const expected = nested ? edit?.authoring?.[property] : edit?.[property];
      fields.push({
        id: property === "classification" ? label : property,
        key: label,
        before: typeof a === "object" ? JSON.stringify(a) : a,
        after: typeof b === "object" ? JSON.stringify(b) : b,
        ...(expected !== undefined && {
          address: {
            path: nested
              ? ["browserTokenEdits", id, "authoring", property]
              : ["browserTokenEdits", id, property],
            expected,
          },
        }),
      });
    }
    const modeValues = [];
    const dependencyPaths: SourcePath[] = [];
    let manuallyOverridden = false,
      referenceChanged = false;
    for (const [context, [oldRow, nextRow]] of alignContexts(left, right)) {
      const old = oldRow?.token,
        next = nextRow?.token;
      if (next && dependencies)
        dependencyPaths.push(...dependencies(next, context));
      const changed = !sameValue(
        old?.literalShadows ?? old?.value,
        next?.literalShadows ?? next?.value,
      );
      modeValues.push({ valueId: `${id}:${context}`, changed });
      manuallyOverridden ||= !!next?.valueOverridden;
      const reference = old?.referenceId !== next?.referenceId;
      referenceChanged ||= reference;
      const selected = new Map(modePairs(context));
      const assignmentKey = Object.keys(edit?.authoring?.assignments ?? {})
        .filter((key) =>
          modePairs(key).every(([axis, mode]) => selected.get(axis) === mode),
        )
        .sort((a, b) => modePairs(b).length - modePairs(a).length)[0];
      const address =
        assignmentKey === undefined
          ? manualValueAddress(working, id, next, next?.modeKey ?? context)
          : {
              path: [
                "browserTokenEdits",
                id,
                "authoring",
                "assignments",
                assignmentKey,
              ],
              expected: edit!.authoring!.assignments[assignmentKey],
            };
      const label =
        modePairs(context)
          .map(([axisId, modeId]) => {
            const axis = working.modeSets.find((axis) => axis.id === axisId);
            return (
              axis?.modes.find((mode) => mode.id === modeId)?.name ?? modeId
            );
          })
          .join(" / ") || "Default";
      if (changed) {
        const contexts = fullContexts(working, context);
        fields.push({
          id: `value:${context}`,
          key: "Value",
          context: { key: context, label },
          before: old && tokenValueText(old),
          after: next && tokenValueText(next),
          generated: !next?.valueOverridden && !next?.lifecycle?.frozen,
          address,
          tokenValue: {
            tokenId: id,
            modeKey: contexts[0]?.key ?? context,
            shippedValue: old?.value,
            contexts,
          },
          ...(old && { beforePreview: sourceValuePreview(old) }),
          ...(next && { afterPreview: sourceValuePreview(next) }),
        });
      }
      if (reference)
        fields.push({
          id: `reference:${context}`,
          key: "Reference",
          context: { key: context, label },
          before: old?.referenceName,
          after: next?.referenceName,
          address,
        });
      if (next?.valueOverridden && !old?.valueOverridden)
        fields.push({
          id: `override:${context}`,
          key: "Manual override",
          before: "No",
          after: "Yes",
          context: { key: context, label },
          address,
        });
    }
    result.records.push({
      tokenId: id,
      tier: semantic ? "semantic" : "primitive",
      category: semantic
        ? "structures"
        : token.type === "colors"
          ? "color"
          : token.type,
      modeValues,
      nameChanged: original?.name !== latest?.name,
      referenceChanged,
      metadataChanged:
        !sameValue(original?.lifecycle, latest?.lifecycle) ||
        original?.description !== latest?.description ||
        original?.status !== latest?.status ||
        !sameValue(
          original?.projection?.classification,
          latest?.projection?.classification,
        ),
      manuallyOverridden,
    });
    if (fields.length)
      result.items.push({
        id,
        conceptId: id,
        topic: "tokens",
        sourceKind: semantic ? "semantic-token" : "token",
        kind: !left
          ? "new"
          : !right
            ? "removed"
            : latest?.status === "deprecated" &&
                original?.status !== "deprecated"
              ? "deprecated"
              : "modified",
        title: token.name,
        fields,
        upstream: authored.groups.flatMap((group) =>
          group.items.flatMap((item) =>
            item.fields.flatMap((field) =>
              field.address &&
              ((field.address.path[0] === "browserTokenEdits" &&
                field.address.path[1] === id) ||
                (field.address.path[0] === "styles" &&
                  field.address.path.some(
                    (part) =>
                      typeof part === "object" &&
                      "id" in part &&
                      styleRecipeIds.has(part.id),
                  )) ||
                (field.address.path[0] === "rules" &&
                  field.address.path.some(
                    (part) =>
                      typeof part === "object" &&
                      "id" in part &&
                      styleRuleIds.has(part.id),
                  )) ||
                dependencyPaths.some((prefix) =>
                  prefix.every((part, index) =>
                    sameValue(part, field.address!.path[index]),
                  ),
                ))
                ? [
                    {
                      title: `${item.title} / ${field.key}`,
                      address: field.address,
                    },
                  ]
                : [],
            ),
          ),
        ),
      });
  }
  return result;
}
