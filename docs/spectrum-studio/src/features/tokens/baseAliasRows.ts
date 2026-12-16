// Copyright 2026 Adobe. All rights reserved.
import type { ColorSystemDocument } from "../color-system/model";
import { COLOR_PARAMETERS } from "../color-system/resolution";
import {
  resolveColorScaleDocument as resolveColorDocument,
  assertColorScaleOutput,
} from "../color-system/colorScaleResolution";
import { resolvedBackgroundLinear } from "../color-system/surfaceGeneration";
import type { TypographyDocument } from "../typography/model";
import type { ComponentSizingDocument } from "../foundations/componentSizing";
import { generateTypography } from "../typography/typographyGeneration";
import { resolveTypographyDocument } from "../typography/resolution";
import type { DimensionDocument } from "../scales/foundation";
import { generateDimensionScale } from "../scales/foundation";
import type { ElevationDocument } from "../elevation/model";
import { generateElevation } from "../elevation/generate";
import {
  browserElevationSources,
  elevationOwnerIds,
} from "../elevation/output";
import { resolveElevationDocument } from "../elevation/resolution";
import {
  blockingProjectionIssues,
  withTaxonomyProjection,
  type TaxonomyDocument,
} from "../taxonomy/model";
import type { ModeSet } from "../modes/model";
import { capabilityOwners } from "../modes/ownership";
import {
  modeCombinationCount,
  modeSelections,
  modesForSelection,
} from "../modes/combinations";
import { resolveModeParameterValues } from "../modes/parameterResolution";
import type { Rule } from "../logic/model";
import type { ScaleType } from "../scales/scaleType";
import type { Interpolation } from "../scales/interpolationDefinition";
import type { AliasExportTarget } from "./aliases";
import {
  generateColorTokensForScale,
  generatePaletteTokens,
} from "./generation";
import {
  canonicalTokenModeKey,
  projectBrowserTokens,
  resolveBrowserTokens,
  type BrowserToken,
  type BrowserTokenEdits,
} from "./browserModel";
import { browserSourcesFromOutputs } from "./browserSources";
import { tokenUuid } from "./model";
import { primitiveReferenceId } from "./primitiveIdentity";
import type { TokenOverrideMap } from "./model";
import { resolveToken } from "./model";
import { isFoundationPublished } from "../foundations/types";
import type { TshirtArtifactBundle } from "../design-data/tshirtTypes";
import type { PreviewOverrides } from "../modes/previewState";
import { resolveBrowserColorTokens } from "./colorResolution";
import {
  normalizeBrowserColorOutputs,
  opacityLinkedScaleIds,
} from "./colorOutput";
import type { ColorOutputError } from "../color-system/outputContrast";
import { finalUiSwatches } from "../color-system/data-vis/resolution";
import { categoricalBrowserSources } from "../color-system/data-vis/output";
import { categoricalMemberAxes } from "../color-system/data-vis/axes";
import { browserOpacitySources } from "../opacity/output";
import { browserTransparentScaleSources } from "../opacity/transparentScales";
import { opacityAxes } from "../opacity/generation";
import { opacityStopsEnabled } from "../color-system/colorScaleType";
import type { OpacityDocument } from "../opacity/model";
import { semanticTokenSource } from "./semanticSource";
import { tokenEditModeKeys, tokenIdentity } from "./canonicalIdentity";
import { toDesignDataName } from "../design-data/taxonomyCrosswalk";
import { generatedTokenName } from "./generatedTokenName";
import { canonicalTokenByUuid } from "./canonicalCatalogue";
import { iconTokenScales } from "../icons/generate";
import { ICONS_DEFAULTS } from "../icons/defaults";
import { iconScaleReadsTypeScale } from "../icons/model";

export interface AliasAuthoringSource {
  styles?: import("../styles/model").StylesDocument;
  componentSizing?: ComponentSizingDocument;
  opacity?: OpacityDocument;
  /** Workflow icon sizes and icon token scales; shipped Icons settings when absent. */
  icons?: import("../icons/model").IconsDocument;
  colorSystem: ColorSystemDocument;
  typography: TypographyDocument;
  spacing: DimensionDocument;
  size: DimensionDocument;
  radius: DimensionDocument;
  elevation: ElevationDocument;
  taxonomy: TaxonomyDocument;
  modeSets: ModeSet[];
  rules: Rule[];
  scaleTypes: ScaleType[];
  interpolations: Interpolation[];
  tokenOverrides: TokenOverrideMap;
  browserTokenEdits: BrowserTokenEdits;
}

export interface CanonicalAliasRow extends AliasExportTarget {
  token: BrowserToken;
  canonicalName?: Record<string, string | number>;
  outputError?: ColorOutputError;
}

export function completeAliasSource(
  value: Partial<AliasAuthoringSource>,
): AliasAuthoringSource {
  const {
    colorSystem,
    typography,
    spacing,
    size,
    radius,
    elevation,
    taxonomy,
    modeSets,
    rules,
    scaleTypes,
    interpolations,
    tokenOverrides,
    browserTokenEdits,
  } = value;
  if (
    !colorSystem ||
    !typography ||
    !spacing ||
    !size ||
    !radius ||
    !elevation ||
    !taxonomy ||
    !modeSets ||
    !rules ||
    !scaleTypes ||
    !interpolations ||
    !tokenOverrides ||
    !browserTokenEdits
  ) {
    throw new Error(
      "Alias targets require complete authoritative foundation data.",
    );
  }
  return {
    styles: value.styles,
    componentSizing: value.componentSizing,
    opacity: value.opacity,
    icons: value.icons,
    colorSystem,
    typography,
    spacing,
    size,
    radius,
    elevation,
    taxonomy,
    modeSets,
    rules,
    scaleTypes,
    interpolations,
    tokenOverrides,
    browserTokenEdits,
  };
}

/** Stable source coordinates and owning axes, not preview names or Cartesian sample counts. */
export function canonicalBaseAliasRows(
  ...args: Parameters<typeof buildCanonicalBaseAliasRows>
): CanonicalAliasRow[] {
  // Validate and index the taxonomy once per batch instead of once per token.
  return withTaxonomyProjection(args[0].taxonomy, () =>
    buildCanonicalBaseAliasRows(...args),
  );
}

function buildCanonicalBaseAliasRows(
  source: AliasAuthoringSource,
  semantics?: TshirtArtifactBundle,
  projectionPolicy: "strict" | "preserve-for-review" = "strict",
  {
    excludeColors = false,
    includeUnpublished = false,
    selections,
    preview,
  }: {
    excludeColors?: boolean;
    includeUnpublished?: boolean;
    selections?: readonly Record<string, string>[];
    preview?: PreviewOverrides;
  } = {},
): CanonicalAliasRow[] {
  const axes = source.modeSets.filter((axis) => axis.modes.length);
  const axisKeys = new Set(source.modeSets.map((axis) => axis.key));
  if (modeCombinationCount(axes) > 4096)
    throw new Error(
      "Too many declared mode combinations to validate alias targets.",
    );
  const combinations = selections ?? modeSelections(axes);
  if (
    combinations.some((selection) =>
      axes.some(
        (axis) => !axis.modes.some((mode) => mode.id === selection[axis.id]),
      ),
    )
  )
    throw new Error("Token preview references an unavailable mode.");
  const owners: Readonly<Partial<Record<string, string>>> = capabilityOwners(
    source.modeSets,
  );
  const compatibleModes = Object.fromEntries(
    axes.map((axis) => [axis.id, axis.modes.map((mode) => mode.id)]),
  );
  const rows = new Map<string, CanonicalAliasRow>();
  const semanticAxes = new Map<string, Set<string>>();
  for (const row of semantics?.semantics ?? []) {
    const owned = semanticAxes.get(row.conceptId) ?? new Set<string>();
    for (const key of Object.keys(row.context)) {
      const axis = axes.find((axis) => axis.key === key);
      if (axis) owned.add(axis.id);
    }
    semanticAxes.set(row.conceptId, owned);
  }
  for (const selection of combinations) {
    const modes = modesForSelection(axes, selection);
    const modeKey = canonicalTokenModeKey(selection);
    const colors = resolveColorDocument(source.colorSystem, modes, preview, {
      modeSets: source.modeSets,
      opacity: source.opacity,
      browserTokenEdits: source.browserTokenEdits,
    });
    assertColorScaleOutput(colors);
    const background = resolvedBackgroundLinear(colors);
    const blockedColors = new Map<
      string,
      { token: import("./model").ResolvedToken; error: ColorOutputError }
    >();
    const generatedColors = resolveBrowserColorTokens(
      (excludeColors
        ? []
        : [
            ...colors.scales.flatMap((scale) =>
              generateColorTokensForScale(
                scale,
                colors.contrasts,
                background,
                colors.settings,
                colors.settings.colorOutput,
                source.rules,
              ),
            ),
            ...generatePaletteTokens(
              colors.palette,
              colors.settings.colorOutput,
            ),
          ]
      ).map((token) => resolveToken(token, source.tokenOverrides[token.uuid])),
      source.browserTokenEdits,
      modeKey,
      colors,
      projectionPolicy === "preserve-for-review"
        ? (token, error) => {
            blockedColors.set(token.uuid, { token, error });
          }
        : undefined,
    );
    generatedColors.push(
      ...[...blockedColors.values()].map(({ token }) => token),
    );
    const typography = resolveTypographyDocument(
      source.typography,
      modes,
      preview,
      { modeSets: source.modeSets },
    );
    const typeValues = generateTypography(
      typography,
      undefined,
      source.rules,
      source.scaleTypes,
      source.interpolations,
      source.icons,
    );
    const parameters = resolveModeParameterValues(
      {
        color: source.colorSystem,
        typography: source.typography,
        componentSizing: source.componentSizing,
      },
      modes,
      preview,
      { modeSets: source.modeSets },
    );
    const dimensions = (family: "spacing" | "size" | "radius") =>
      source[family].scales.map((scale) => ({
        scale,
        values: generateDimensionScale(
          family,
          scale,
          [...source.rules, ...(source[family].pendingRules ?? [])],
          source.scaleTypes,
          parameters,
        ),
      }));
    const spacing = dimensions("spacing"),
      size = dimensions("size"),
      radius = dimensions("radius");
    const icons = iconTokenScales(
      source.icons ?? ICONS_DEFAULTS,
      typography,
      undefined,
      {
        rules: source.rules,
        scaleTypes: source.scaleTypes,
        interpolations: source.interpolations,
        modeValues: parameters,
      },
    );
    const elevation = resolveElevationDocument(
      source.elevation,
      modes,
      source.modeSets,
      preview,
      source,
    );
    const levels = generateElevation(
      elevation,
      source.scaleTypes,
      colors.settings.colorOutput,
    );
    const sources = [
      ...browserOpacitySources(source, modes, source.taxonomy),
      ...browserTransparentScaleSources(source, modes, source.taxonomy),
      ...browserSourcesFromOutputs(
        generatedColors,
        includeUnpublished || isFoundationPublished(typography)
          ? typeValues
          : [],
        spacing,
        size,
        {
          names: typography.metricNames,
          fonts:
            includeUnpublished || isFoundationPublished(typography)
              ? typography.fonts
              : [],
          registry: source.taxonomy,
          outputUnit: typography.outputUnit,
        },
        {
          document: colors,
          registry: source.taxonomy,
          rules: source.rules,
        },
        radius,
        {
          includeUnpublished,
          iconScales: icons,
        },
      ),
      ...browserElevationSources(elevation, levels, source.taxonomy),
      ...(excludeColors
        ? []
        : categoricalBrowserSources(
            colors,
            finalUiSwatches(colors, generatedColors),
            source.taxonomy,
          )),
    ];
    for (const token of sources) {
      const blocked = blockedColors.get(token.id);
      if (blocked) token.validationError = blocked.error.message;
    }
    sources.push(
      ...(semantics?.semantics ?? [])
        .filter((row) => !excludeColors || row.target.family !== "color")
        .filter((row) =>
          Object.entries(row.selection)
            .filter(([axis]) => semanticAxes.get(row.conceptId)?.has(axis))
            .every(([axis, mode]) => selection[axis] === mode),
        )
        .map((row) => semanticTokenSource(row, source.taxonomy)),
    );
    const resolvedTokens = resolveBrowserTokens(
      sources,
      source.browserTokenEdits,
      modeKey,
      { includeManual: true },
    );
    // Manual color overrides are re-applied here after generation, so serialize
    // them with the project's Color output settings like the token browser does.
    // Only typed-in colors need this, and their format depends only on their own
    // group, so format just that subset instead of every token in every mode.
    const isManualColor = (token: (typeof resolvedTokens)[number]) =>
      token.type === "colors" &&
      token.valueOverridden &&
      !token.referenceId &&
      !token.literalShadows;
    const manualColors = resolvedTokens.filter(isManualColor);
    const serialized = manualColors.length
      ? normalizeBrowserColorOutputs(
          manualColors,
          colors.settings.colorOutput,
          new Map(),
          opacityLinkedScaleIds(colors),
        )
      : [];
    let next = 0;
    const effectiveTokens = projectBrowserTokens(
      resolvedTokens.map((token) =>
        isManualColor(token) ? serialized[next++] : token,
      ),
      source.taxonomy,
    );
    const referenceAxes = (
      id: string,
      visited = new Set<string>(),
    ): Set<string> => {
      if (visited.has(id)) return new Set();
      visited.add(id);
      const target = effectiveTokens.find((token) => token.id === id);
      if (!target) return new Set();
      const result = new Set<string>();
      const own = (parameter: string) => {
        if (owners[parameter]) result.add(owners[parameter]);
      };
      if (target.semantic)
        (semanticAxes.get(target.semantic.conceptId) ?? []).forEach((axis) =>
          result.add(axis),
        );
      else if (target.manual) {
        const definition = source.browserTokenEdits[id]?.authoring?.manual;
        if (definition?.targetId)
          referenceAxes(definition.targetId, visited).forEach((axis) =>
            result.add(axis),
          );
        else if (definition?.type === "colors") COLOR_PARAMETERS.forEach(own);
        else if (definition?.type === "opacity")
          opacityAxes(source).forEach((axis) => result.add(axis.id));
        else if (
          definition?.type === "typography" &&
          definition.groupId !== "font-family"
        ) {
          own("typography.textZoom");
          own("typography.textSize");
        } else if (definition?.type === "elevation")
          elevationOwnerIds(source.modeSets, source, source.elevation).forEach(
            (axis) => result.add(axis),
          );
      } else if (target.type === "colors" && !target.paletteColorId) {
        if (target.dataVis) {
          const scale = source.colorSystem.dataVisScales.find(
            (scale) => scale.id === target.dataVis!.scaleId,
          );
          const member =
            scale?.kind === "categorical"
              ? scale.members.find(
                  (member) => member.id === target.dataVis!.memberId,
                )
              : undefined;
          if (scale && member)
            categoricalMemberAxes(
              scale.id,
              member,
              source.modeSets,
              source.browserTokenEdits,
              scale,
            ).forEach((axis) => result.add(axis));
        } else {
          if (opacityStopsEnabled(source.colorSystem.settings))
            opacityAxes(source).forEach((axis) => result.add(axis.id));
          COLOR_PARAMETERS.forEach(own);
        }
      } else if (
        target.type === "typography" &&
        target.groupId !== "font-family"
      ) {
        own("typography.textZoom");
        own("typography.textSize");
      } else if (target.type === "elevation")
        elevationOwnerIds(source.modeSets, source, source.elevation).forEach(
          (axis) => result.add(axis),
        );
      else if (target.type === "opacity")
        opacityAxes(source).forEach((axis) => result.add(axis.id));
      else if (
        target.type === "size" ||
        target.type === "spacing" ||
        target.type === "radius"
      ) {
        const scale = source[target.type].scales.find(
          (scale) => scale.id === target.groupId,
        );
        if (target.type !== "spacing" || scale?.componentSizeScaling)
          own("size.componentSize");
        Object.values(scale?.bindings ?? {}).forEach((binding) =>
          own(binding.modeParameterId),
        );
      } else if (target.type === "icons") {
        const scale = (source.icons ?? ICONS_DEFAULTS).scales.find(
          (scale) => scale.id === target.groupId,
        );
        own("typography.textZoom");
        if (scale && iconScaleReadsTypeScale(scale)) own("typography.textSize");
        if (scale?.componentSizeScaling) own("size.componentSize");
        Object.values(scale?.bindings ?? {}).forEach((binding) =>
          own(binding.modeParameterId),
        );
      }
      for (const key of tokenEditModeKeys(source.browserTokenEdits, id))
        (JSON.parse(key) as [string, string][]).forEach(([axis]) =>
          result.add(axis),
        );
      if (target.referenceId)
        referenceAxes(target.referenceId, visited).forEach((axis) =>
          result.add(axis),
        );
      return result;
    };
    for (const token of effectiveTokens) {
      if (projectionPolicy === "strict") {
        // Tier warnings stay visible diagnostics; they do not block saving.
        const blocking = blockingProjectionIssues(token.projection);
        if (token.validationError || blocking.length)
          throw new Error(
            `Cannot save alias targets for ${token.name}. ${token.validationError ?? blocking.join(" ")}`,
          );
      }
      let id = token.id;
      const owned = new Set<string>();
      const own = (parameter: string) => {
        if (owners[parameter]) owned.add(owners[parameter]);
      };
      if (token.manual) {
        referenceAxes(token.id).forEach((axis) => owned.add(axis));
      } else if (token.semantic) {
        for (const axis of semanticAxes.get(token.semantic.conceptId) ?? [])
          owned.add(axis);
      } else if (token.type === "colors" && !token.paletteColorId) {
        if (token.dataVis) {
          const scale = source.colorSystem.dataVisScales.find(
            (scale) => scale.id === token.dataVis!.scaleId,
          );
          const member =
            scale?.kind === "categorical"
              ? scale.members.find(
                  (member) => member.id === token.dataVis!.memberId,
                )
              : undefined;
          if (!member || scale?.kind !== "categorical")
            throw new Error(
              "A categorical alias target has no saved member identity.",
            );
          for (const axis of categoricalMemberAxes(
            scale.id,
            member,
            source.modeSets,
            source.browserTokenEdits,
            scale,
          ))
            owned.add(axis);
        } else {
          if (opacityStopsEnabled(source.colorSystem.settings))
            opacityAxes(source).forEach((axis) => owned.add(axis.id));
          COLOR_PARAMETERS.forEach(own);
        }
      } else if (token.type === "opacity") {
        for (const axis of opacityAxes(source)) owned.add(axis.id);
      } else if (token.type === "typography" && !token.fontId) {
        own("typography.textZoom");
        own("typography.textSize");
        const value = typeValues.find((item) =>
          (token.sourceId ?? token.id).endsWith(`-${item.scale}`),
        );
        if (!value)
          throw new Error("Typography alias target has no source position.");
        id = tokenUuid(
          `authoring-typography:v1:${token.groupId}:${value.position}`,
        );
      } else if (token.type === "elevation") {
        for (const axis of elevationOwnerIds(
          source.modeSets,
          source,
          source.elevation,
        ))
          owned.add(axis);
        const level = levels.find(
          (item) => item.id === (token.sourceId ?? token.id),
        )!;
        id = primitiveReferenceId(
          "elevation",
          source.elevation.id,
          level.index,
        );
      } else if (
        token.type === "spacing" ||
        token.type === "size" ||
        token.type === "radius"
      ) {
        const scale = source[token.type].scales.find(
          (item) => item.id === token.groupId,
        )!;
        if (token.type !== "spacing" || scale.componentSizeScaling)
          own("size.componentSize");
        const output = (
          token.type === "spacing"
            ? spacing
            : token.type === "size"
              ? size
              : radius
        ).find((item) => item.scale.id === scale.id)!;
        const value = output.values.find(
          (item) =>
            (token.sourceId ?? token.id) ===
            `${token.type}-${scale.id}-${item.step}`,
        )!;
        id = primitiveReferenceId(token.type, scale.id, value.index);
        for (const binding of Object.values(scale.bindings ?? {}))
          own(binding.modeParameterId);
      } else if (token.type === "icons") {
        const output = icons.find((item) => item.scale.id === token.groupId)!;
        own("typography.textZoom");
        if (iconScaleReadsTypeScale(output.scale)) own("typography.textSize");
        if (output.scale.componentSizeScaling) own("size.componentSize");
        const value = output.values.find(
          (item) =>
            (token.sourceId ?? token.id) ===
            `icons-${output.scale.id}-${item.step}`,
        )!;
        id = primitiveReferenceId("icons", output.scale.id, value.index);
        for (const binding of Object.values(output.scale.bindings ?? {}))
          own(binding.modeParameterId);
      }
      const authoring = source.browserTokenEdits[token.id]?.authoring;
      const editedContexts = token.dataVis?.static
        ? [
            ...Object.keys(authoring?.assignments ?? {}),
            ...Object.keys(authoring?.lifecycle?.frozen ?? {}),
          ]
        : tokenEditModeKeys(source.browserTokenEdits, token.id);
      for (const key of editedContexts) {
        const edited = Object.fromEntries(
          JSON.parse(key) as [string, string][],
        );
        for (const axis of Object.keys(edited)) owned.add(axis);
      }
      if (token.referenceId)
        referenceAxes(token.referenceId).forEach((axis) => owned.add(axis));
      const semanticContext = token.semantic
        ? Object.fromEntries(
            Object.entries(token.semantic.context).flatMap(([key, mode]) => {
              const axis = axes.find((axis) => axis.key === key);
              const selected = axis?.modes.find((item) => item.key === mode);
              return axis && selected ? [[axis.id, selected.id]] : [];
            }),
          )
        : undefined;
      const context = canonicalTokenModeKey(
        semanticContext
          ? {
              ...semanticContext,
              ...Object.fromEntries(
                Object.entries(selection).filter(
                  ([axis, mode]) =>
                    owned.has(axis) &&
                    !semanticAxes.get(token.semantic!.conceptId)?.has(axis) &&
                    axes.find((candidate) => candidate.id === axis)
                      ?.defaultModeId !== mode,
                ),
              ),
            }
          : Object.fromEntries(
              Object.entries(selection).filter(([axis]) => owned.has(axis)),
            ),
      );
      const identity = tokenIdentity(
        source.browserTokenEdits,
        token.sourceId ?? token.id,
      );
      if (identity && !token.fontId) id = identity.conceptId;
      const key = JSON.stringify([id, context]);
      const rowId =
        (token.fontId && context === "[]"
          ? token.rowId
          : identity?.rows[context]) ??
        (token.type === "opacity"
          ? token.rowId!
          : tokenUuid(`canonical-token-row:v1:${id}:${context}`));
      const canonical = canonicalTokenByUuid.get(rowId);
      const blocked = blockedColors.get(token.sourceId ?? token.id);
      const row = {
        id,
        context,
        rowId,
        name: token.name,
        token,
        ...(blocked && { outputError: blocked.error }),
        canonicalName: {
          ...(token.fontId
            ? (toDesignDataName(token.projection?.flat ?? {}) as Record<
                string,
                string | number
              >)
            : generatedTokenName(token, axisKeys)),
          ...Object.fromEntries(
            (JSON.parse(context) as [string, string][]).flatMap(
              ([axisId, modeId]) => {
                const axis = axes.find((axis) => axis.id === axisId);
                const mode = axis?.modes.find((mode) => mode.id === modeId);
                if (
                  canonical &&
                  axis &&
                  !Object.hasOwn(canonical.name, axis.key) &&
                  axis.defaultModeId === modeId
                )
                  return [];
                return axis && mode ? [[axis.key, mode.key]] : [];
              },
            ),
          ),
          ...(!token.fontId && canonical?.name),
        },
        compatibleModes,
      };
      const previous = rows.get(key);
      if (
        previous &&
        (previous.name !== row.name || previous.token.value !== token.value)
      )
        throw new Error(
          `Token ${token.name} has an unclaimed mode dependency.`,
        );
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}
