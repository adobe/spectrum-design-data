// Copyright 2026 Adobe. All rights reserved.
import { upgradeTypographyFontsSnapshot } from "../typography/fontsUpgrade";
import { upgradeIconsSnapshot } from "../icons/upgrade";
import { iconsDocumentAtom } from "../icons/documentState";
import { ICONS_DEFAULTS } from "../icons/defaults";
import { isIconsDocument, type IconsDocument } from "../icons/model";
import { pendingLayoutScaleAtom } from "../structures/layoutScaleState";
import { atom, type Getter } from "jotai";
import {
  EMPTY_STYLES,
  isStylesDocument,
  type StylesDocument,
} from "../styles/model";
import {
  stylesDocumentAtom,
  selectedStyleIdAtom,
  updateStylesDocumentAtom,
} from "../styles/state";
import { upgradeCanonicalTokenIdentities } from "./canonicalIdentityUpgrade";
import { createScopedStyleCatalog } from "../components/scopedStyleCatalog";
import { assertComponentEditorSources } from "../components/composition";
import { composedStylesOf } from "../styles/composed";
import { reconcileStyleSource } from "../styles/artifacts";
import { tokenIdentity } from "../tokens/canonicalIdentity";
import {
  createIsolatedPersistedStore,
  clearPersistenceIssuesAtom,
  persistedAtom,
} from "../../state/persist";
import { editModeAtom } from "../../state/view/editMode";
import { colorSystemDocumentAtom } from "../color-system/state";
import {
  isColorSystemDocument,
  migrateColorSystemDocument,
  type ColorSystemDocument,
} from "../color-system/model";
import { storedCustomContrasts } from "../color-system/customContrastConfig";
import { typographyDocumentAtom } from "../typography/state";
import { componentSizingDocumentAtom } from "../foundations/componentSizingState";
import {
  COMPONENT_SIZING_DEFAULTS,
  isComponentSizingDocument,
  upgradeTypographySizingDocument,
  type ComponentSizingDocument,
} from "../foundations/componentSizing";
import {
  isTypographyDocument,
  type TypographyDocument,
} from "../typography/model";
import { assertTypographyNames } from "../typography/lineHeightNames";
import { validateTypographyGeneration } from "../typography/typographyGeneration";
import { spacingDocumentAtom } from "../spacing/state";
import {
  isSpacingDocument,
  SPACING_SCHEMA_VERSION,
  type SpacingDocument,
} from "../spacing/model";
import { sizeDocumentAtom } from "../size/state";
import {
  isSizeDocument,
  SIZE_SCHEMA_VERSION,
  type SizeDocument,
} from "../size/model";
import { migrateDimensionScalesToFormulas } from "../scales/foundation";
import {
  migrateScaleTypeLibrary,
  SPACING_SCALE_TYPE_ID,
} from "../scales/scaleType";
import { rulesAtom } from "../logic/library";
import { isRuleList, type Rule } from "../logic/model";
import {
  interpolationsAtom,
  isInterpolationList,
  isScaleTypeList,
  scaleTypesAtom,
} from "../logic/scaleTypeLibrary";
import {
  upgradeLegacyInterpolation,
  type Interpolation,
} from "../scales/interpolationDefinition";
import type { ScaleType } from "../scales/scaleType";
import {
  isTokenOverrideMap,
  tokenOverridesAtom,
  type TokenOverrideMap,
} from "../tokens/overrides";
import { modeSetsAtom } from "../modes/documentState";
import { isModeSetList, type ModeSet } from "../modes/model";
import {
  adaptiveClaimsAtom,
  isAdaptiveClaims,
  type AdaptiveClaims,
} from "../modes/adaptive";
import {
  isPlatformList,
  platformsAtom,
  type Platform,
} from "../platforms/state";
import { browserTokenEditsAtom } from "../tokens/browserEdits";
import {
  isBrowserTokenEdits,
  type BrowserTokenEdits,
} from "../tokens/browserModel";
import {
  restoreTaxonomySnapshotAtom,
  taxonomyDocumentAtom,
} from "../taxonomy/state";
import { taxonomyContributionsEnabledAtom } from "../taxonomy/contributions";
import { isTaxonomyDocument, type TaxonomyDocument } from "../taxonomy/model";
import { designSystemDefaults } from "../../data/defaults";
import { createColorDefaults } from "../../data/defaults";
import { TYPOGRAPHY_DEFAULTS } from "../typography/defaults";
import { SPACING_DEFAULTS } from "../spacing/defaults";
import { SIZE_DEFAULTS } from "../size/defaults";
import { radiusDocumentAtom } from "../radius/state";
import { RADIUS_DEFAULTS } from "../radius/defaults";
import { isRadiusDocument, type RadiusDocument } from "../radius/model";
import { RULE_DEFAULTS } from "../logic/library";
import {
  INTERPOLATION_DEFAULTS,
  SCALE_TYPE_DEFAULTS,
} from "../logic/scaleTypeLibrary";
import { MODE_SET_DEFAULTS } from "../modes/model";
import { ADAPTIVE_CLAIM_DEFAULTS } from "../modes/adaptive";
import { PLATFORM_DEFAULTS } from "../platforms/state";
import {
  foundationModeAttachmentsAtom,
  FOUNDATION_MODE_ATTACHMENT_DEFAULTS,
  savedFoundationModeAttachmentsAtom,
  pruneFoundationModeAttachments,
} from "../../state/view/foundationModeAttachments";
import {
  AUTHORING_RECORD_VERSION,
  writeAuthoringRecord,
  type AuthoringRecord,
} from "./storage";
import { buildTshirtArtifacts } from "../design-data/tshirtArtifacts";
import {
  resolveColorSourceNames,
  resolveDimensionSourceNames,
} from "../taxonomy/naming";
import { normalizeModeState } from "../modes/integrity";
import { modeSelectionAtom } from "../modes/selection";
import {
  elevationDocumentAtom,
  updateElevationDocumentAtom,
} from "../elevation/state";
import { ELEVATION_DEFAULTS } from "../elevation/defaults";
import {
  isElevationDocument,
  type ElevationDocument,
} from "../elevation/model";
import { generateElevation } from "../elevation/generate";
import { resolveElevationDocument } from "../elevation/resolution";
import { registeredSourceName } from "../taxonomy/naming";
import {
  structuresDocumentAtom,
  selectedStructureIdAtom,
  structurePreviewsAtom,
} from "../structures/documentState";
import { structureEditor } from "../structures/variants";
import {
  assertStructureReferences,
  assertStructureTaxonomy,
  isStructuresDocument,
  type StructuresDocument,
} from "../structures/model";
import {
  availablePrimitiveReferences,
  typographyReferenceCoordinates,
} from "../tokens/primitiveIdentity";
import { aliasesAtom } from "../tokens/aliasState";
import {
  planAliasesForSave,
  assertAliasTargets,
  EMPTY_ALIASES,
  isAliasDocument,
  type AliasDocument,
} from "../tokens/aliases";
import {
  canonicalAliasSourceTargets,
  completeAliasSource,
} from "../tokens/aliasTargets";
import { assertCustomContrastNaming } from "../color-system/contrastSteps";
import { reindexedCustomContrastTokenIds } from "../color-system/customContrastNamingChanges";
import { dataVisSourceIssues } from "../color-system/data-vis/references";
import { appliedElementBindings } from "../structures/elementResolution";
import {
  componentDraftRevisionAtom,
  componentsDocumentAtom,
} from "../components/documentState";
import { EMPTY_COMPONENTS, type ComponentsDocument } from "../components/model";
import {
  assertComponentDocument,
  isComponentsDocument,
} from "../components/validation";
import {
  assertComponentReferences,
  componentTokenCatalog,
} from "../components/references";
import {
  registerAuthoringGuard,
  withValidatedAuthoringUpdates,
} from "../../state/authoringGuards";
import { selectAtom } from "jotai/utils";
import { prepareAuthoringSnapshot } from "./snapshotPreparation";
import {
  componentContrastInput,
  componentContrastWitnessAtom,
  matchesComponentContrastWitness,
  validComponentContrastValues,
  type ComponentContrastWitness,
} from "../components/contrastWitness";
import { sameValue } from "../changelog/contract";
import {
  componentColorWitnessAtom,
  type ComponentColorWitness,
} from "../components/colorWitness";
import { opacityDocumentAtom } from "../opacity/state";
import { OPACITY_DEFAULTS } from "../opacity/defaults";
import { isOpacityDocument, type OpacityDocument } from "../opacity/model";
import {
  foundationParameterDefaults,
  isFoundationParameterSettings,
  unavailableModalCapability,
  type FoundationParameterSettings,
} from "../modes/foundationSettings";
import {
  clearRememberedModeSettingsAtom,
  foundationParameterSettingsAtom,
} from "../modes/foundationSettingsState";
import type { NumericSource } from "./numericProposal";
import { presetsDocumentAtom } from "../modes/presetDocumentState";
import {
  isPresetsDocument,
  PRESETS_DEFAULTS,
  type PresetsDocument,
} from "../modes/presets";
import {
  isPageDescriptionsDocument,
  PAGE_DESCRIPTION_DEFAULTS,
  pageDescriptionsAtom,
  type PageDescriptionsDocument,
} from "../pageDescriptions";

export interface EditSessionSnapshot {
  styles?: StylesDocument;
  componentSizing?: ComponentSizingDocument;
  components?: ComponentsDocument;
  aliases?: AliasDocument;
  taxonomy?: TaxonomyDocument;
  colorSystem: ColorSystemDocument;
  typography: TypographyDocument;
  /** Optional only so the type accepts records before the Iconography upgrade; stored checks require it. */
  icons?: IconsDocument;
  /** Optional so snapshots saved before spacing existed stay valid. */
  spacing?: SpacingDocument;
  /** Optional so snapshots saved before size existed stay valid. */
  size?: SizeDocument;
  radius?: RadiusDocument;
  elevation?: ElevationDocument;
  opacity?: OpacityDocument;
  structures?: StructuresDocument;
  /** Optional so snapshots saved before Rules existed stay valid. */
  rules?: Rule[];
  /** Optional so snapshots saved before scale types existed stay valid. */
  scaleTypes?: ScaleType[];
  interpolations?: Interpolation[];
  tokenOverrides: TokenOverrideMap;
  browserTokenEdits?: BrowserTokenEdits;
  modeSets: ModeSet[];
  platforms: Platform[];
  adaptiveClaims: AdaptiveClaims;
  foundationParameterSettings?: FoundationParameterSettings;
  /** Optional so snapshots saved before Presets existed stay valid. */
  presets?: PresetsDocument;
  /** Optional so snapshots saved before page descriptions existed stay valid. */
  pageDescriptions?: PageDescriptionsDocument;
}

const optionalSnapshotField =
  (validate: (value: unknown) => boolean) => (value: unknown) =>
    value === undefined || validate(value);
const snapshotValidators = {
  colorSystem: isColorSystemDocument,
  componentSizing: optionalSnapshotField(isComponentSizingDocument),
  components: optionalSnapshotField(isComponentsDocument),
  aliases: optionalSnapshotField(isAliasDocument),
  taxonomy: optionalSnapshotField(isTaxonomyDocument),
  typography: isTypographyDocument,
  icons: optionalSnapshotField(isIconsDocument),
  spacing: optionalSnapshotField(isSpacingDocument),
  size: optionalSnapshotField(isSizeDocument),
  radius: optionalSnapshotField(isRadiusDocument),
  elevation: optionalSnapshotField(isElevationDocument),
  opacity: optionalSnapshotField(isOpacityDocument),
  styles: optionalSnapshotField(isStylesDocument),
  structures: optionalSnapshotField(isStructuresDocument),
  rules: optionalSnapshotField(isRuleList),
  scaleTypes: optionalSnapshotField(isScaleTypeList),
  interpolations: optionalSnapshotField(isInterpolationList),
  tokenOverrides: isTokenOverrideMap,
  browserTokenEdits: optionalSnapshotField(isBrowserTokenEdits),
  modeSets: isModeSetList,
  platforms: isPlatformList,
  foundationParameterSettings: optionalSnapshotField(
    isFoundationParameterSettings,
  ),
  adaptiveClaims: isAdaptiveClaims,
  presets: optionalSnapshotField(isPresetsDocument),
  pageDescriptions: optionalSnapshotField(isPageDescriptionsDocument),
} satisfies Record<keyof EditSessionSnapshot, (value: unknown) => boolean>;

export function isSnapshot(data: unknown): data is EditSessionSnapshot | null {
  if (data === null) return true;
  if (typeof data !== "object") return false;
  const snapshot = data as Partial<EditSessionSnapshot>;
  return Object.entries(snapshotValidators).every(([key, validate]) =>
    validate(snapshot[key as keyof EditSessionSnapshot]),
  );
}

// This baseline is serialized together with working data by the lifecycle coordinator.
export const editSessionSnapshotAtom =
  persistedAtom<EditSessionSnapshot | null>({
    key: "edit-session/snapshot",
    schemaVersion: AUTHORING_RECORD_VERSION,
    initialize: () => null,
    validate: isSnapshot,
    // v1 predates the color palette; v1 and v2 predate interpolations (then curves) and typography schema 6;
    // v1 to v3 predate user-defined formulas, so their typography, spacing, size and formula library are upgraded together.
    migrate: (data, fromVersion) => {
      if (fromVersion >= 4 && fromVersion < AUTHORING_RECORD_VERSION) {
        const upgraded = upgradeIconsSnapshot(
          upgradeTypographyFontsSnapshot(data),
        );
        return isSnapshot(upgraded) ? upgraded : null;
      }
      if (
        fromVersion < 1 ||
        fromVersion > 3 ||
        !data ||
        typeof data !== "object"
      )
        return null;
      const { curves, ...rest } = data as Record<string, unknown>;
      const migratedTypography = rest.typography;
      const colorSystem =
        fromVersion === 1
          ? migrateColorSystemDocument(rest.colorSystem, 1)
          : rest.colorSystem;
      const spacing =
        (rest.spacing as { schemaVersion?: unknown } | undefined)
          ?.schemaVersion === 3
          ? migrateDimensionScalesToFormulas(
              rest.spacing,
              SPACING_SCHEMA_VERSION,
              SPACING_SCALE_TYPE_ID,
            )
          : rest.spacing;
      const size =
        (rest.size as { schemaVersion?: unknown } | undefined)
          ?.schemaVersion === 1
          ? migrateDimensionScalesToFormulas(
              rest.size,
              SIZE_SCHEMA_VERSION,
              SPACING_SCALE_TYPE_ID,
            )
          : rest.size;
      const scaleTypes = Array.isArray(rest.scaleTypes)
        ? migrateScaleTypeLibrary(rest.scaleTypes)
        : rest.scaleTypes;
      // Spacing, size and the formula library are optional in older snapshots; only a failed upgrade of a present one discards it.
      if (
        !colorSystem ||
        !migratedTypography ||
        (rest.spacing !== undefined && !spacing) ||
        (rest.size !== undefined && !size) ||
        (Array.isArray(rest.scaleTypes) && !scaleTypes)
      )
        return null;
      return upgradeIconsSnapshot({
        ...rest,
        colorSystem,
        typography: upgradeTypographySizingDocument(migratedTypography),
        spacing,
        size,
        ...(scaleTypes !== undefined && { scaleTypes }),
        ...(Array.isArray(curves) && {
          interpolations: curves.map(upgradeLegacyInterpolation),
        }),
      }) as unknown as EditSessionSnapshot;
    },
  });

function captureSourceSnapshot(get: Getter): EditSessionSnapshot {
  const snapshot: EditSessionSnapshot = {
    styles: get(stylesDocumentAtom),
    componentSizing: get(componentSizingDocumentAtom),
    components: get(componentsDocumentAtom),
    aliases: get(aliasesAtom),
    taxonomy: get(taxonomyDocumentAtom),
    colorSystem: get(colorSystemDocumentAtom),
    typography: get(typographyDocumentAtom),
    icons: get(iconsDocumentAtom),
    spacing: get(spacingDocumentAtom),
    size: get(sizeDocumentAtom),
    radius: get(radiusDocumentAtom),
    elevation: get(elevationDocumentAtom),
    opacity: get(opacityDocumentAtom),
    structures: get(structuresDocumentAtom),
    rules: get(rulesAtom),
    scaleTypes: get(scaleTypesAtom),
    interpolations: get(interpolationsAtom),
    tokenOverrides: get(tokenOverridesAtom),
    browserTokenEdits: get(browserTokenEditsAtom),
    modeSets: get(modeSetsAtom),
    platforms: get(platformsAtom),
    adaptiveClaims: get(adaptiveClaimsAtom),
    foundationParameterSettings: get(foundationParameterSettingsAtom),
    presets: get(presetsDocumentAtom),
    pageDescriptions: get(pageDescriptionsAtom),
  };
  return snapshot;
}

export const authoringSourceSnapshotAtom = selectAtom(
  atom(captureSourceSnapshot),
  (snapshot) => snapshot,
  (left, right) =>
    Object.keys(left).every(
      (key) =>
        left[key as keyof EditSessionSnapshot] ===
        right[key as keyof EditSessionSnapshot],
    ),
);

export function captureSnapshot(get: Getter): EditSessionSnapshot {
  return prepareAuthoringSnapshot(captureSourceSnapshot(get));
}

export const authoringSnapshotAtom = atom((get) =>
  prepareAuthoringSnapshot(get(authoringSourceSnapshotAtom)),
);

export function createDefaultSnapshot(): EditSessionSnapshot {
  return {
    styles: structuredClone(designSystemDefaults.system.styles ?? EMPTY_STYLES),
    componentSizing: structuredClone(
      designSystemDefaults.system.componentSizing ?? COMPONENT_SIZING_DEFAULTS,
    ),
    components: structuredClone(
      designSystemDefaults.system.components ?? EMPTY_COMPONENTS,
    ),
    aliases: structuredClone(EMPTY_ALIASES),
    taxonomy: structuredClone(designSystemDefaults.system.taxonomy),
    colorSystem: createColorDefaults(),
    typography: structuredClone(TYPOGRAPHY_DEFAULTS),
    icons: structuredClone(ICONS_DEFAULTS),
    spacing: structuredClone(SPACING_DEFAULTS),
    size: structuredClone(SIZE_DEFAULTS),
    radius: structuredClone(RADIUS_DEFAULTS),
    elevation: structuredClone(ELEVATION_DEFAULTS),
    opacity: structuredClone(OPACITY_DEFAULTS),
    structures: structuredClone(designSystemDefaults.system.structures),
    rules: structuredClone([...RULE_DEFAULTS]),
    scaleTypes: structuredClone([...SCALE_TYPE_DEFAULTS]),
    interpolations: structuredClone([...INTERPOLATION_DEFAULTS]),
    tokenOverrides: {},
    browserTokenEdits: structuredClone(
      designSystemDefaults.system.browserTokenEdits ?? {},
    ),
    modeSets: structuredClone([...MODE_SET_DEFAULTS]),
    platforms: structuredClone([...PLATFORM_DEFAULTS]),
    adaptiveClaims: { ...ADAPTIVE_CLAIM_DEFAULTS },
    foundationParameterSettings: foundationParameterDefaults(),
    presets: structuredClone(PRESETS_DEFAULTS),
    pageDescriptions: structuredClone(PAGE_DESCRIPTION_DEFAULTS),
  };
}

/** A color witness is a shortcut that must give the same result as a cold check. */
export function assertStoredSnapshot(
  value: unknown,
  colorWitness: ComponentColorWitness | null = null,
): asserts value is EditSessionSnapshot {
  if (
    !isSnapshot(value) ||
    value === null ||
    !value.taxonomy ||
    !value.icons ||
    !value.spacing ||
    !value.size ||
    !value.radius ||
    !value.elevation ||
    !value.opacity ||
    !value.structures ||
    !value.rules ||
    !value.scaleTypes ||
    !value.interpolations ||
    !value.browserTokenEdits
  ) {
    throw new Error("Stored authoring data is invalid or incomplete.");
  }
  if (!value.components)
    throw new Error("Stored component authoring data is incomplete.");
  assertStructureTaxonomy(value.structures, value.taxonomy);
  assertStructureReferences(
    value.structures,
    availablePrimitiveReferences({
      spacing: value.spacing,
      size: value.size,
      radius: value.radius,
      elevation: value.elevation,
      color: value.colorSystem,
      typography: value.typography,
      icons: value.icons,
    }),
    undefined,
    value.typography,
  );
  resolveColorSourceNames(value.colorSystem, value.taxonomy);
  assertCustomContrastNaming(value.colorSystem, value.rules);
  const dataVisIssues = dataVisSourceIssues(value.colorSystem, value.modeSets);
  if (dataVisIssues.length)
    throw new Error(
      `Stored data vis sources are invalid. ${dataVisIssues.join(" ")}`,
    );
  for (const axis of value.modeSets)
    for (const mode of axis.modes) {
      for (const [scaleId, patches] of Object.entries(
        mode.foundations.color?.scaleContrasts ?? {},
      )) {
        const scale = value.colorSystem.scales.find(
          (scale) => scale.id === scaleId,
        );
        const custom = scale && storedCustomContrasts(scale);
        if (
          !custom ||
          Object.keys(patches).some(
            (id) => !custom.steps.some((step) => step.id === id),
          )
        ) {
          throw new Error(
            "Stored modes reference an unavailable custom contrast step.",
          );
        }
      }
    }
  if (
    !value.colorSystem.scales.some(
      (scale) => scale.id === value.colorSystem.backgroundScaleId,
    ) ||
    value.colorSystem.scales.some((scale) =>
      scale.stops.some(
        (stop) =>
          stop.paletteColorId &&
          !value.colorSystem.palette.some(
            (color) => color.id === stop.paletteColorId,
          ),
      ),
    )
  ) {
    throw new Error(
      "Stored colors reference an unavailable background scale or palette color.",
    );
  }
  const platformIds = new Set(value.platforms.map((platform) => platform.id));
  if (
    value.modeSets.some((set) =>
      set.modes.some((mode) =>
        mode.platformIds.some((id) => !platformIds.has(id)),
      ),
    )
  ) {
    throw new Error("Stored modes reference an unavailable platform.");
  }
  resolveDimensionSourceNames(value.spacing, value.taxonomy, "spacing");
  resolveDimensionSourceNames(value.size, value.taxonomy, "size");
  resolveDimensionSourceNames(value.radius, value.taxonomy, "radius");
  registeredSourceName(value.taxonomy, value.elevation.name, "elevation");
  const opacitySource = {
    opacity: value.opacity,
    colorSystem: value.colorSystem,
    modeSets: value.modeSets,
    browserTokenEdits: value.browserTokenEdits,
  };
  generateElevation(
    resolveElevationDocument(
      value.elevation,
      [],
      value.modeSets,
      {},
      opacitySource,
    ),
    value.scaleTypes,
  );
  if (
    Object.entries(value.browserTokenEdits).some(
      ([id, edit]) =>
        id.startsWith("elevation-") && Object.keys(edit.values).length,
    )
  ) {
    throw new Error(
      "Complete shadow overrides are not supported. Edit Elevation at its source.",
    );
  }
  for (const modeSet of value.modeSets)
    for (const mode of modeSet.modes) {
      if (
        Object.keys(mode.foundations.elevation?.layerOpacities ?? {}).some(
          (id) => !value.elevation!.layers.some((layer) => layer.id === id),
        )
      ) {
        throw new Error("Stored mode references an unavailable shadow.");
      }
      generateElevation(
        resolveElevationDocument(
          value.elevation,
          [mode],
          value.modeSets,
          {},
          opacitySource,
        ),
        value.scaleTypes,
      );
    }
  if (!value.typography.metricNames)
    throw new Error("Stored typography has no registered metric names.");
  assertTypographyNames(value.typography, value.taxonomy);
  if (
    value.foundationParameterSettings &&
    unavailableModalCapability(
      value.modeSets,
      value.foundationParameterSettings,
    )
  )
    throw new Error(
      "Enable this parameter's Modal setting in Foundations before restoring its mode-set support.",
    );
  const normalized = normalizeModeState({
    modeSets: value.modeSets,
    selection: {},
    claims: value.adaptiveClaims,
  });
  if (normalized.corrections.length)
    throw new Error(
      `Stored mode ownership is invalid: ${normalized.corrections.join("; ")}.`,
    );
  for (const modeSet of value.modeSets)
    for (const mode of modeSet.modes) {
      const color = mode.foundations.color;
      if (
        color?.backgroundScaleId &&
        !value.colorSystem.scales.some(
          (scale) => scale.id === color.backgroundScaleId,
        )
      )
        throw new Error(
          "Stored mode references an unavailable background scale.",
        );
    }
  const formulas = new Set(value.scaleTypes.map((item) => item.id));
  const rules = new Set(
    value.rules
      .filter((item) => item.type === "rounding")
      .map((item) => item.id),
  );
  const interpolations = new Set(value.interpolations.map((item) => item.id));
  if (
    !formulas.has(value.typography.scaleTypeId) ||
    value.typography.lineHeights.some(
      (card) => !interpolations.has(card.adaptive.interpolationId),
    ) ||
    value.scaleTypes.some(
      (formula) =>
        formula.textSizeAdaptation &&
        !interpolations.has(formula.textSizeAdaptation.interpolationId),
    ) ||
    !rules.has(value.typography.textRoundingRuleId) ||
    !rules.has(value.typography.lineHeightRoundingRuleId) ||
    !rules.has(value.icons.roundingRuleId) ||
    [
      ...value.spacing.scales,
      ...value.size.scales,
      ...value.radius.scales,
      ...value.icons.scales,
    ].some(
      (scale) =>
        !formulas.has(scale.scaleTypeId) || !rules.has(scale.roundingRuleId),
    )
  ) {
    throw new Error(
      "Stored foundations reference an unavailable formula, interpolation, or rounding rule.",
    );
  }
  validateTypographyGeneration(
    value.typography,
    value.rules,
    value.scaleTypes,
    value.interpolations,
    value.icons,
  );
  const typographyCoordinates = [
    ...typographyReferenceCoordinates(value.typography),
  ].map(([id, coordinates]) => ({
    id,
    family: "typography" as const,
    ...coordinates,
  }));
  for (const structure of value.structures.structures)
    appliedElementBindings(structure, value.rules, typographyCoordinates);
  if (value.aliases?.tokens.length) {
    assertAliasTargets(
      value.aliases,
      canonicalAliasSourceTargets(
        completeAliasSource(value),
        value.structures.structures.length
          ? buildTshirtArtifacts(value)
          : undefined,
      ),
    );
  }
  assertComponentDocument(value.components, value.taxonomy);
  assertComponentEditorSources(
    value.components.components,
    value.structures.structures,
    value.styles ? composedStylesOf(value.styles) : [],
  );
  if (
    value.components.components.some(
      (component) => component.assignments.length,
    )
  ) {
    assertComponentReferences(
      value.components,
      value.taxonomy,
      componentTokenCatalog(value, colorWitness),
      { sourceOnly: true },
    );
  }
}

/** Bumped by Reset all and Cancel so results calculated for replaced data are not shown. */
export const authoringResetRevisionAtom = atom(0);

/** View settings survive a data restore unless they point at something the restored data lacks. */
const keepValidViewStateAtom = atom(null, (get, set) => {
  const structures = new Map(
    get(structuresDocumentAtom).structures.map((item) => [
      item.conceptId,
      item,
    ]),
  );
  const selectedStructure = get(selectedStructureIdAtom);
  if (selectedStructure && !structures.has(selectedStructure))
    set(selectedStructureIdAtom, null);
  const previews = get(structurePreviewsAtom);
  let previewsChanged = false;
  const keptPreviews = Object.fromEntries(
    Object.entries(previews).flatMap(([id, preview]) => {
      const structure = structures.get(id);
      if (!structure) {
        previewsChanged = true;
        return [];
      }
      // Drop choices for properties the restored data lacks, so a re-added property starts at its default.
      const propertyIds = new Set(
        structureEditor(structure).properties.map((property) => property.id),
      );
      const options = Object.fromEntries(
        Object.entries(preview.options).filter(([key]) => propertyIds.has(key)),
      );
      const booleans = Object.fromEntries(
        Object.entries(preview.booleans).filter(([key]) =>
          propertyIds.has(key),
        ),
      );
      if (
        Object.keys(options).length === Object.keys(preview.options).length &&
        Object.keys(booleans).length === Object.keys(preview.booleans).length
      )
        return [[id, preview]];
      previewsChanged = true;
      return [[id, { ...preview, options, booleans }]];
    }),
  );
  if (previewsChanged) set(structurePreviewsAtom, keptPreviews);
  const selectedStyle = get(selectedStyleIdAtom);
  if (
    selectedStyle &&
    !get(stylesDocumentAtom).recipes.some(
      (recipe) => recipe.id === selectedStyle,
    )
  )
    set(selectedStyleIdAtom, null);
});

/** Replaces authored data. Unsaved drafts tied to the old data are dropped; view settings are kept. */
export const restoreAuthoringSnapshotAtom = atom(
  null,
  (_get, set, snapshot: EditSessionSnapshot) => {
    assertStoredSnapshot(snapshot);
    set(pendingLayoutScaleAtom, null);
    set(clearRememberedModeSettingsAtom);
    set(taxonomyContributionsEnabledAtom, false);
    try {
      set(
        restoreTaxonomySnapshotAtom,
        snapshot.taxonomy ??
          structuredClone(designSystemDefaults.system.taxonomy),
      );
      set(colorSystemDocumentAtom, snapshot.colorSystem);
      set(
        componentSizingDocumentAtom,
        snapshot.componentSizing ?? { ...COMPONENT_SIZING_DEFAULTS },
      );
      set(typographyDocumentAtom, snapshot.typography);
      set(iconsDocumentAtom, snapshot.icons!);
      if (snapshot.spacing) set(spacingDocumentAtom, snapshot.spacing);
      if (snapshot.size) set(sizeDocumentAtom, snapshot.size);
      if (snapshot.radius) set(radiusDocumentAtom, snapshot.radius);
      if (snapshot.elevation) set(elevationDocumentAtom, snapshot.elevation);
      if (snapshot.opacity) set(opacityDocumentAtom, snapshot.opacity);
      set(structuresDocumentAtom, snapshot.structures!);
      set(stylesDocumentAtom, snapshot.styles ?? structuredClone(EMPTY_STYLES));
      if (
        JSON.stringify(_get(componentsDocumentAtom)) !==
        JSON.stringify(snapshot.components)
      ) {
        set(componentDraftRevisionAtom, (revision) => revision + 1);
      }
      set(componentsDocumentAtom, snapshot.components!);
      if (snapshot.rules) set(rulesAtom, snapshot.rules);
      if (snapshot.scaleTypes) set(scaleTypesAtom, snapshot.scaleTypes);
      if (snapshot.interpolations)
        set(interpolationsAtom, snapshot.interpolations);
      set(tokenOverridesAtom, snapshot.tokenOverrides);
      set(aliasesAtom, snapshot.aliases ?? structuredClone(EMPTY_ALIASES));
      set(browserTokenEditsAtom, snapshot.browserTokenEdits ?? {});
      set(modeSetsAtom, snapshot.modeSets);
      set(platformsAtom, snapshot.platforms);
      set(adaptiveClaimsAtom, {});
      set(
        foundationParameterSettingsAtom,
        snapshot.foundationParameterSettings ??
          foundationParameterDefaults(snapshot.adaptiveClaims),
      );
      set(
        presetsDocumentAtom,
        snapshot.presets ?? structuredClone(PRESETS_DEFAULTS),
      );
      set(
        pageDescriptionsAtom,
        snapshot.pageDescriptions ?? structuredClone(PAGE_DESCRIPTION_DEFAULTS),
      );
      set(
        modeSelectionAtom,
        normalizeModeState({
          modeSets: snapshot.modeSets,
          selection: _get(modeSelectionAtom),
          claims: {},
        }).selection,
      );
    } finally {
      set(taxonomyContributionsEnabledAtom, true);
    }
    set(keepValidViewStateAtom);
  },
);

export function captureAuthoringRecord(
  get: Getter,
): AuthoringRecord<EditSessionSnapshot> {
  const allocations = new Map<string, string>();
  const working = upgradeCanonicalTokenIdentities(
    reconcileStyleSource(captureSnapshot(get)),
    allocations,
  );
  const saved = upgradeCanonicalTokenIdentities(
    get(editSessionSnapshotAtom) ?? createDefaultSnapshot(),
    allocations,
  );
  return {
    version: AUTHORING_RECORD_VERSION,
    working,
    saved,
    isEditing: get(editModeAtom),
    attachments: pruneFoundationModeAttachments(
      get(foundationModeAttachmentsAtom),
      working.modeSets,
    ),
    savedAttachments: pruneFoundationModeAttachments(
      get(savedFoundationModeAttachmentsAtom),
      saved.modeSets,
    ),
  };
}

export const enterEditModeAtom = atom(null, (get, set) => {
  if (!get(editSessionSnapshotAtom))
    set(editSessionSnapshotAtom, captureSnapshot(get));
  set(editModeAtom, true);
});

export const cancelEditAtom = atom(null, (get, set) => {
  const snapshot = get(editSessionSnapshotAtom);
  if (snapshot) {
    const attachments = pruneFoundationModeAttachments(
      get(savedFoundationModeAttachmentsAtom),
      snapshot.modeSets,
    );
    writeAuthoringRecord({
      version: AUTHORING_RECORD_VERSION,
      working: snapshot,
      saved: snapshot,
      isEditing: false,
      attachments,
      savedAttachments: attachments,
    });
    set(restoreAuthoringSnapshotAtom, structuredClone(snapshot));
    set(foundationModeAttachmentsAtom, structuredClone(attachments));
    set(authoringResetRevisionAtom, (revision) => revision + 1);
  }
  set(editModeAtom, false);
});

/** Save commits working data and its cancellation baseline together. */
export const saveEditAtom = atom(null, (get, set) => {
  const snapshot = upgradeCanonicalTokenIdentities(
    reconcileStyleSource(structuredClone(captureSnapshot(get))),
  );
  const attachments = structuredClone(
    pruneFoundationModeAttachments(
      get(foundationModeAttachmentsAtom),
      snapshot.modeSets,
    ),
  );
  assertStoredSnapshot({ ...snapshot, aliases: EMPTY_ALIASES });
  const generated = buildTshirtArtifacts(snapshot, "saved");
  const previous = get(editSessionSnapshotAtom) ?? createDefaultSnapshot();
  assertStoredSnapshot(previous);
  const aliasPlan = planAliasesForSave(
    snapshot.aliases ?? EMPTY_ALIASES,
    canonicalAliasSourceTargets(
      completeAliasSource(previous),
      buildTshirtArtifacts(previous, "saved"),
    ),
    canonicalAliasSourceTargets(completeAliasSource(snapshot), generated),
    new Set(
      [
        ...reindexedCustomContrastTokenIds(
          previous.colorSystem,
          snapshot.colorSystem,
          previous.rules!,
          snapshot.rules!,
        ),
      ].map(
        (id) =>
          tokenIdentity(snapshot.browserTokenEdits ?? {}, id)?.conceptId ?? id,
      ),
    ),
  );
  snapshot.aliases = aliasPlan.document;
  const edits = snapshot.browserTokenEdits ?? {};
  const componentsChanged =
    JSON.stringify(get(componentsDocumentAtom)) !==
    JSON.stringify(snapshot.components);
  const taxonomyChanged =
    snapshot.taxonomy &&
    JSON.stringify(get(taxonomyDocumentAtom)) !==
      JSON.stringify(snapshot.taxonomy);
  // Save reconciles Style publications; working data must keep the same result.
  const stylesChanged =
    snapshot.styles &&
    JSON.stringify(get(stylesDocumentAtom)) !== JSON.stringify(snapshot.styles);
  withValidatedAuthoringUpdates(
    get,
    new Map<string, unknown>([
      ["tokens/browser/edits", edits],
      ["tokens/aliases", snapshot.aliases],
      ...(componentsChanged
        ? [["components", snapshot.components] as const]
        : []),
      ...(stylesChanged ? [["design/styles", snapshot.styles] as const] : []),
      ...(taxonomyChanged
        ? [["registry/taxonomy", snapshot.taxonomy] as const]
        : []),
    ]),
    () => {
      writeAuthoringRecord({
        version: AUTHORING_RECORD_VERSION,
        working: snapshot,
        saved: snapshot,
        isEditing: get(editModeAtom),
        attachments,
        savedAttachments: attachments,
      });
      if (componentsChanged) set(componentsDocumentAtom, snapshot.components!);
      if (stylesChanged) set(stylesDocumentAtom, snapshot.styles!);
      set(browserTokenEditsAtom, edits);
      set(aliasesAtom, snapshot.aliases!);
      if (taxonomyChanged) set(restoreTaxonomySnapshotAtom, snapshot.taxonomy!);
      set(editSessionSnapshotAtom, snapshot);
    },
  );
  if (componentsChanged)
    set(componentDraftRevisionAtom, (revision) => revision + 1);
  set(foundationModeAttachmentsAtom, attachments);
  set(savedFoundationModeAttachmentsAtom, attachments);
  set(clearPersistenceIssuesAtom, "authoring");
  set(clearRememberedModeSettingsAtom);
  return { skippedAliases: aliasPlan.skippedNames };
});

export const submitForReviewAtom = atom(null, (_get, set) => {
  set(editModeAtom, false);
});

export const resetAllAuthoringAtom = atom(null, (get, set) => {
  const snapshot = createDefaultSnapshot();
  assertStoredSnapshot(snapshot);
  writeAuthoringRecord(
    {
      version: AUTHORING_RECORD_VERSION,
      working: snapshot,
      saved: snapshot,
      isEditing: get(editModeAtom),
      attachments: structuredClone(FOUNDATION_MODE_ATTACHMENT_DEFAULTS),
      savedAttachments: structuredClone(FOUNDATION_MODE_ATTACHMENT_DEFAULTS),
    },
    true,
  );
  set(restoreAuthoringSnapshotAtom, snapshot);
  set(componentDraftRevisionAtom, (revision) => revision + 1);
  set(editSessionSnapshotAtom, structuredClone(snapshot));
  set(
    foundationModeAttachmentsAtom,
    structuredClone(FOUNDATION_MODE_ATTACHMENT_DEFAULTS),
  );
  set(
    savedFoundationModeAttachmentsAtom,
    structuredClone(FOUNDATION_MODE_ATTACHMENT_DEFAULTS),
  );
  set(clearPersistenceIssuesAtom, "authoring");
  set(authoringResetRevisionAtom, (revision) => revision + 1);
});

const componentSourceFields: Record<string, keyof EditSessionSnapshot> = {
  "foundations/color": "colorSystem",
  "foundations/typography": "typography",
  "foundations/icons": "icons",
  "foundations/spacing": "spacing",
  "foundations/size": "size",
  "foundations/radius": "radius",
  "foundations/elevation": "elevation",
  "foundations/opacity": "opacity",
  "design/structures": "structures",
  "design/styles": "styles",
  "registry/taxonomy": "taxonomy",
  "modes/mode-sets": "modeSets",
  "foundations/parameter-settings": "foundationParameterSettings",
  "rules/library": "rules",
  "logic/scale-types": "scaleTypes",
  "logic/interpolations": "interpolations",
  components: "components",
  "tokens/browser/edits": "browserTokenEdits",
  "tokens/color/overrides": "tokenOverrides",
};

const numericValidationSourceFields = {
  ...componentSourceFields,
  "tokens/aliases": "aliases",
  platforms: "platforms",
  "modes/adaptive-claims": "adaptiveClaims",
} satisfies Record<string, keyof EditSessionSnapshot>;

const hydrateNumericValidationAtom = atom(
  null,
  (_get, set, source: EditSessionSnapshot) => {
    if (source.componentSizing)
      set(componentSizingDocumentAtom, source.componentSizing);
    set(editModeAtom, true);
  },
);

/** Hydrates a new isolated store without requiring the old source to generate. */
export function createNumericValidationStore(source: EditSessionSnapshot) {
  if (!isSnapshot(source) || source === null)
    throw new Error("The numeric edit has invalid source data.");
  const store = createIsolatedPersistedStore(
    new Map(
      Object.entries(numericValidationSourceFields).flatMap(
        ([key, field]): [string, unknown][] =>
          source[field] === undefined ? [] : [[key, source[field]]],
      ),
    ),
  );
  store.set(hydrateNumericValidationAtom, source);
  return store;
}

function requiredNumericSource<Value>(value: Value | undefined): Value {
  if (value === undefined)
    throw new Error("The numeric edit is missing its source document.");
  return value;
}

export const applyNumericSourceAtom = atom(
  null,
  (
    _get,
    set,
    input: { source: EditSessionSnapshot; fields: NumericSource[] },
  ) => {
    const source = input.source;
    const write: Partial<Record<NumericSource, () => void>> = {
      colorSystem: () => set(colorSystemDocumentAtom, source.colorSystem),
      componentSizing: () =>
        set(
          componentSizingDocumentAtom,
          requiredNumericSource(source.componentSizing),
        ),
      typography: () => set(typographyDocumentAtom, source.typography),
      icons: () => set(iconsDocumentAtom, requiredNumericSource(source.icons)),
      spacing: () =>
        set(spacingDocumentAtom, requiredNumericSource(source.spacing)),
      size: () => set(sizeDocumentAtom, requiredNumericSource(source.size)),
      radius: () =>
        set(radiusDocumentAtom, requiredNumericSource(source.radius)),
      elevation: () =>
        set(
          updateElevationDocumentAtom,
          requiredNumericSource(source.elevation),
        ),
      opacity: () =>
        set(opacityDocumentAtom, requiredNumericSource(source.opacity)),
      styles: () =>
        set(updateStylesDocumentAtom, requiredNumericSource(source.styles)),
      structures: () =>
        set(structuresDocumentAtom, requiredNumericSource(source.structures)),
      rules: () => set(rulesAtom, requiredNumericSource(source.rules)),
      scaleTypes: () =>
        set(scaleTypesAtom, requiredNumericSource(source.scaleTypes)),
      interpolations: () =>
        set(interpolationsAtom, requiredNumericSource(source.interpolations)),
      modeSets: () => set(modeSetsAtom, source.modeSets),
      taxonomy: () =>
        set(taxonomyDocumentAtom, requiredNumericSource(source.taxonomy)),
      foundationParameterSettings: () =>
        set(
          foundationParameterSettingsAtom,
          requiredNumericSource(source.foundationParameterSettings),
        ),
    };
    const priority = (field: NumericSource) =>
      field === "taxonomy" ? -1 : field === "styles" ? 1 : 0;
    const fields = [...input.fields].sort((a, b) => priority(a) - priority(b));
    for (const field of fields) {
      const apply = write[field];
      if (!apply)
        throw new Error(`The numeric edit cannot apply the ${field} source.`);
      apply();
    }
  },
);
interface ContrastProofCache {
  witness?: ComponentContrastWitness;
  signature?: string;
  input?: ReturnType<typeof componentContrastInput>;
}
const contrastProofCacheAtom = atom((): ContrastProofCache => ({}));
const scopedStyleCatalogAtom = atom(createScopedStyleCatalog);
function matchesAcceptedContrastWitness(
  get: Getter,
  candidate: EditSessionSnapshot,
) {
  const witness = get(componentContrastWitnessAtom);
  if (!witness || !validComponentContrastValues(candidate)) return false;
  const cached = get(contrastProofCacheAtom);
  if (cached.witness !== witness || cached.signature !== witness.signature) {
    const current = get(authoringSourceSnapshotAtom);
    cached.witness = witness;
    cached.signature = witness.signature;
    cached.input = matchesComponentContrastWitness(witness, current)
      ? componentContrastInput(current)
      : undefined;
  }
  // Store-owned inputs are immutable; public witness matching stays cold.
  return (
    cached.input !== undefined &&
    sameValue(cached.input, componentContrastInput(candidate))
  );
}
registerAuthoringGuard("component-dependencies", (get, updates) => {
  const overrides = Object.fromEntries(
    [...updates].flatMap(([key, next]) =>
      componentSourceFields[key] ? [[componentSourceFields[key], next]] : [],
    ),
  );
  if (!Object.keys(overrides).length || !get(taxonomyContributionsEnabledAtom))
    return;
  if (
    !updates.has("components") &&
    !get(componentsDocumentAtom).components.some(
      (component) => component.assignments.length || component.editor,
    )
  )
    return;
  for (const [key, next] of updates) {
    const field = componentSourceFields[key];
    if (field && !snapshotValidators[field](next))
      throw new Error(
        "The component dependency update has invalid source data.",
      );
  }
  const candidate = { ...captureSnapshot(get), ...overrides };
  if (!candidate.taxonomy)
    throw new Error("The component dependency update has invalid source data.");
  if (updates.size === 1 && updates.has("design/styles")) {
    const current = get(stylesDocumentAtom);
    if (
      candidate.styles?.schemaVersion === current.schemaVersion &&
      candidate.styles.recipes === current.recipes &&
      candidate.styles.publications === current.publications &&
      candidate.styles.colorRoles === current.colorRoles &&
      candidate.styles.composedStyles === current.composedStyles
    )
      return;
  }
  if (
    updates.has("foundations/color") &&
    !updates.has("components") &&
    matchesAcceptedContrastWitness(get, candidate)
  )
    return;
  const components = candidate.components ?? get(componentsDocumentAtom);
  assertComponentEditorSources(
    components.components,
    candidate.structures?.structures ?? [],
    candidate.styles ? composedStylesOf(candidate.styles) : [],
  );
  assertComponentDocument(components, candidate.taxonomy);
  // Only assignments read tokens; skip building the catalog without them.
  if (!components.components.some((component) => component.assignments.length))
    return;
  assertComponentReferences(
    components,
    candidate.taxonomy,
    updates.size === 1 && updates.has("design/styles")
      ? get(scopedStyleCatalogAtom)(
          get(authoringSourceSnapshotAtom),
          candidate,
          get(componentColorWitnessAtom),
        )
      : componentTokenCatalog(candidate, get(componentColorWitnessAtom)),
    { sourceOnly: true },
  );
});
