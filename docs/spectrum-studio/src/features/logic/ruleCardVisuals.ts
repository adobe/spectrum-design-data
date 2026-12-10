// Copyright 2026 Adobe. All rights reserved.
import {
  cardVisual,
  referenceCardItem,
  type CardVisual,
  type CardVisualEntry,
} from "../authoringCardVisuals";
import type { ColorSystemDocument } from "../color-system/model";
import type { ModeSet } from "../modes/model";
import type { ScaleType } from "../scales/scaleType";
import type { PrimitiveReference } from "../tokens/primitiveReferences";
import { createValuePreview, unavailablePreview } from "../tokens/valuePreview";
import {
  RULE_VALUE_TYPES,
  referenceValueType,
  ruleAppliesTo,
  type RuleValueType,
} from "./applicability";
import {
  evaluateConditionalRule,
  type ConditionSource,
  type OffsetToken,
} from "./conditional";
import {
  conditionalColorTokens,
  conditionalResultToken,
} from "./conditionalPreview";
import { generatorSizeKey } from "./generator";
import type {
  ConditionalRule,
  Rule,
  RuleConditionNode,
  TshirtSizingRule,
} from "./model";
import { tshirtMappings } from "./tshirt";

function message(failure: unknown) {
  return failure instanceof Error ? failure.message : String(failure);
}

/** The value types a rule covers, in the shared value-type order. */
export function ruleValueTypes(rule: Rule): RuleValueType[] {
  return RULE_VALUE_TYPES.map(({ id }) => id).filter((id) =>
    ruleAppliesTo(rule, id),
  );
}

export interface RuleCardGroup {
  id: string;
  label: string;
  rules: Rule[];
}

/** Groups rules by what they affect: one value type, several, or all. */
export function ruleCardGroups(rules: readonly Rule[]): RuleCardGroup[] {
  const groups = new Map<string, RuleCardGroup>();
  const order: string[] = [
    ...RULE_VALUE_TYPES.map(({ id }) => id),
    "multiple",
    "all",
  ];
  for (const rule of rules) {
    const types = ruleValueTypes(rule);
    const single = RULE_VALUE_TYPES.find(({ id }) => id === types[0]);
    const group =
      rule.applicability?.kind === "specific" && types.length === 1 && single
        ? { id: single.id, label: single.label }
        : rule.applicability?.kind === "specific" && types.length > 1
          ? { id: "multiple", label: "Multiple value types" }
          : { id: "all", label: "All value types" };
    const existing = groups.get(group.id);
    if (existing) existing.rules.push(rule);
    else groups.set(group.id, { ...group, rules: [rule] });
  }
  return [...groups.values()].sort(
    (left, right) => order.indexOf(left.id) - order.indexOf(right.id),
  );
}

/** A view-only choice of what a rule preview draws with; never saved. */
export interface RulePreviewOption {
  id: string;
  label: string;
}

/** One base token per foundation scale the generator covers, in value-type order. */
function generatorAnchors(
  rule: TshirtSizingRule,
  references: readonly PrimitiveReference[],
) {
  return ruleValueTypes(rule).flatMap((type) => {
    const eligible = references.filter(
      (reference) =>
        referenceValueType(reference) === type &&
        !reference.hidden &&
        !reference.error,
    );
    const typeLabel = RULE_VALUE_TYPES.find(({ id }) => id === type)!.label;
    return [...new Set(eligible.map((reference) => reference.sourceId))].map(
      (sourceId) => {
        const source = eligible.filter(
          (reference) => reference.sourceId === sourceId,
        );
        const anchor =
          source.find((reference) => reference.index === 0) ??
          source[Math.floor(source.length / 2)];
        return {
          id: anchor.id,
          label: `${typeLabel} › ${anchor.sourceName ?? sourceId}`,
          anchor,
        };
      },
    );
  });
}

/** The foundation scales a generator preview can step along. */
export function generatorPreviewOptions(
  rule: TshirtSizingRule,
  references: readonly PrimitiveReference[],
): RulePreviewOption[] {
  return generatorAnchors(rule, references).map(({ id, label }) => ({
    id,
    label,
  }));
}

/**
 * A generator's sizes stepped along a real foundation scale, through
 * `tshirtMappings`. Uses the chosen scale's base, or the first covered scale.
 */
export function generatorCardVisual(
  rule: TshirtSizingRule,
  references: readonly PrimitiveReference[],
  context: { rules?: readonly Rule[]; scaleTypes?: readonly ScaleType[] } = {},
  anchorId?: string | null,
): CardVisual {
  const anchors = generatorAnchors(rule, references);
  const anchor = (
    anchors.find((option) => option.id === anchorId) ?? anchors[0]
  )?.anchor;
  if (!anchor) return { status: "empty" };
  try {
    const mappings = tshirtMappings(
      rule,
      anchor,
      references,
      rule.mappings.map((mapping) => generatorSizeKey(mapping.termId)),
      context,
    );
    return cardVisual(
      mappings.map((mapping) => ({
        ...referenceCardItem(mapping.target),
        id: mapping.termId,
        label: `${mapping.size}: ${mapping.target.displayValue}`,
        emphasized: mapping.offset === 0,
      })),
      { limit: mappings.length },
    );
  } catch (failure) {
    return { status: "unavailable", message: message(failure) };
  }
}

function conditionNodes(rule: ConditionalRule) {
  const pending: RuleConditionNode[] = [
    rule.when,
    ...rule.branches.map((branch) => branch.when),
  ];
  const nodes: Extract<RuleConditionNode, { kind: "condition" }>[] = [];
  while (pending.length) {
    const node = pending.shift()!;
    if (node.kind === "group") pending.push(...node.children);
    else nodes.push(node);
  }
  return nodes;
}

export interface ConditionalCardContext {
  color: ColorSystemDocument;
  modeSets: ModeSet[];
  sources: readonly ConditionSource[];
  rules: readonly Rule[];
}

/** A conditional rule's results: one row per mode, one column per output. */
export type RulePreviewMatrix =
  | {
      status: "ready";
      columns: RulePreviewOption[];
      rows: (RulePreviewOption & { cells: CardVisualEntry[] })[];
    }
  | { status: "unavailable"; message: string }
  | { status: "empty" };

/** The color scales a conditional preview can start from. */
export function conditionalPreviewOptions(
  color: ColorSystemDocument,
): RulePreviewOption[] {
  return color.scales.map((scale) => ({ id: scale.id, label: scale.name }));
}

/**
 * Each mode's default color, then the result for each of the rule's outputs.
 * A rule that branches on a mode set draws one row per mode. Starts from the
 * middle of the chosen color scale, or of the first scale.
 */
export function conditionalPreviewMatrix(
  rule: ConditionalRule,
  { color, modeSets, sources, rules }: ConditionalCardContext,
  scaleId?: string | null,
): RulePreviewMatrix {
  if (!ruleAppliesTo(rule, "color") || !color.scales.length)
    return { status: "empty" };
  const nodes = conditionNodes(rule);
  // Match the rule's "is" conditions; categories only named by "is not" stay unset.
  const classification: Record<string, string> = {};
  for (const node of nodes)
    if (
      node.source === "taxonomy" &&
      node.matcher === "is" &&
      !(node.sourceId in classification)
    )
      classification[node.sourceId] = node.valueId;
  const rowSet = modeSets.find((set) =>
    nodes.some((node) => node.source === "mode" && node.sourceId === set.id),
  );
  const defaults = Object.fromEntries(
    modeSets.map((set) => [set.id, set.defaultModeId]),
  );
  const rows = rowSet
    ? rowSet.modes.map((mode) => ({
        id: mode.id,
        label: mode.name,
        modes: { ...defaults, [rowSet.id]: mode.id },
      }))
    : [{ id: "default", label: "Default", modes: defaults }];
  const valueLabel = (sourceId: string, valueIds: string | string[]) =>
    [valueIds]
      .flat()
      .map(
        (valueId) =>
          sources
            .find(
              (source) => source.kind === "taxonomy" && source.id === sourceId,
            )
            ?.values.find((value) => value.id === valueId)?.label ?? valueId,
      )
      .join(", ");
  const outputs = rule.outputs?.length
    ? rule.outputs.map((output) => ({
        id: output.id,
        label:
          Object.entries(output.classification)
            .map(([sourceId, valueId]) => valueLabel(sourceId, valueId))
            .join(" ") || output.id,
        classification: { ...classification, ...output.classification },
      }))
    : [{ id: "result", label: "Result", classification }];
  const scale =
    color.scales.find((item) => item.id === scaleId) ?? color.scales[0];
  try {
    return {
      status: "ready",
      columns: [
        { id: "default", label: "Default" },
        ...outputs.map(({ id, label }) => ({ id, label })),
      ],
      rows: rows.map(({ id, label, modes }) => {
        const tokens: OffsetToken[] = conditionalColorTokens(
          color,
          modeSets,
          modes,
          rules,
        );
        const steps = tokens
          .filter((token) => token.sourceId === scale.id)
          .sort((left, right) => left.index - right.index);
        const anchor = steps[Math.floor(steps.length / 2)];
        if (!anchor) throw new Error("The preview color has no tokens.");
        return {
          id,
          label,
          cells: [
            {
              id: `${id}:default`,
              label: `Default: ${anchor.name}`,
              preview: createValuePreview("color", anchor.value),
            },
            ...outputs.map((output): CardVisualEntry => {
              const evaluation = evaluateConditionalRule(
                rule,
                { classification: output.classification, modes },
                sources,
              );
              if (evaluation.status !== "ready")
                return {
                  id: `${id}:${output.id}`,
                  label: output.label,
                  preview: unavailablePreview(evaluation.issues.join(" ")),
                };
              try {
                const { token } = evaluation.matched
                  ? conditionalResultToken(evaluation, anchor.id, tokens)
                  : { token: anchor };
                return {
                  id: `${id}:${output.id}`,
                  label: token.name,
                  preview: createValuePreview("color", token.value),
                };
              } catch (failure) {
                return {
                  id: `${id}:${output.id}`,
                  label: output.label,
                  preview: unavailablePreview(message(failure)),
                };
              }
            }),
          ],
        };
      }),
    };
  } catch (failure) {
    return { status: "unavailable", message: message(failure) };
  }
}

/** The card's state strip: the preview matrix drawn as a swatch grid. */
export function conditionalCardVisual(
  rule: ConditionalRule,
  context: ConditionalCardContext,
): CardVisual {
  const matrix = conditionalPreviewMatrix(rule, context);
  if (matrix.status !== "ready") return matrix;
  const items = matrix.rows.flatMap((row) => row.cells);
  const unavailable = items.flatMap((item) =>
    item.preview.kind === "unavailable" ? [item.preview.message] : [],
  );
  return {
    status: "ready",
    layout: "swatches",
    columns: matrix.columns.length,
    items,
    unavailable: [...new Set(unavailable)],
  };
}
