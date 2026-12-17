// Copyright 2026 Adobe. All rights reserved.
import {
  canonicalBaseAliasRows,
  completeAliasSource,
  type AliasAuthoringSource,
} from "../tokens/baseAliasRows";
import { dialogRowsForMode } from "../tokens/dialogModel";
import {
  canonicalTokenModeKey,
  type BrowserToken,
} from "../tokens/browserModel";
import { modeSelections } from "../modes/combinations";
import {
  taxonomyColorSourceId,
  projectClassification,
} from "../taxonomy/model";
import {
  buildStyleArtifacts,
  synchronizeStylePublications,
  type StyleContext,
  type StyleReference,
  type StyleRow,
} from "./generation";
import { EMPTY_STYLES, styleSizeField, type StyleProperty } from "./model";
import type { PreviewOverrides } from "../modes/previewState";

export type StyleAuthoringSource = Partial<AliasAuthoringSource> &
  Pick<AliasAuthoringSource, "colorSystem" | "typography" | "modeSets">;
export function reconcileStyleSource<T extends StyleAuthoringSource>(
  source: T,
): T {
  if (!source.styles?.recipes.length) return source;
  const styles = synchronizeStylePublications(
    source.styles,
    styleContexts(source),
    source.rules ?? [],
  );
  return styles === source.styles ? source : { ...source, styles };
}
export function styleContexts(
  source: StyleAuthoringSource,
  selections: readonly Record<string, string>[] = modeSelections(
    source.modeSets,
  ),
  preview?: PreviewOverrides,
): StyleContext[] {
  const foundation = completeAliasSource(source);
  const rows = canonicalBaseAliasRows(
    foundation,
    undefined,
    "preserve-for-review",
    { includeUnpublished: true, selections, preview },
  );
  return selections.map((selection) => {
    const key = canonicalTokenModeKey(selection);
    const references = dialogRowsForMode(rows, key).flatMap(
      (row): StyleReference[] => {
        const token = row.token;
        if (
          token.validationError ||
          (typeof token.value !== "string" && typeof token.value !== "number")
        )
          return [];
        const sourceId = token.taxonomySource?.id;
        const familyId =
          source.colorSystem.scales.find(
            (scale) => taxonomyColorSourceId(scale.id) === sourceId,
          )?.id ?? token.groupId;
        const metricId =
          token.type === "typography" ? token.groupId : undefined;
        const property: StyleProperty | undefined =
          token.type === "colors"
            ? "color"
            : token.type === "elevation"
              ? "shadow"
              : metricId?.endsWith("-unitlessLineHeight")
                ? "lineHeight"
                : token.type === "size"
                  ? styleSizeField(row.canonicalName?.property)
                  : row.canonicalName?.property === "font-family"
                    ? "fontFamily"
                    : row.canonicalName?.property === "font-weight"
                      ? "fontWeight"
                      : undefined;
        if (!property) return [];
        const rawIndex =
          token.projection?.flat.scaleIndex ?? row.canonicalName?.scaleIndex;
        const index = rawIndex === undefined ? undefined : Number(rawIndex);
        return [
          {
            id: row.id,
            browserId: token.id,
            uuid: row.rowId,
            familyId,
            metricId,
            index:
              index !== undefined && Number.isFinite(index) ? index : undefined,
            property,
            name: token.name,
            value: token.value,
            unit: token.unit,
            classification: token.projection?.classification,
          },
        ];
      },
    );
    return {
      selection,
      colorOutput: source.colorSystem.settings.colorOutput,
      modes: Object.fromEntries(
        source.modeSets.flatMap((axis) => {
          const mode = axis.modes.find(
            (mode) => mode.id === selection[axis.id],
          );
          return mode && mode.id !== axis.defaultModeId
            ? [[axis.key, mode.key]]
            : [];
        }),
      ),
      references,
    };
  });
}
export function buildStylesForSource(
  source: StyleAuthoringSource,
  selections?: readonly Record<string, string>[],
) {
  if (!source.styles?.recipes.length && !source.styles?.colorRoles.length)
    return { rows: [], issues: [] };
  if (!source.taxonomy)
    return {
      rows: [],
      issues: [
        { recipeId: "", message: "Style output needs an available Registry." },
      ],
    };
  return buildStyleArtifacts(
    source.styles,
    source.taxonomy,
    source.rules ?? [],
    source.modeSets,
    styleContexts(source, selections),
  );
}
/**
 * The generated rows an interaction-rule application would add to a Style,
 * built through the same generation path as saved output.
 */
export function previewStyleApplication(
  source: StyleAuthoringSource,
  recipeId: string,
  application: { ruleId: string; outputIds: readonly string[] },
  selections?: readonly Record<string, string>[],
): { rows: StyleRow[]; issues: string[] } {
  const styles = source.styles ?? EMPTY_STYLES;
  if (!styles.recipes.some((recipe) => recipe.id === recipeId))
    return { rows: [], issues: ["This Style is no longer available."] };
  const candidate = {
    ...source,
    styles: {
      ...styles,
      recipes: styles.recipes.map((recipe) => {
        if (recipe.id !== recipeId) return recipe;
        const familyIds = recipe.applications.find(
          (entry) => entry.ruleId === application.ruleId,
        )?.familyIds;
        return {
          ...recipe,
          applications: [
            ...recipe.applications.filter(
              (entry) => entry.ruleId !== application.ruleId,
            ),
            {
              id: "preview",
              ruleId: application.ruleId,
              outputIds: [...application.outputIds],
              ...(familyIds ? { familyIds } : {}),
            },
          ],
        };
      }),
    },
  };
  const built = buildStylesForSource(
    reconcileStyleSource(candidate),
    selections,
  );
  const seen = new Set<string>();
  return {
    rows: built.rows.filter(
      (row) =>
        row.recipeId === recipeId &&
        !!row.outputId &&
        application.outputIds.includes(row.outputId) &&
        !seen.has(row.conceptId) &&
        !!seen.add(row.conceptId),
    ),
    issues: [
      ...new Set(
        built.issues
          .filter((issue) => !issue.recipeId || issue.recipeId === recipeId)
          .map((issue) => issue.message),
      ),
    ],
  };
}
export function styleBrowserToken(
  row: StyleRow,
  source: StyleAuthoringSource,
): BrowserToken {
  const recipe = (source.styles ?? EMPTY_STYLES).recipes.find(
    (recipe) => recipe.id === row.recipeId,
  );
  const role = recipe
    ? undefined
    : source.styles?.colorRoles.find((role) => role.id === row.recipeId);
  const labelTermId = recipe?.name.termId ?? role?.roleTermId;
  return {
    id: row.conceptId,
    rowId: row.token.uuid,
    tier: "semantic",
    type:
      row.property === "color"
        ? "colors"
        : row.property === "borderWidth"
          ? "size"
          : row.property === "shadow"
            ? "elevation"
            : "typography",
    groupId: row.metricId ?? row.recipeId,
    groupLabel:
      labelTermId && source.taxonomy
        ? String(
            source.taxonomy.terms.find((term) => term.id === labelTermId)
              ?.value ?? "Styles",
          )
        : "Styles",
    name: row.name,
    generatedName: row.name,
    value: row.value,
    generatedValue: row.value,
    unit: row.unit === "px" ? "px" : "",
    projection: source.taxonomy
      ? projectClassification(
          source.taxonomy,
          row.classification,
          "styles",
          "semantic",
        )
      : undefined,
    taxonomySource: { id: row.conceptId, governed: row.classification },
    style: row,
    referenceId: row.referenceId,
    classificationScope: "styles",
    description: "",
    status: "draft",
    nameOverridden: false,
    valueOverridden: false,
    stale: false,
  };
}
