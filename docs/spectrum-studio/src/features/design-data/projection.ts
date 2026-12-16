// Copyright 2026 Adobe. All rights reserved.
import { designSystemDefaults } from "../../data/defaults";
import { buildCascadeTokenExport } from "../tokens/cascadeExport";
import { modeSetDefaultMode } from "../modes/model";
import {
  contextForModes,
  modeCombinationCount,
  modeCombinations,
  selectionForModes,
} from "../modes/combinations";
import { resolveModeParameterValues } from "../modes/parameterResolution";
import { generateTypography } from "../typography/typographyGeneration";
import { resolveTypographyDocument } from "../typography/resolution";
import { generateSpacingScale } from "../spacing/generate";
import { generateSizeScale } from "../size/generate";
import { generateRadiusScale } from "../radius/generate";
import { DIMENSION_SCOPES } from "../taxonomy/model";
import { dimensionIssues } from "../scales/issues";
import { isFoundationPublished } from "../foundations/types";
import {
  canonicalTokenModeKey,
  projectBrowserTokens,
  resolveBrowserTokens,
  type BrowserToken,
  type BrowserTokenEdits,
} from "../tokens/browserModel";
import { tokenEdit } from "../tokens/canonicalIdentity";
import { contextTokenModeKey } from "../tokens/colorResolution";
import { browserSourcesFromOutputs } from "../tokens/browserSources";
import type { CompleteDesignSystemDataset } from "./model";
import {
  canonicalJson,
  type AnalysisInput,
  type AnalysisRecord,
  type AnalysisSource,
} from "./comparison";
import {
  canonicalDesignSystemDataset,
  composeDesignSystemDefaults,
} from "./validation";
import { authoringOutputMetadata } from "./projectionMetadata";
import { designDataNameFields, toDesignDataName } from "./taxonomyCrosswalk";
import {
  browserAssignmentId,
  emptyOutputMetadata,
  outputScenario,
} from "./materialization";
import { generateElevation } from "../elevation/generate";
import { projectShadowValue } from "./shadowValue";
import { resolveElevationDocument } from "../elevation/resolution";
import { browserElevationSources } from "../elevation/output";
import { buildTshirtArtifacts } from "./tshirtArtifacts";
import {
  blockingProjectionIssues,
  projectClassification,
} from "../taxonomy/model";
import { buildStylesForSource } from "../styles/artifacts";
import { structureName } from "../structures/generation";
import { aliasReferencePacket } from "../tokens/aliases";
import {
  canonicalAliasRows,
  completeAliasSource,
} from "../tokens/aliasTargets";
import { dataVisMemberId } from "../color-system/data-vis/identity";
import { componentRelationships } from "../components/projection";
import { opacityRows, opacityOutputIssues } from "../opacity/output";
import {
  transparentScaleOutputIssues,
  transparentScaleRows,
} from "../opacity/transparentScales";
import { canonicalTokenRecord } from "../taxonomy/export";
import { fontFamilyOutputIssue } from "../typography/fontTokens";
import {
  tokenOutputMetadata,
  tokenOutputDiagnostics,
} from "../tokens/outputMetadata";
import { iconTokenScales } from "../icons/generate";
import { TEXT_ZOOM_PARAMETER_ID } from "../typography/typeScale";
import { identityFamily } from "../tokens/primitiveIdentity";
import type { ModeParameterValues } from "../modes/parameterResolution";

function dimensionScaleValues(
  system: CompleteDesignSystemDataset["system"],
  domain: "spacing" | "size" | "radius",
  modeValues: ModeParameterValues,
) {
  const document = system.foundations[domain];
  const rules = document.pendingRules
    ? [...system.rules, ...document.pendingRules]
    : system.rules;
  return document.scales.filter(isFoundationPublished).map((scale) => {
    const generate =
      domain === "radius"
        ? generateRadiusScale
        : domain === "spacing"
          ? generateSpacingScale
          : generateSizeScale;
    const values = generate(scale, rules, system.scaleTypes, modeValues);
    if (
      domain === "radius" &&
      dimensionIssues(values, "non-negative").variant === "negative"
    )
      throw new Error(
        `Invalid Radius scale "${scale.name}": values must be finite and non-negative.`,
      );
    return { scale, values };
  });
}

function overrideEvidence(row: BrowserToken): Partial<AnalysisRecord> {
  return {
    tokenType: row.type,
    tokenStatus: row.status,
    browserTokenId: row.id,
    ...(row.nameOverridden || row.valueOverridden
      ? {
          overrides: {
            ...(row.nameOverridden ? { generatedName: row.generatedName } : {}),
            ...(row.valueOverridden
              ? { generatedValue: row.generatedValue }
              : {}),
          },
        }
      : {}),
  };
}

export function projectAuthoringDataset(
  dataset: CompleteDesignSystemDataset,
  source: AnalysisSource,
  browserEdits: BrowserTokenEdits = dataset.system.browserTokenEdits ?? {},
): AnalysisInput {
  const records: AnalysisRecord[] = [];
  const errors: string[] = [];
  const outputIssues: NonNullable<AnalysisInput["outputIssues"]> = [];
  let outputMetadata = emptyOutputMetadata();
  const add = (
    category: string,
    id: string,
    name: string,
    value: unknown,
    pointer: string,
    extra: Partial<AnalysisRecord> = {},
  ) => {
    records.push({
      id: `${category}:${id}`,
      category,
      name,
      value,
      source: "authoring-dataset",
      pointer,
      classification: "authored",
      ...extra,
      ...(category === "tokens" &&
        !extra.structuredName &&
        extra.taxonomy && {
          structuredName: extra.taxonomy.flat,
        }),
    });
  };
  const system = dataset.system;
  for (const [category, value] of Object.entries(system)) {
    if (category === "aliases" || category === "browserTokenEdits") continue;
    if (category === "components") {
      system.components?.components.forEach((component, index) => {
        add(
          "components",
          component.id,
          component.declaration.displayName,
          component.declaration,
          `/system/components/components/${index}`,
          { identity: component.id },
        );
        componentRelationships(component, system.taxonomy).forEach(
          (row, rowIndex) =>
            add(
              "relationships",
              row.uuid,
              `${component.declaration.displayName} ${row.scope.part ?? ""} ${row.scope.property}`.trim(),
              row,
              `/system/components/components/${index}/assignments/${rowIndex}`,
              { identity: row.uuid },
            ),
        );
      });
      continue;
    }
    if (category === "foundations") {
      for (const [foundation, document] of Object.entries(system.foundations))
        add(
          "foundations",
          foundation,
          foundation,
          document,
          `/system/foundations/${foundation}`,
        );
    } else if (category === "structures") {
      system.structures.structures.forEach((structure, index) =>
        add(
          "authoring/structures",
          structure.conceptId,
          structureName(structure, system.taxonomy),
          structure,
          `/system/structures/structures/${index}`,
          { conceptId: structure.conceptId },
        ),
      );
    } else if (Array.isArray(value)) {
      const target =
        category === "modeSets" ? "mode-sets" : `authoring/${category}`;
      value.forEach((entry: { id: string; name?: string }, index) =>
        add(
          target,
          entry.id,
          entry.name ?? entry.id,
          entry,
          `/system/${category}/${index}`,
        ),
      );
    } else
      add(
        `authoring/${category}`,
        category,
        category,
        value,
        `/system/${category}`,
      );
  }
  if (Object.keys(browserEdits).length)
    add(
      "authoring/token-edits",
      "browser",
      "Browser token edits",
      browserEdits,
      "/browserTokenEdits",
    );
  try {
    composeDesignSystemDefaults(
      canonicalDesignSystemDataset(dataset),
      system.scaleTypes,
    );
    outputMetadata = authoringOutputMetadata(dataset, browserEdits);
    const scenarios = new Map<string, ReturnType<typeof outputScenario>>();
    const observe = (
      recordId: string,
      recipeId: string,
      context: Record<string, string>,
      kind: "evaluation" | "serialized-context",
      assignmentIds: string[] = [],
    ) => {
      const scenario = outputScenario(context, outputMetadata.axes, kind);
      scenarios.set(scenario.id, scenario);
      outputMetadata.observations.push({
        recordId: `tokens:${recordId}`,
        origin:
          kind === "evaluation" ? "evaluation-sample" : "generated-output",
        recipeId,
        scenarioId: scenario.id,
        assignmentIds,
        lineage: assignmentIds.length
          ? "generated-baseline-and-edit"
          : "generator-source-only",
      });
      outputMetadata.scenarios = [...scenarios.values()];
    };
    const namedContext = (context: string) =>
      Object.fromEntries(
        (JSON.parse(context) as [string, string][]).flatMap(
          ([axisId, modeId]) => {
            const axis = system.modeSets.find((axis) => axis.id === axisId);
            const mode = axis?.modes.find((mode) => mode.id === modeId);
            return axis && mode ? [[axis.key, mode.key]] : [];
          },
        ),
      );
    const variants = buildTshirtArtifacts(
      {
        colorSystem: system.foundations.color,
        componentSizing: system.componentSizing,
        typography: system.foundations.typography,
        icons: system.foundations.icons,
        spacing: system.foundations.spacing,
        size: system.foundations.size,
        radius: system.foundations.radius,
        elevation: system.foundations.elevation,
        opacity: system.foundations.opacity,
        taxonomy: system.taxonomy,
        structures: system.structures,
        rules: system.rules,
        scaleTypes: system.scaleTypes,
        interpolations: system.interpolations,
        tokenOverrides: system.tokenOverrides,
        modeSets: system.modeSets,
        browserTokenEdits: browserEdits,
      },
      source.kind === "defaults"
        ? "shipped"
        : source.kind === "saved"
          ? "saved"
          : "working",
    );
    if (system.aliases?.tokens.length) {
      const targets = canonicalAliasRows(
        completeAliasSource({
          ...system,
          colorSystem: system.foundations.color,
          ...system.foundations,
          browserTokenEdits: browserEdits,
        }),
        variants,
      );
      for (const alias of aliasReferencePacket(system.aliases, targets)) {
        const target = targets.find((target) => target.rowId === alias.$ref);
        const targetProperty =
          target?.token.projection &&
          designDataNameFields(target.token.projection.flat, target.token.type)
            .property;
        add(
          "compatibility-aliases",
          alias.uuid,
          alias.name,
          undefined,
          "/system/aliases",
          {
            identity: alias.uuid,
            reference: alias.$ref,
            classification: "generated",
            conceptId: alias.aliasId,
            context: namedContext(alias.context),
            ...(targetProperty && {
              structuredName: {
                property: targetProperty,
                legacyKey: alias.name,
              },
            }),
          },
        );
      }
    }
    for (const row of variants.semantics) {
      const taxonomy = projectClassification(
        system.taxonomy,
        row.classification,
        "structures",
      );
      add(
        "tokens",
        row.token.uuid,
        taxonomy.name,
        "$ref" in row.token ? undefined : row.token.value,
        `/system/structures/structures/${system.structures.structures.findIndex((structure) => structure.conceptId === row.structureId)}`,
        {
          classification: "generated",
          identity: row.token.uuid,
          conceptId: row.conceptId,
          structuredName: row.token.name,
          context: row.context,
          taxonomy,
          ...(row.token.$ref && { reference: row.token.$ref }),
          ...(!["elevation", "colors", "opacity"].includes(
            row.target.family,
          ) && { unit: "px" }),
        },
      );
      observe(
        row.token.uuid,
        `structure:${row.structureId}`,
        row.context,
        "serialized-context",
      );
      const observation = outputMetadata.observations.at(-1)!;
      if (row.kind === "override") {
        const assignmentId = browserAssignmentId(
          row.target.nativeId,
          canonicalTokenModeKey(row.selection),
        );
        if (
          outputMetadata.assignments.some(
            (assignment) => assignment.id === assignmentId,
          )
        )
          observation.assignmentIds.push(assignmentId);
      }
    }
    for (const target of variants.primitiveLineage)
      add(
        "authoring/generated-targets",
        target.uuid,
        target.nativeId,
        target,
        "/generated/tshirt/primitiveLineage",
        {
          identity: target.uuid,
          conceptId: target.conceptId,
          classification: "generated",
          context: target.context,
        },
      );
    for (const field of variants.fields)
      if (
        "name" in field &&
        typeof field.name === "string" &&
        variants.semantics.length
      )
        add(
          "fields",
          `tshirt:${field.name}`,
          field.name,
          field,
          "/generated/tshirt/fields",
        );
    const axes = system.modeSets.filter((modeSet) => modeSet.modes.length);
    const count = modeCombinationCount(axes);
    if (count > 256)
      throw new Error(
        `Generation requires ${count} mode combinations; the interactive/report safety limit is 256. No partial token denominator is published.`,
      );
    const activeModes = axes
      .map(modeSetDefaultMode)
      .filter((mode) => mode !== undefined);
    const color = buildCascadeTokenExport({
      base: system.foundations.color,
      opacity: system.foundations.opacity,
      modeSets: system.modeSets,
      activeModes,
      activeTokens: [],
      overrides: system.tokenOverrides,
      browserEdits,
      taxonomy: system.taxonomy,
      rules: system.rules,
    });
    const staticValues = new Map(
      system.foundations.color.dataVisScales.flatMap((scale) =>
        scale.kind === "categorical"
          ? (scale.staticColors ?? [])
              .filter((color) => color.overrideValue !== undefined)
              .map(
                (color) =>
                  [dataVisMemberId(scale.id, color.id), color] as const,
              )
          : [],
      ),
    );
    for (const token of color.tokens) {
      const context = Object.fromEntries(
        axes.flatMap((axis) => {
          const mode = token.name[axis.key];
          return typeof mode === "string" ? [[axis.key, mode]] : [];
        }),
      );
      const taxonomy = color.taxonomy?.projections[token.uuid];
      const shared = staticValues.get(token.uuid);
      const handValue = shared
        ? undefined
        : tokenEdit(browserEdits, token.conceptId ?? token.uuid)?.values[
            contextTokenModeKey(system.modeSets, context)
          ];
      add(
        "tokens",
        token.uuid,
        taxonomy && !blockingProjectionIssues(taxonomy).length
          ? taxonomy.name
          : canonicalJson(token.name),
        token.value,
        "/system/foundations/color",
        {
          structuredName: token.name,
          tokenType: "colors",
          identity: token.uuid,
          conceptId: token.conceptId,
          context,
          classification: "generated",
          ...(taxonomy && { taxonomy }),
          ...(shared && { overrides: { generatedValue: shared.value } }),
          ...(handValue && {
            overrides: { generatedValue: handValue.baseline },
          }),
        },
      );
      observe(
        token.uuid,
        "color-cascade",
        context,
        "serialized-context",
        shared ? [browserAssignmentId(token.uuid, "[]")] : [],
      );
    }
    const combinations = modeCombinations(axes);
    const opacitySource = {
      opacity: system.foundations.opacity,
      colorSystem: system.foundations.color,
      modeSets: system.modeSets,
      browserTokenEdits: browserEdits,
    };
    const opacityIssues = opacityOutputIssues(opacitySource);
    const opacityOutput = opacityRows(opacitySource, system.taxonomy);
    // Without any rows the opacity inventory is unavailable as a whole.
    if (!opacityOutput.length && opacityIssues.length)
      errors.push(...opacityIssues);
    else outputIssues.push(...opacityIssues.map((message) => ({ message })));
    for (const row of opacityOutput) {
      if (!row.uuid || row.issues.length) {
        outputIssues.push(...row.issues.map((message) => ({ message })));
        continue;
      }
      add(
        "tokens",
        row.uuid,
        row.name,
        row.value,
        "/system/foundations/opacity",
        {
          identity: row.uuid,
          browserTokenId: row.conceptId,
          tokenType: "opacity",
          conceptId: row.conceptId,
          context: row.context,
          structuredName: toDesignDataName(
            { scaleIndex: row.scaleIndex, ...row.context },
            { tokenType: "opacity" },
          ),
          classification: "generated",
          ...(row.value !== row.generatedValue && {
            overrides: { generatedValue: row.generatedValue },
          }),
        },
      );
      observe(
        row.uuid,
        "opacity",
        row.context,
        "serialized-context",
        browserEdits[row.conceptId]?.values[row.modeKey]
          ? [browserAssignmentId(row.conceptId, row.modeKey)]
          : [],
      );
    }
    const transparentIssues = transparentScaleOutputIssues(opacitySource);
    outputIssues.push(...transparentIssues.map((message) => ({ message })));
    for (const row of transparentScaleRows(opacitySource, system.taxonomy)) {
      if (row.issues.length) {
        outputIssues.push(...row.issues.map((message) => ({ message })));
        continue;
      }
      add(
        "tokens",
        row.uuid,
        row.name,
        row.value,
        "/system/foundations/opacity",
        {
          identity: row.uuid,
          browserTokenId: row.conceptId,
          tokenType: "colors",
          conceptId: row.conceptId,
          context: row.context,
          structuredName: toDesignDataName(
            { ...row.flat, ...row.context },
            { tokenType: "colors" },
          ),
          classification: "generated",
        },
      );
      observe(row.uuid, "transparent-scale", row.context, "serialized-context");
    }
    for (const modes of combinations) {
      const context = contextForModes(axes, modes);
      const modeValues = resolveModeParameterValues(
        { ...system.foundations, componentSizing: system.componentSizing },
        modes,
        undefined,
        { modeSets: system.modeSets },
      );
      const modeKey = canonicalTokenModeKey(selectionForModes(axes, modes));
      const suffix = canonicalJson(context);
      const elevation = system.foundations.elevation;
      const elevationSources = browserElevationSources(
        elevation,
        generateElevation(
          resolveElevationDocument(
            elevation,
            modes,
            system.modeSets,
            {},
            {
              opacity: system.foundations.opacity,
              colorSystem: system.foundations.color,
              modeSets: system.modeSets,
              browserTokenEdits: browserEdits,
            },
          ),
          system.scaleTypes,
          system.foundations.color.settings.colorOutput,
        ),
        system.taxonomy,
      );
      for (const row of projectBrowserTokens(
        resolveBrowserTokens(elevationSources, browserEdits, modeKey),
        system.taxonomy,
      )) {
        add(
          "tokens",
          `${row.id}:${suffix}`,
          row.name,
          row.literalShadows ?? projectShadowValue(row.shadows ?? []),
          "/system/foundations/elevation",
          {
            classification: "generated",
            conceptId: row.id,
            context,
            taxonomy: row.projection,
            ...overrideEvidence(row),
          },
        );
        observe(`${row.id}:${suffix}`, "elevation", context, "evaluation");
      }
      const typography = system.foundations.typography;
      const resolvedTypography = resolveTypographyDocument(
        system.foundations.typography,
        modes,
        undefined,
        { modeSets: system.modeSets },
      );
      if (isFoundationPublished(typography)) {
        const generated = generateTypography(
          resolvedTypography,
          undefined,
          system.rules,
          system.scaleTypes,
          system.interpolations,
          system.foundations.icons,
        );
        for (const row of projectBrowserTokens(
          resolveBrowserTokens(
            browserSourcesFromOutputs([], generated, [], [], {
              names: typography.metricNames,
              fonts: typography.fonts,
              registry: system.taxonomy,
            }),
            browserEdits,
            modeKey,
          ),
          system.taxonomy,
        )) {
          if (row.fontId) {
            if (
              records.some(
                (record) =>
                  record.category === "tokens" && record.conceptId === row.id,
              )
            )
              continue;
            add(
              "tokens",
              row.rowId!,
              row.name,
              row.value,
              "/system/foundations/typography/fonts",
              {
                classification: "generated",
                identity: row.rowId,
                conceptId: row.id,
                context: {},
                taxonomy: row.projection,
                ...overrideEvidence(row),
              },
            );
            observe(row.rowId!, "typography", {}, "evaluation");
            continue;
          }
          add(
            "tokens",
            `${row.id}:${suffix}`,
            row.name,
            row.value,
            "/system/foundations/typography",
            {
              classification: "generated",
              conceptId: row.id,
              context,
              unit: row.unit || undefined,
              taxonomy: row.projection,
              ...overrideEvidence(row),
            },
          );
          observe(
            `${row.id}:${suffix}`,
            "typography",
            context,
            "evaluation",
            browserEdits[row.id]?.values[modeKey]
              ? [browserAssignmentId(row.id, modeKey)]
              : [],
          );
        }
      }
      for (const domain of DIMENSION_SCOPES) {
        const generated =
          domain === "icons"
            ? iconTokenScales(
                system.foundations.icons,
                resolvedTypography,
                modeValues[TEXT_ZOOM_PARAMETER_ID],
                {
                  rules: system.rules,
                  scaleTypes: system.scaleTypes,
                  interpolations: system.interpolations,
                  modeValues,
                },
              ).filter(({ scale }) => isFoundationPublished(scale))
            : dimensionScaleValues(system, domain, modeValues);
        for (const { scale, values } of generated) {
          const sources = browserSourcesFromOutputs(
            [],
            [],
            domain === "spacing" ? [{ scale, values }] : [],
            domain === "size" ? [{ scale, values }] : [],
            { names: undefined, registry: system.taxonomy },
            undefined,
            domain === "radius" ? [{ scale, values }] : [],
            { iconScales: domain === "icons" ? [{ scale, values }] : [] },
          );
          projectBrowserTokens(
            resolveBrowserTokens(sources, browserEdits, modeKey),
            system.taxonomy,
          ).forEach((row, index) => {
            add(
              "tokens",
              `${row.id}:${suffix}`,
              row.name,
              row.value,
              `/system/foundations/${domain}`,
              {
                classification: "generated",
                conceptId: `${identityFamily(domain)}:${scale.id}:${values[index].step}`,
                context,
                unit: row.unit || undefined,
                taxonomy: row.projection,
                ...overrideEvidence(row),
              },
            );
            observe(
              `${row.id}:${suffix}`,
              `${domain}:${scale.id}`,
              context,
              "evaluation",
              browserEdits[row.id]?.values[modeKey]
                ? [browserAssignmentId(row.id, modeKey)]
                : [],
            );
          });
        }
      }
    }
    {
      outputIssues.push(
        ...buildStylesForSource({
          ...system,
          ...system.foundations,
          colorSystem: system.foundations.color,
          browserTokenEdits: browserEdits,
        }).issues.map((issue) => ({ message: issue.message })),
      );
      const rows = canonicalAliasRows(
        completeAliasSource({
          ...system,
          ...system.foundations,
          colorSystem: system.foundations.color,
          browserTokenEdits: browserEdits,
        }),
        variants,
        "preserve-for-review",
      );
      const retained = records.filter((record) => record.category !== "tokens");
      records.splice(0, records.length, ...retained);
      outputMetadata.observations = outputMetadata.observations.filter(
        (row) => !row.recordId.startsWith("tokens:"),
      );
      for (const row of rows) {
        const context = Object.fromEntries(
          Object.entries(namedContext(row.context)).filter(
            ([axis]) =>
              !row.canonicalName || Object.hasOwn(row.canonicalName, axis),
          ),
        );
        const value = fontFamilyOutputIssue(row.token)
          ? { value: row.token.value }
          : canonicalTokenRecord(row, rows);
        add(
          "tokens",
          row.rowId,
          row.name,
          "value" in value ? value.value : undefined,
          `/browserTokenEdits/${row.token.id}`,
          {
            identity: row.rowId,
            conceptId: row.id,
            context,
            classification: "generated",
            taxonomy: row.token.projection,
            structuredName: row.canonicalName ?? row.token.projection?.flat,
            ...("$ref" in value ? { reference: value.$ref } : {}),
            ...tokenOutputMetadata(row, rows),
            ...overrideEvidence(row.token),
          },
        );
        const recipe = row.token.manual
          ? `manual-token:${row.token.id}`
          : row.token.style
            ? `style:${row.token.style.recipeId}`
            : row.token.semantic
              ? `structure:${row.token.semantic.structureId}`
              : row.token.type === "colors"
                ? "color-cascade"
                : ["elevation", "typography", "opacity"].includes(
                      row.token.type,
                    )
                  ? row.token.type
                  : `${row.token.type}:${row.token.groupId}`;
        const selected = new Map(JSON.parse(row.context) as [string, string][]);
        const assignments = Object.keys(
          browserEdits[row.token.id]?.authoring?.assignments ?? {},
        )
          .filter((key) =>
            (JSON.parse(key) as [string, string][]).every(
              ([axis, mode]) => selected.get(axis) === mode,
            ),
          )
          .map((key) => browserAssignmentId(row.token.id, key));
        const sourceId = row.token.sourceId ?? row.id;
        if (row.token.dataVis?.static && staticValues.has(sourceId))
          assignments.push(browserAssignmentId(sourceId, "[]"));
        observe(row.rowId, recipe, context, "serialized-context", assignments);
      }
      const rowIdsByToken = new Map<string, string[]>();
      const tokenById = new Map(rows.map((row) => [row.token.id, row.token]));
      for (const row of rows)
        rowIdsByToken.set(row.token.id, [
          ...(rowIdsByToken.get(row.token.id) ?? []),
          row.rowId,
        ]);
      const diagnostics = new Map<string, Set<string>>();
      for (const { tokenId, message } of tokenOutputDiagnostics(rows)) {
        const ids = diagnostics.get(message) ?? new Set<string>();
        const token = tokenById.get(tokenId);
        // Only unresolved values block their own rows; lifecycle notes do not.
        if (token && message === fontFamilyOutputIssue(token))
          for (const id of rowIdsByToken.get(tokenId) ?? []) ids.add(id);
        diagnostics.set(message, ids);
      }
      for (const [message, ids] of diagnostics)
        outputIssues.push(
          ids.size ? { message, recordIds: [...ids] } : { message },
        );
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }
  return {
    source,
    records,
    inventoryExclusions: Object.entries(system.foundations).flatMap(
      ([name, document]) => [
        ...("hideFromPublishing" in document &&
        document.hideFromPublishing === true
          ? [
              {
                source: `/system/foundations/${name}`,
                reason:
                  "Foundation is excluded from publishing; no token output is expected.",
              },
            ]
          : []),
        ...("scales" in document && Array.isArray(document.scales)
          ? document.scales.flatMap((scale, index) =>
              "hideFromPublishing" in scale && scale.hideFromPublishing === true
                ? [
                    {
                      source: `/system/foundations/${name}/scales/${index}`,
                      reason:
                        "Scale is excluded from publishing; no token output is expected.",
                    },
                  ]
                : [],
            )
          : []),
      ],
    ),
    outputMetadata,
    inventoryStatus: errors.length ? "partial" : "complete",
    categories: [...new Set(records.map((record) => record.category))].sort(),
    schemas: [
      "app-authoring-dataset-v1",
      ...(records.some(
        (record) =>
          record.category === "authoring/generated-targets" ||
          record.id.startsWith("fields:tshirt:"),
      )
        ? ["spectrum-design-data-tshirt-subset-v1"]
        : []),
    ],
    errors,
    outputIssues,
    limitations: [
      "Authoring definitions are app-owned extensions, not proposed-spec conformance.",
      "UI metadata is excluded. App token values use existing generators, publishing flags, mode owners, and overrides; temporary preview controls are excluded.",
    ],
  };
}

export function defaultsAnalysisInput(): AnalysisInput {
  return projectAuthoringDataset(designSystemDefaults, {
    kind: "defaults",
    root: "shipped app dataset",
    hash: "pending-adapter-sha256",
    revision: String(designSystemDefaults.dataset.revision),
    dirty: false,
    version: String(designSystemDefaults.schemaVersion),
    validator: "generated authoring JSON Schema + identity/reference checks",
  });
}
