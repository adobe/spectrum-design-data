// Copyright 2026 Adobe. All rights reserved.
import {
  projectClassification,
  withTaxonomyProjection,
  type Classification,
  type TaxonomyDocument,
} from "../taxonomy/model";
import {
  mergeClassifications,
  hasVariantTokenNaming,
} from "../option-groups/model";
import {
  conditionSources,
  evaluateConditionalRule,
  offsetAvailableToken,
} from "../logic/conditional";
import { ruleAppliesTo } from "../logic/applicability";
import { isStepOutcome, type Rule } from "../logic/model";
import type { ModeSet } from "../modes/model";
import { canonicalTokenModeKey } from "../tokens/browserModel";
import { tokenUuid } from "../tokens/model";
import { PREVIEW_TERM_IDS } from "../tokens/valuePreview";
import { ORDERED_CATEGORY_IDS } from "../taxonomy/orderedVocabulary";
import { concreteColor } from "../color-system/data-vis/colors";
import { serializeOutputColor } from "../color-system/outputSerialization";
import type { ColorOutputSettings } from "../color-system/outputSettings";
import type { TransparentScale } from "../opacity/model";
import { transparentScaleGroupId } from "../opacity/transparentScales";
import {
  STYLE_PROPERTIES,
  type StyleAppearance,
  type StyleColor,
  type StyleProperty,
  type StylePublication,
  type StyleRecipe,
  type StylesDocument,
} from "./model";

export interface StyleReference {
  id: string;
  browserId?: string;
  uuid: string;
  familyId: string;
  index?: number;
  metricId?: string;
  property: StyleProperty;
  name: string;
  value: string | number;
  unit?: string;
  classification?: Classification;
}
export interface StyleContext {
  colorOutput?: ColorOutputSettings;
  selection: Record<string, string>;
  modes: Record<string, string | number>;
  references: StyleReference[];
}
export interface StyleRow {
  conceptId: string;
  recipeId: string;
  key: string;
  name: string;
  classification: Classification;
  property: StyleProperty;
  value: string | number;
  unit: string;
  optionIds: string[];
  familyId?: string;
  outputId?: string;
  referenceId?: string;
  scaleIndex?: number;
  metricId?: string;
  context: Record<string, string | number>;
  /** The mode combination this row was evaluated in. */
  modeKey: string;
  /**
   * Mode key of the emitted row this evaluation belongs to, when that row
   * covers more modes than `modeKey` (`[]` is one row for every mode).
   * Absent means the row is emitted once per `modeKey`.
   */
  rowKey?: string;
  token: { uuid: string; name: Record<string, string | number> } & (
    | { $ref: string; value?: never }
    | { value: string | number; $ref?: never }
  );
}
export interface StyleIssue {
  recipeId: string;
  message: string;
}
export interface StyleArtifacts {
  rows: StyleRow[];
  issues: StyleIssue[];
}
function publicationIndex(publications: readonly StylePublication[]) {
  const index = new Map<string, Map<string, StylePublication>>();
  for (const publication of publications) {
    let recipe = index.get(publication.recipeId);
    if (!recipe) {
      recipe = new Map();
      index.set(publication.recipeId, recipe);
    }
    if (!recipe.has(publication.key)) recipe.set(publication.key, publication);
  }
  return index;
}
/** Stable key that ties one generated Style row to its publication identity. */
export function stylePublicationKey(input: {
  property: StyleProperty;
  optionIds: readonly string[];
  familyId?: string;
  outputId?: string;
  index?: number;
}) {
  return JSON.stringify([
    input.property,
    [...input.optionIds].sort(),
    input.familyId ?? null,
    input.outputId ?? null,
    input.property === "lineHeight" ? (input.index ?? null) : null,
  ]);
}
const propertyValues: Record<StyleProperty, string[]> = {
  color: ["color"],
  fontFamily: ["font-family", "font family"],
  fontWeight: ["font-weight", "font weight"],
  lineHeight: ["unitless line height", "line-height", "line height"],
  borderWidth: ["thickness", "border-width", "width"],
  // Shadow names come from the Attribute term, so no Property term is added.
  shadow: [],
};
/** Rule value type that a Style property's state outputs can shift. */
export function styleRuleValueType(property: StyleProperty) {
  return property === "shadow" ? ("elevation" as const) : ("color" as const);
}
export function styleColorIndex(
  color: Extract<StyleColor, { kind: "families" }>,
  selection: Record<string, string>,
  familyId?: string,
) {
  const modes = color.indexModes;
  const modeId = modes && selection[modes.modeSetId];
  const exception = familyId ? modes?.familyValues?.[familyId] : undefined;
  if (modeId && exception && Object.hasOwn(exception, modeId))
    return exception[modeId];
  return modes && modeId && Object.hasOwn(modes.values, modeId)
    ? modes.values[modeId]
    : color.scaleIndex;
}
/** Rules that can replace a Style's color with one fixed color step. */
function replacesColor(rule: Rule | undefined, every = false) {
  if (rule?.type !== "conditional") return false;
  const outcomes = [
    rule.otherwise,
    ...rule.branches.map((branch) => branch.then),
  ];
  const fixed = (outcome: (typeof outcomes)[number]) =>
    isStepOutcome(outcome) && !!outcome.familyId;
  return every ? outcomes.every(fixed) : outcomes.some(fixed);
}
/** Once a rule replaces the color, color-only variant options no longer matter. */
function colorlessOptionIds(recipe: StyleRecipe, optionIds: readonly string[]) {
  return optionIds.filter((id) => !recipe.differences[id]?.color);
}
/** The color family a Style reads in the selected modes; the publication keeps the authored family. */
export function styleColorFamily(
  color: Extract<StyleColor, { kind: "families" }>,
  familyId: string,
  selection: Record<string, string>,
) {
  const modes = color.indexModes;
  const modeId = modes && selection[modes.modeSetId];
  return modes?.families && modeId && Object.hasOwn(modes.families, modeId)
    ? modes.families[modeId]
    : familyId;
}
function literalValue(
  property: StyleProperty,
  value: string | number,
  settings?: ColorOutputSettings,
) {
  if (property === "color") {
    const color = concreteColor(String(value));
    return settings ? serializeOutputColor(color, settings) : String(value);
  }
  if (property === "fontFamily" && (typeof value !== "string" || !value.trim()))
    throw new Error("Enter a font-family name.");
  if (
    property === "fontWeight" &&
    !(
      typeof value === "number" &&
      Number.isFinite(value) &&
      value >= 1 &&
      value <= 1000
    ) &&
    !["normal", "bold"].includes(String(value))
  )
    throw new Error("Enter a font weight from 1 to 1000, normal or bold.");
  if (
    property === "borderWidth" &&
    !(typeof value === "number" && Number.isFinite(value) && value >= 0) &&
    !/^(?:\d+(?:\.\d*)?|\.\d+)(?:px|rem|em)$/.test(String(value))
  )
    throw new Error("Enter a non-negative border width in px, rem or em.");
  return value;
}
export function styleName(recipe: StyleRecipe, taxonomy: TaxonomyDocument) {
  const term = taxonomy.terms.find(
    (term) =>
      term.id === recipe.name.termId &&
      term.categoryId === recipe.name.categoryId,
  );
  return term ? String(term.value) : "Unavailable style name";
}
export function styleVariants(recipe: StyleRecipe) {
  return recipe.options.reduce<
    {
      optionIds: string[];
      appearance: StyleAppearance;
      classification: Classification;
      publish: boolean;
      issues: string[];
    }[]
  >(
    (rows, property) =>
      property.kind === "boolean"
        ? rows
        : rows.flatMap((row) =>
            property.options.map((option) => {
              const merged = mergeClassifications(
                row.classification,
                property.classification,
                option.classification,
              );
              const optionColor = recipe.differences[option.id]?.color;
              return {
                optionIds: [...row.optionIds, option.id],
                appearance: {
                  ...row.appearance,
                  ...recipe.differences[option.id],
                },
                classification: merged.classification,
                // An option that chooses several colors is named by them.
                publish:
                  row.publish &&
                  (option.id === property.defaultOptionId ||
                    hasVariantTokenNaming(property, option) ||
                    (optionColor?.kind === "families" &&
                      optionColor.familyIds.length > 1)),
                issues: [...row.issues, ...merged.issues],
              };
            }),
          ),
    [
      {
        optionIds: [],
        appearance: recipe.appearance,
        classification: recipe.classification,
        publish: true,
        issues: [],
      },
    ],
  );
}
function typeClassification(recipe: StyleRecipe, taxonomy: TaxonomyDocument) {
  const declaredElement =
    recipe.classification[ORDERED_CATEGORY_IDS.element] ??
    recipe.name.classification?.[ORDERED_CATEGORY_IDS.element];
  const element =
    recipe.kind === "text"
      ? PREVIEW_TERM_IDS.text
      : recipe.kind === "icon"
        ? typeof declaredElement === "string"
          ? declaredElement
          : PREVIEW_TERM_IDS.workflowIcon
        : undefined;
  const attribute =
    recipe.kind === "background"
      ? PREVIEW_TERM_IDS.background
      : recipe.kind === "border"
        ? PREVIEW_TERM_IDS.border
        : recipe.kind === "shadow"
          ? PREVIEW_TERM_IDS.shadow
          : undefined;
  const result: Classification = {};
  if (
    element &&
    recipe.name.categoryId !== ORDERED_CATEGORY_IDS.element &&
    taxonomy.terms.some((term) => term.id === element)
  )
    result[ORDERED_CATEGORY_IDS.element] = element;
  if (attribute && taxonomy.terms.some((term) => term.id === attribute))
    result[ORDERED_CATEGORY_IDS.attribute] = attribute;
  return mergeClassifications(
    { [recipe.name.categoryId]: recipe.name.termId },
    recipe.name.classification ?? {},
    result,
  );
}
export function mergeStyleArtifacts(
  artifacts: readonly StyleArtifacts[],
  checkNames = true,
): StyleArtifacts {
  const rows = artifacts.flatMap((artifact) => artifact.rows);
  const issues: StyleIssue[] = [];
  const seen = new Set<string>();
  const report = (issue: StyleIssue) => {
    const key = JSON.stringify([issue.recipeId, issue.message]);
    if (!seen.has(key)) {
      seen.add(key);
      issues.push(issue);
    }
  };
  for (const artifact of artifacts) artifact.issues.forEach(report);
  const names = new Map<string, string>();
  if (checkNames)
    for (const row of rows) {
      const key = JSON.stringify([row.name, row.modeKey]);
      if (names.has(key) && names.get(key) !== row.conceptId)
        report({
          recipeId: row.recipeId,
          message: `Generated token name ${row.name} collides with another style output.`,
        });
      names.set(key, row.conceptId);
    }
  return { rows, issues };
}
export function buildStyleArtifacts(
  document: StylesDocument,
  taxonomy: TaxonomyDocument,
  rules: readonly Rule[],
  modeSets: ModeSet[],
  contexts: StyleContext[],
  publications = document.publications,
  includeLocalVariants = false,
  checkNames = true,
  // Scoped builds still resolve role colors but leave role tokens to the full build.
  emitColorRoles = true,
): StyleArtifacts {
  const rows: StyleRow[] = [],
    issues: StyleIssue[] = [];
  const indexedPublications = publicationIndex(publications);
  const report = (recipeId: string, message: string) => {
    if (
      !issues.some(
        (issue) => issue.recipeId === recipeId && issue.message === message,
      )
    )
      issues.push({ recipeId, message });
  };
  const roleContexts = withColorRoleReferences(
    document,
    taxonomy,
    contexts,
    indexedPublications,
  );
  const emittedColorless = new Set<string>();
  const sources = conditionSources(taxonomy, modeSets);
  return withTaxonomyProjection(taxonomy, () => {
    for (const recipe of document.recipes) {
      if (recipe.options.some((property) => property.kind === "boolean")) {
        report(
          recipe.id,
          "Use variant options to define Style appearances; Boolean properties are not supported.",
        );
        continue;
      }
      const variants = styleVariants(recipe);
      for (const context of roleContexts)
        for (const variant of variants) {
          if (!variant.publish && !includeLocalVariants) continue;
          const type = typeClassification(recipe, taxonomy);
          const base = mergeClassifications(
            type.classification,
            variant.classification,
          );
          [...type.issues, ...base.issues, ...variant.issues].forEach((issue) =>
            report(recipe.id, issue),
          );
          if (type.issues.length || base.issues.length || variant.issues.length)
            continue;
          const outputs: {
            id?: string;
            classification: Classification;
            rule?: Extract<Rule, { type: "conditional" }>;
            familyIds?: readonly string[];
          }[] = [{ classification: {} }];
          for (const application of recipe.applications) {
            const rule = rules.find((rule) => rule.id === application.ruleId);
            if (!rule || rule.type !== "conditional") {
              report(recipe.id, "Choose an available interaction rule.");
              continue;
            }
            const capability = recipe.kind === "shadow" ? "elevation" : "color";
            if (!ruleAppliesTo(rule, capability)) {
              report(
                recipe.id,
                `Choose an interaction rule that supports ${capability}.`,
              );
              continue;
            }
            for (const id of application.outputIds) {
              const output = rule.outputs?.find((output) => output.id === id);
              if (!output)
                report(
                  recipe.id,
                  "An interaction output is no longer supported by its rule.",
                );
              else
                outputs.push({
                  id: output.id,
                  classification: output.classification,
                  rule,
                  familyIds: application.familyIds,
                });
            }
          }
          for (const property of STYLE_PROPERTIES[recipe.kind]) {
            const appearance = variant.appearance;
            const color = appearance.color;
            const colorIndex = (familyId?: string) =>
              color?.kind === "families"
                ? styleColorIndex(color, context.selection, familyId)
                : undefined;
            if (property === "color" && !color) {
              report(recipe.id, "color: choose a color.");
              continue;
            }
            if (property === "shadow" && !appearance.shadow) {
              report(recipe.id, "shadow: choose an Elevation level.");
              continue;
            }
            if (
              property === "color" &&
              color?.kind === "families" &&
              color.indexModes
            ) {
              const { modeSetId, values, families, familyValues } =
                color.indexModes;
              const axis = modeSets.find((axis) => axis.id === modeSetId);
              const selectedMode = context.selection[modeSetId];
              if (
                !axis ||
                !axis.modes.some((mode) => mode.id === selectedMode) ||
                [
                  ...Object.keys(values),
                  ...Object.keys(families ?? {}),
                  ...Object.values(familyValues ?? {}).flatMap(Object.keys),
                ].some((id) => !axis.modes.some((mode) => mode.id === id))
              ) {
                report(
                  recipe.id,
                  "Choose an available mode set and modes for the color scale index.",
                );
                continue;
              }
            }
            const binding =
              property === "color" && color?.kind === "single"
                ? color.binding
                : property === "lineHeight" ||
                    property === "color" ||
                    property === "shadow"
                  ? undefined
                  : appearance[property];
            const families =
              property === "color" && color?.kind === "families"
                ? color.familyIds
                : [undefined];
            if (property === "color" && !families.length)
              report(recipe.id, "Choose at least one color family.");
            for (const familyId of families) {
              const candidates: (StyleReference | undefined)[] =
                property === "shadow"
                  ? context.references.filter(
                      (reference) =>
                        reference.property === "shadow" &&
                        reference.familyId === appearance.shadow!.elevationId &&
                        reference.index === appearance.shadow!.scaleIndex,
                    )
                  : property === "lineHeight"
                    ? appearance.lineHeight
                      ? context.references.filter(
                          (reference) =>
                            reference.property === property &&
                            reference.metricId ===
                              appearance.lineHeight!.metricId,
                        )
                      : []
                    : familyId && color?.kind === "families"
                      ? context.references.filter(
                          (reference) =>
                            reference.property === "color" &&
                            reference.familyId ===
                              styleColorFamily(
                                color,
                                familyId,
                                context.selection,
                              ) &&
                            reference.index === colorIndex(familyId),
                        )
                      : binding && "$ref" in binding
                        ? context.references.filter(
                            (reference) =>
                              reference.id === binding.$ref &&
                              reference.property === property,
                          )
                        : binding
                          ? [undefined]
                          : [];
              if (
                !candidates.length &&
                (binding ||
                  familyId ||
                  property === "shadow" ||
                  (property === "lineHeight" && appearance.lineHeight))
              ) {
                report(
                  recipe.id,
                  property === "shadow"
                    ? "shadow: the selected Elevation level is unavailable."
                    : `${property}: the selected reference or scale index is unavailable.`,
                );
                continue;
              }
              if (property !== "lineHeight" && candidates.length > 1) {
                report(
                  recipe.id,
                  `${property}: the selected reference or scale index is ambiguous.`,
                );
                continue;
              }
              for (const candidate of candidates)
                for (const output of outputs) {
                  // State rules affect only their declared property capabilities.
                  if (
                    output.rule &&
                    ((property !== "color" && property !== "shadow") ||
                      !ruleAppliesTo(output.rule, styleRuleValueType(property)))
                  )
                    continue;
                  if (
                    output.familyIds &&
                    (!familyId || !output.familyIds.includes(familyId))
                  )
                    continue;
                  let reference = candidate;
                  const outputClass = mergeClassifications(
                    base.classification,
                    output.classification,
                  );
                  if (outputClass.issues.length) {
                    outputClass.issues.forEach((issue) =>
                      report(recipe.id, issue),
                    );
                    continue;
                  }
                  const derived: Classification = {};
                  const propertyCategory = taxonomy.categories.find(
                    (category) => category.key === "property",
                  );
                  const propertyTerm = propertyValues[property]
                    .map((value) =>
                      taxonomy.terms.find(
                        (term) =>
                          term.categoryId === propertyCategory?.id &&
                          String(term.value) === value,
                      ),
                    )
                    .find((term) => term !== undefined);
                  if (
                    propertyValues[property].length &&
                    (!propertyCategory || !propertyTerm)
                  ) {
                    report(
                      recipe.id,
                      `${property}: choose a registered Property term.`,
                    );
                    continue;
                  }
                  if (propertyCategory && propertyTerm)
                    derived[propertyCategory.id] = propertyTerm.id;
                  const source: Classification = {};
                  if (familyId && reference?.classification) {
                    // A Role (from the Style or a color role source) names
                    // the color, so the scale's color family is not repeated.
                    const role = taxonomy.categories.find(
                      (category) => category.key === "colorRole",
                    );
                    const family = taxonomy.categories.find(
                      (category) => category.key === "colorFamily",
                    );
                    const roleTerm = role && reference.classification[role.id];
                    if (role && roleTerm) source[role.id] = roleTerm;
                    else if (
                      family &&
                      reference.classification[family.id] &&
                      !(role && outputClass.classification[role.id])
                    )
                      source[family.id] = reference.classification[family.id];
                  }
                  // Rules always see the color source. Only Styles with
                  // several sources need it in their names to stay distinct.
                  if (families.length > 1) Object.assign(derived, source);
                  if (
                    property === "lineHeight" &&
                    reference?.index !== undefined
                  ) {
                    const index = reference.index;
                    const category = taxonomy.categories.find(
                      (category) => category.key === "scaleIndex",
                    );
                    const term = taxonomy.terms.find(
                      (term) =>
                        term.categoryId === category?.id &&
                        term.value === index,
                    );
                    if (!category || !term) {
                      report(
                        recipe.id,
                        "The line-height scale index needs a Registry term.",
                      );
                      continue;
                    }
                    derived[category.id] = term.id;
                  }
                  const combined = mergeClassifications(
                    outputClass.classification,
                    derived,
                  );
                  if (combined.issues.length) {
                    combined.issues.forEach((issue) =>
                      report(recipe.id, issue),
                    );
                    continue;
                  }
                  let classification = combined.classification;
                  let colorless = false;
                  if (output.rule) {
                    const evaluation = evaluateConditionalRule(
                      output.rule,
                      {
                        classification: {
                          ...source,
                          ...classification,
                        },
                        modes: context.selection,
                      },
                      sources,
                    );
                    if (evaluation.status === "unavailable") {
                      evaluation.issues.forEach((issue) =>
                        report(recipe.id, issue),
                      );
                      continue;
                    }
                    if (!evaluation.matched) continue;
                    if (evaluation.step) {
                      const step = evaluation.step;
                      const stepFamily =
                        step.familyId ??
                        (familyId && color?.kind === "families"
                          ? styleColorFamily(color, familyId, context.selection)
                          : reference?.familyId);
                      const fixed = context.references.find(
                        (entry) =>
                          entry.property === property &&
                          entry.familyId === stepFamily &&
                          entry.index === step.index,
                      );
                      if (!fixed) {
                        report(
                          recipe.id,
                          `${property}: rule step ${step.index} is unavailable for the chosen color.`,
                        );
                        continue;
                      }
                      reference = fixed;
                      if (step.familyId) {
                        // A fixed color replaces every chosen color, so the
                        // token is named without them and published once.
                        colorless = true;
                        classification = Object.fromEntries(
                          Object.entries(classification).filter(
                            ([categoryId]) => !(categoryId in source),
                          ),
                        );
                      }
                    }
                    if (evaluation.offset && !reference) {
                      report(
                        recipe.id,
                        "Interaction offsets require a scale reference.",
                      );
                      continue;
                    }
                    if (reference && evaluation.offset) {
                      try {
                        const shifted = offsetAvailableToken(
                          reference.id,
                          context.references
                            .filter(
                              (entry) =>
                                entry.property === property &&
                                entry.index !== undefined,
                            )
                            .map((entry) => ({
                              id: entry.id,
                              sourceId: entry.familyId,
                              index: entry.index!,
                              name: entry.name,
                              value: String(entry.value),
                            })),
                          evaluation.offset,
                          "strict",
                        );
                        reference = context.references.find(
                          (entry) => entry.id === shifted.token.id,
                        )!;
                      } catch (failure) {
                        report(
                          recipe.id,
                          failure instanceof Error
                            ? failure.message
                            : String(failure),
                        );
                        continue;
                      }
                    }
                  }
                  const projection = projectClassification(
                    taxonomy,
                    classification,
                    "styles",
                    "semantic",
                  );
                  if (projection.issues.length) {
                    projection.issues.forEach((issue) =>
                      report(recipe.id, issue),
                    );
                    continue;
                  }
                  const key = stylePublicationKey({
                    property,
                    optionIds: colorless
                      ? colorlessOptionIds(recipe, variant.optionIds)
                      : variant.optionIds,
                    familyId: colorless ? undefined : familyId,
                    outputId: output.id,
                    index: reference?.index,
                  });
                  const modeKey = canonicalTokenModeKey(context.selection);
                  if (colorless) {
                    const emittedKey = JSON.stringify([
                      recipe.id,
                      key,
                      modeKey,
                    ]);
                    if (emittedColorless.has(emittedKey)) continue;
                    emittedColorless.add(emittedKey);
                  }
                  const publication = indexedPublications
                    .get(recipe.id)
                    ?.get(key);
                  const uuid = publication?.rows[modeKey];
                  if (!publication || !uuid) {
                    report(
                      recipe.id,
                      "Style publication identities need to be prepared before generation.",
                    );
                    continue;
                  }
                  let value = reference?.value ?? binding?.value;
                  if (value === undefined) continue;
                  if (!reference) {
                    try {
                      value = literalValue(
                        property,
                        value,
                        context.colorOutput,
                      );
                    } catch (failure) {
                      report(
                        recipe.id,
                        failure instanceof Error
                          ? failure.message
                          : String(failure),
                      );
                      continue;
                    }
                  }
                  rows.push({
                    conceptId: publication.id,
                    recipeId: recipe.id,
                    key,
                    name: projection.name,
                    classification,
                    property,
                    value,
                    unit:
                      reference?.unit ??
                      (property === "borderWidth" && typeof value === "number"
                        ? "px"
                        : ""),
                    optionIds: variant.optionIds,
                    familyId,
                    outputId: output.id,
                    scaleIndex: reference?.index,
                    metricId: reference?.metricId,
                    referenceId: reference?.browserId ?? reference?.id,
                    context: context.modes,
                    modeKey,
                    token: {
                      uuid,
                      name: {
                        ...Object.fromEntries(
                          Object.entries(projection.flat).filter(
                            (entry): entry is [string, string | number] =>
                              typeof entry[1] === "string" ||
                              typeof entry[1] === "number",
                          ),
                        ),
                        ...context.modes,
                      },
                      ...(reference
                        ? { $ref: reference.uuid }
                        : {
                            value:
                              property === "borderWidth" &&
                              typeof value === "number"
                                ? `${value}px`
                                : value,
                          }),
                    },
                  });
                }
            }
          }
        }
    }
    if (emitColorRoles)
      rows.push(
        ...colorRoleRows(
          document,
          taxonomy,
          contexts,
          indexedPublications,
          report,
        ),
      );
    return mergeStyleArtifacts(
      [{ rows, issues }],
      checkNames && !includeLocalVariants,
    );
  });
}

// Color sources a Style can choose: every color scale, every color role, then every transparent color scale.
export function styleColorSources(
  scales: readonly { id: string; name: string }[],
  document: Pick<StylesDocument, "colorRoles">,
  taxonomy: TaxonomyDocument,
  transparentScales: readonly TransparentScale[] = [],
): { id: string; name: string }[] {
  return [
    ...scales.map((scale) => ({ id: scale.id, name: scale.name })),
    ...document.colorRoles.map((role) => ({
      id: role.id,
      name: `${String(
        taxonomy.terms.find((term) => term.id === role.roleTermId)?.value ??
          "Unavailable",
      )} (color role)`,
    })),
    ...transparentScales.map((scale) => {
      const family = taxonomy.terms.find(
        (term) => term.id === scale.nameRef.termId,
      )?.value;
      return {
        id: transparentScaleGroupId(scale.id),
        name: `Transparent ${scale.static ? "static " : ""}${
          typeof family === "string" ? family : "color"
        }`,
      };
    }),
  ];
}

export function colorRolePublicationKey(index: number) {
  return JSON.stringify(["colorRole", index]);
}

/** Row key of a color-role step: one row for every mode, as an alias has. */
export const COLOR_ROLE_ROW_KEY = canonicalTokenModeKey({});

/**
 * A color-role step's token IDs. A stored Style publication (for example one
 * holding design-data's IDs) wins; otherwise the IDs derive from the role and
 * step, so they stay stable without stored data. A role aliases one scale in
 * every mode, so each step is one row; its value follows the scale per mode.
 */
function colorRoleIdentity(
  publications: ReadonlyMap<string, ReadonlyMap<string, StylePublication>>,
  roleId: string,
  index: number,
) {
  const publication = publications
    .get(roleId)
    ?.get(colorRolePublicationKey(index));
  return {
    conceptId: publication?.id ?? tokenUuid(`color-role:v1:${roleId}:${index}`),
    uuid:
      publication?.rows[COLOR_ROLE_ROW_KEY] ??
      tokenUuid(`color-role-row:v1:${roleId}:${index}`),
  };
}

/**
 * Style publications that store the current IDs of every row whose role or
 * recipe is in `sourceIds`, with `links` (Studio concept ID -> design-data IDs)
 * replacing them where a design-data token matches. The design-data concept ID
 * covers every mode; each Studio row listed in the link's `rows` (Studio row
 * ID -> design-data row ID) takes that row ID, and unlisted rows keep their own.
 */
export function colorRolePublications(
  rows: readonly StyleRow[],
  sourceIds: ReadonlySet<string>,
  links: ReadonlyMap<
    string,
    { conceptId: string; rows?: Readonly<Record<string, string>> }
  >,
): StylePublication[] {
  const publications = new Map<string, StylePublication>();
  for (const row of rows) {
    if (!sourceIds.has(row.recipeId)) continue;
    const link = links.get(row.conceptId);
    const key = JSON.stringify([row.recipeId, row.key]);
    const publication = publications.get(key) ?? {
      id: link?.conceptId ?? row.conceptId,
      recipeId: row.recipeId,
      key: row.key,
      rows: {},
    };
    publications.set(key, publication);
    publication.rows[row.rowKey ?? row.modeKey] =
      link?.rows?.[row.token.uuid] ?? row.token.uuid;
  }
  return [...publications.values()];
}

// Styles may use a color role as a color source. Each role step becomes a
// reference that aliases the role's own generated token for that step.
export function withColorRoleReferences(
  document: StylesDocument,
  taxonomy: TaxonomyDocument,
  contexts: readonly StyleContext[],
  publications: ReadonlyMap<
    string,
    ReadonlyMap<string, StylePublication>
  > = publicationIndex(document.publications),
): StyleContext[] {
  if (!document.colorRoles.length) return [...contexts];
  return contexts.map((context) => {
    const roleReferences = document.colorRoles.flatMap((role) => {
      const roleTerm = taxonomy.terms.find(
        (term) => term.id === role.roleTermId,
      );
      if (!roleTerm) return [];
      return context.references.flatMap((reference): StyleReference[] => {
        if (
          reference.property !== "color" ||
          reference.familyId !== role.scaleId ||
          reference.index === undefined
        )
          return [];
        const identity = colorRoleIdentity(
          publications,
          role.id,
          reference.index,
        );
        return [
          {
            id: `color-role:${role.id}:${reference.index}`,
            // Styles alias the emitted role row, so export resolves its concept.
            browserId: identity.conceptId,
            uuid: identity.uuid,
            familyId: role.id,
            index: reference.index,
            property: "color",
            name: `${roleTerm.value}-color-${reference.index}`,
            value: reference.value,
            unit: reference.unit,
            classification: { [roleTerm.categoryId]: roleTerm.id },
          },
        ];
      });
    });
    return roleReferences.length
      ? { ...context, references: [...context.references, ...roleReferences] }
      : context;
  });
}

// Each color role aliases every step of its assigned scale. Identities come
// from the role and step (stored publication or derived), so re-pointing the
// role keeps overrides and only changes each alias target.
function colorRoleRows(
  document: StylesDocument,
  taxonomy: TaxonomyDocument,
  contexts: readonly StyleContext[],
  publications: ReadonlyMap<string, ReadonlyMap<string, StylePublication>>,
  report: (recipeId: string, message: string) => void,
): StyleRow[] {
  const rows: StyleRow[] = [];
  const category = (key: string) =>
    taxonomy.categories.find((category) => category.key === key);
  const propertyCategory = category("property");
  const scaleIndexCategory = category("scaleIndex");
  const colorTerm = taxonomy.terms.find(
    (term) =>
      term.categoryId === propertyCategory?.id &&
      propertyValues.color.includes(String(term.value)),
  );
  for (const role of document.colorRoles) {
    const roleTerm = taxonomy.terms.find((term) => term.id === role.roleTermId);
    if (!roleTerm) {
      report(role.id, "Choose a registered Role term for this color role.");
      continue;
    }
    if (!propertyCategory || !colorTerm || !scaleIndexCategory) {
      report(
        role.id,
        "Color role tokens need registered Property (color) and Scale index terms.",
      );
      continue;
    }
    for (const context of contexts) {
      const references = context.references.filter(
        (reference) =>
          reference.property === "color" &&
          reference.familyId === role.scaleId &&
          reference.index !== undefined,
      );
      if (!references.length) {
        report(
          role.id,
          `${roleTerm.value}: the assigned color scale has no available steps.`,
        );
        continue;
      }
      const modeKey = canonicalTokenModeKey(context.selection);
      for (const reference of references) {
        const index = reference.index!;
        const indexTerm = taxonomy.terms.find(
          (term) =>
            term.categoryId === scaleIndexCategory.id && term.value === index,
        );
        if (!indexTerm) {
          report(
            role.id,
            `${roleTerm.value}: scale index ${index} needs a Registry term.`,
          );
          continue;
        }
        const classification: Classification = {
          [roleTerm.categoryId]: roleTerm.id,
          [propertyCategory.id]: colorTerm.id,
          [scaleIndexCategory.id]: indexTerm.id,
        };
        const projection = projectClassification(
          taxonomy,
          classification,
          "styles",
          "semantic",
        );
        if (projection.issues.length) {
          projection.issues.forEach((issue) => report(role.id, issue));
          continue;
        }
        const identity = colorRoleIdentity(publications, role.id, index);
        rows.push({
          conceptId: identity.conceptId,
          recipeId: role.id,
          key: colorRolePublicationKey(index),
          name: projection.name,
          classification,
          property: "color",
          value: reference.value,
          unit: reference.unit ?? "",
          optionIds: [],
          familyId: role.scaleId,
          scaleIndex: index,
          referenceId: reference.browserId ?? reference.id,
          context: context.modes,
          modeKey,
          rowKey: COLOR_ROLE_ROW_KEY,
          token: {
            uuid: identity.uuid,
            name: Object.fromEntries(
              Object.entries(projection.flat).filter(
                (entry): entry is [string, string | number] =>
                  typeof entry[1] === "string" || typeof entry[1] === "number",
              ),
            ),
            $ref: reference.uuid,
          },
        });
      }
    }
  }
  return rows;
}

export function synchronizeStylePublications(
  document: StylesDocument,
  contexts: StyleContext[],
  rules: readonly Rule[],
) {
  let publications = document.publications;
  const indexedPublications = publicationIndex(publications);
  const positions = new Map(
    publications.map((publication, index) => [publication, index]),
  );
  const modeKeys = [
    ...new Set(
      contexts.map((context) => canonicalTokenModeKey(context.selection)),
    ),
  ];
  const lineHeightIndices = new Map<
    string | undefined,
    Set<number | undefined>
  >();
  for (const context of contexts)
    for (const reference of context.references) {
      if (reference.property !== "lineHeight") continue;
      let indices = lineHeightIndices.get(reference.metricId);
      if (!indices) {
        indices = new Set();
        lineHeightIndices.set(reference.metricId, indices);
      }
      indices.add(reference.index);
    }
  const replace = (publication: StylePublication, position?: number) => {
    if (publications === document.publications)
      publications = [...publications];
    if (position === undefined) publications.push(publication);
    else publications[position] = publication;
    positions.set(publication, position ?? publications.length - 1);
    let recipe = indexedPublications.get(publication.recipeId);
    if (!recipe) {
      recipe = new Map();
      indexedPublications.set(publication.recipeId, recipe);
    }
    recipe.set(publication.key, publication);
  };
  for (const recipe of document.recipes)
    for (const variant of styleVariants(recipe)) {
      const outputs = [
        {
          id: undefined as string | undefined,
          rule: undefined as Rule | undefined,
          familyIds: undefined as readonly string[] | undefined,
        },
        ...recipe.applications.flatMap((application) =>
          rules.flatMap((rule) =>
            rule.id === application.ruleId && rule.type === "conditional"
              ? (rule.outputs ?? [])
                  .filter((output) => application.outputIds.includes(output.id))
                  .map((output) => ({
                    id: output.id as string | undefined,
                    rule,
                    familyIds: application.familyIds,
                  }))
              : [],
          ),
        ),
      ];
      for (const property of STYLE_PROPERTIES[recipe.kind]) {
        const families =
          property === "color" && variant.appearance.color?.kind === "families"
            ? variant.appearance.color.familyIds
            : [undefined];
        const indices =
          property === "lineHeight"
            ? [
                ...(lineHeightIndices.get(
                  variant.appearance.lineHeight?.metricId,
                ) ?? []),
              ]
            : [undefined];
        for (const family of families)
          for (const output of outputs)
            for (const index of indices) {
              if (
                output.familyIds &&
                (!family || !output.familyIds.includes(family))
              )
                continue;
              const fixed = property === "color" && replacesColor(output.rule);
              const keys = [
                ...(fixed && replacesColor(output.rule, true)
                  ? []
                  : [
                      stylePublicationKey({
                        property,
                        optionIds: variant.optionIds,
                        familyId: family,
                        outputId: output.id,
                        index,
                      }),
                    ]),
                ...(fixed
                  ? [
                      stylePublicationKey({
                        property,
                        optionIds: colorlessOptionIds(
                          recipe,
                          variant.optionIds,
                        ),
                        familyId: undefined,
                        outputId: output.id,
                        index,
                      }),
                    ]
                  : []),
              ];
              for (const key of keys) {
                let publication = indexedPublications.get(recipe.id)?.get(key);
                if (!publication) {
                  publication = {
                    id: crypto.randomUUID(),
                    recipeId: recipe.id,
                    key,
                    rows: {},
                  };
                  replace(publication);
                }
                const current = publication;
                const missing = modeKeys.filter((key) => !current.rows[key]);
                if (missing.length) {
                  const rows = { ...current.rows };
                  for (const modeKey of missing)
                    rows[modeKey] = crypto.randomUUID();
                  replace({ ...current, rows }, positions.get(current));
                }
              }
            }
      }
    }
  return publications === document.publications
    ? document
    : { ...document, publications };
}
