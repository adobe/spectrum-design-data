// Copyright 2026 Adobe. All rights reserved.
import {
  createNumericValidationStore,
  type EditSessionSnapshot,
} from "./state";
import { modeSelectionAtom } from "../modes/selection";
import {
  previewOverridesAtom,
  type PreviewOverrides,
} from "../modes/previewState";
import {
  selectedStyleIdAtom,
  stylePreviewArtifactsAtom,
  stylePreviewContextsStateAtom,
  previewTextStyleSourceAtom,
} from "../styles/state";
import {
  selectedStructureIdAtom,
  structuresDocumentAtom,
} from "../structures/documentState";
import { selectedStructureAtom } from "../structures/state";
import { primitiveReferencesAtom } from "../tokens/primitiveReferenceState";
import { focusedTshirtArtifactsAtom } from "../design-data/tshirtState";
import { browserModeContextAtom } from "../tokens/browserState";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import { rulesAtom } from "../logic/library";
import type { ExtractAtomValue } from "jotai";
import { spacingDocumentAtom, generatedSpacingAtom } from "../spacing/state";
import { sizeDocumentAtom, generatedSizeAtom } from "../size/state";
import { radiusDocumentAtom, generatedRadiusAtom } from "../radius/state";
import {
  elevationDocumentAtom,
  resolvedElevationAtom,
  generatedElevationAtom,
} from "../elevation/state";
import { activeModesAtom } from "../modes/selection";
import { generatedIconsAtom } from "../icons/state";
import { foundationDocumentsAtom } from "../modes/foundationDocuments";
import { modeParameterValuesAtom } from "../modes/parameterValues";
import { modeSetsAtom } from "../modes/documentState";
import { scaleTypesAtom } from "../logic/scaleTypeLibrary";
import { interpolationsAtom } from "../logic/scaleTypeLibrary";
import { iconsDocumentAtom } from "../icons/documentState";
import {
  resolvedTypographyDocumentAtom,
  typographyDocumentAtom,
} from "../typography/state";
import { buildIconScaleComparisons } from "../icons/comparisons";
import { opacityResultAtom, opacitySourceAtom } from "../opacity/state";
import { opacityObservations } from "../opacity/analysis";
import type { DimensionDocument } from "../scales/foundation";
import {
  assertEditorPreviewKind,
  type EditorPreviewKind,
} from "./editorPreviewKinds";
import {
  componentVisualData,
  emptyComponentPreview,
} from "../components/visualModel";
import {
  projectComponentVisualSample,
  type ComponentVisualSample,
} from "../components/visualProjection";
import type { ComponentVisualRender } from "../components/visualRuntime";
import {
  componentEditorData,
  componentEditorSamples,
  type ComponentEditorView,
} from "../components/editorSamples";
import { structureCatalog } from "../components/settings";
import type { Selection } from "../components/editorModel";
import type { JsonObject } from "../components/model";
import { structureCanvasGrid } from "../structures/canvasGrid";
import { resolveCompositionResult } from "../structures/composition";
import { styleLibraryArtifactsAtom, stylesDocumentAtom } from "../styles/state";
import { styleLinkContext } from "../components/styleLinks";
import { componentTokensAtom } from "../components/state";
import { contextForModes, modeSetDefaultMode } from "../modes/combinations";

export interface EditorPreviewInput {
  kind: EditorPreviewKind;
  source: EditSessionSnapshot;
  selection: ExtractAtomValue<typeof modeSelectionAtom>;
  overrides: PreviewOverrides;
  selectedId: string | null;
  componentPreview?: { label: string; states: string[]; icon?: string };
  /** Set by the component editor: draws its editor data instead of the old visual data. */
  componentEditor?: { view: ComponentEditorView; selection: Selection };
}

/** Loaded outside the synchronous computation (the worker imports it lazily). */
export interface EditorPreviewExtras {
  componentRecipe?: JsonObject;
}

export interface StructurePreviewReferencesCache {
  key?: string;
  value?: ExtractAtomValue<typeof primitiveReferencesAtom>;
}

export function computeEditorPreview(
  input: EditorPreviewInput,
  referencesCache?: StructurePreviewReferencesCache,
  extras: EditorPreviewExtras = {},
) {
  assertEditorPreviewKind(input.kind);
  const store = createNumericValidationStore(input.source);
  store.set(modeSelectionAtom, input.selection);
  store.set(previewOverridesAtom, input.overrides);
  if (input.kind === "components") {
    const component = input.source.components?.components.find(
      (entry) => entry.id === input.selectedId,
    );
    if (!component) throw new Error("This component is unavailable.");
    const axes = store.get(modeSetsAtom).filter((axis) => axis.modes.length);
    const context = contextForModes(
      axes,
      axes.map(
        (axis) =>
          axis.modes.find((mode) => mode.id === input.selection[axis.id]) ??
          modeSetDefaultMode(axis)!,
      ),
    );
    const mode = Object.fromEntries(
      Object.entries(context).map(([key, value]) => [key, String(value)]),
    );
    if (input.componentEditor) {
      const data = componentEditorData(component, extras.componentRecipe);
      const stylesDocument = data.editor.styles?.length
        ? store.get(stylesDocumentAtom)
        : undefined;
      const result = componentEditorSamples(
        component,
        data.editor,
        extras.componentRecipe,
        {
          ...input.componentEditor,
          catalog: structureCatalog(
            store.get(structuresDocumentAtom).structures,
          ),
          ...(stylesDocument && {
            styles: styleLinkContext(
              stylesDocument,
              store.get(componentTokensAtom),
              store.get(browserModeContextAtom).key,
            ),
          }),
        },
      );
      return {
        kind: "components" as const,
        samples: result.samples as ComponentVisualSample[],
        references: [] as ExtractAtomValue<typeof primitiveReferencesAtom>,
        mode,
        label:
          input.componentPreview?.label ??
          component.declaration.displayName ??
          component.declaration.name,
        states: input.componentPreview?.states ?? [],
        icon: input.componentPreview?.icon,
        components: [component.declaration as unknown as JsonObject],
        issues: [...data.issues, ...result.issues],
        renders: null as ComponentVisualRender[] | null,
      };
    }
    const editor = componentVisualData(component);
    const references = store.get(primitiveReferencesAtom);
    const catalog = store.get(structuresDocumentAtom).structures;
    const structureBundles = new Map<
      string,
      ExtractAtomValue<typeof focusedTshirtArtifactsAtom>
    >();
    const hasStyle = [editor.parts, ...Object.values(editor.differences)].some(
      (parts) => Object.values(parts).some((part) => part.styleId),
    );
    const styles = hasStyle
      ? store.get(styleLibraryArtifactsAtom)
      : { rows: [], issues: [] };
    const samples: ComponentVisualSample[] = structureCanvasGrid(
      editor.properties,
      emptyComponentPreview,
    ).flatMap((column) =>
      column.cells.map((cell) => ({
        key: cell.key,
        column: column.label,
        label: cell.label,
        preview: { ...cell.preview, activePropertyId: column.propertyId },
        states: input.componentPreview?.states ?? [],
        ...projectComponentVisualSample(
          component,
          { ...cell.preview, activePropertyId: column.propertyId },
          {
            references,
            styles: store.get(stylesDocumentAtom).recipes,
            styleRows: styles.rows,
            styleIssues: styles.issues,
            structure(id, size) {
              const source = catalog.find((entry) => entry.conceptId === id);
              if (!source)
                return {
                  styles: {},
                  issues: ["The bound Structure is unavailable."],
                };
              if (!structureBundles.has(id)) {
                store.set(selectedStructureIdAtom, id);
                structureBundles.set(id, store.get(focusedTshirtArtifactsAtom));
              }
              const generation = structureBundles.get(id);
              const result = resolveCompositionResult(
                source,
                catalog,
                references,
                store.get(rulesAtom),
                generation?.status === "ready" ? generation.bundle : undefined,
                input.selection,
                size,
              );
              return result.status === "ready"
                ? {
                    styles: result.value.resolved.styles,
                    issues: [
                      ...result.value.issues,
                      ...result.value.warnings,
                      ...(result.value.children.length
                        ? [
                            "Only this Structure's root layout is bound; its child layers are not inserted.",
                          ]
                        : []),
                      ...Object.values(result.value.resolved.issues).filter(
                        (issue): issue is string => !!issue,
                      ),
                    ],
                  }
                : { styles: {}, issues: [result.error] };
            },
          },
        ),
      })),
    );
    return {
      kind: "components" as const,
      samples,
      references,
      mode,
      label: input.componentPreview?.label ?? "Action button",
      states: input.componentPreview?.states ?? [],
      icon: input.componentPreview?.icon,
      components: undefined as JsonObject[] | undefined,
      issues: [] as string[],
      renders: null as ComponentVisualRender[] | null,
    };
  }
  if (
    input.kind === "spacing" ||
    input.kind === "size" ||
    input.kind === "radius"
  ) {
    const state = {
      spacing: {
        document: spacingDocumentAtom,
        generated: generatedSpacingAtom,
      },
      size: { document: sizeDocumentAtom, generated: generatedSizeAtom },
      radius: { document: radiusDocumentAtom, generated: generatedRadiusAtom },
    }[input.kind];
    return {
      kind: "dimension" as const,
      document: store.get<DimensionDocument>(state.document),
      scales: store.get(state.generated),
      documents: store.get(foundationDocumentsAtom),
      current: store.get(modeParameterValuesAtom),
      rules: store.get(rulesAtom),
      scaleTypes: store.get(scaleTypesAtom),
      modeSets: store.get(modeSetsAtom),
    };
  }
  if (input.kind === "elevation")
    return {
      kind: "elevation" as const,
      document: store.get(resolvedElevationAtom),
      levels: store.get(generatedElevationAtom),
      registry: store.get(taxonomyDocumentAtom),
    };
  if (input.kind === "elevation-analysis")
    return {
      kind: "elevation-analysis" as const,
      document: store.get(elevationDocumentAtom),
      modeSets: store.get(modeSetsAtom),
      activeModes: store.get(activeModesAtom),
      preview: input.overrides,
      opacitySource: store.get(opacitySourceAtom),
    };
  if (input.kind === "icons")
    return {
      kind: "icons" as const,
      scales: store.get(generatedIconsAtom),
    };
  if (input.kind === "icon-analysis") {
    const icons = store.get(iconsDocumentAtom);
    const typography = store.get(typographyDocumentAtom);
    const library = {
      rules: store.get(rulesAtom),
      scaleTypes: store.get(scaleTypesAtom),
      interpolations: store.get(interpolationsAtom),
    };
    return {
      kind: "icon-analysis" as const,
      comparisons: icons.scales.map((scale) => {
        try {
          return {
            scale,
            datasets: buildIconScaleComparisons(
              icons,
              scale,
              typography,
              store.get(modeSetsAtom),
              library,
              store.get(resolvedTypographyDocumentAtom),
            ),
          };
        } catch (failure) {
          return {
            scale,
            error: failure instanceof Error ? failure.message : String(failure),
          };
        }
      }),
    };
  }
  if (input.kind === "opacity") {
    const source = store.get(opacitySourceAtom);
    const result = store.get(opacityResultAtom);
    let profile: ReturnType<typeof opacityObservations> | undefined;
    let error: string | undefined;
    try {
      profile = opacityObservations(
        result,
        source.colorSystem.settings.colorOutput,
      );
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure);
    }
    return { kind: "opacity" as const, source, result, profile, error };
  }
  if (input.kind === "styles") {
    store.set(selectedStyleIdAtom, input.selectedId);
    return {
      kind: "styles" as const,
      artifacts: store.get(stylePreviewArtifactsAtom),
      contexts: store.get(stylePreviewContextsStateAtom),
    };
  }
  if (input.kind !== "structures")
    throw new Error(`No editor preview is defined for "${input.kind}".`);
  store.set(selectedStructureIdAtom, input.selectedId);
  // Structure edits do not change the upstream primitive reference inputs.
  const referenceKey = referencesCache
    ? JSON.stringify({
        ...input,
        source: { ...input.source, structures: undefined },
      })
    : undefined;
  const references =
    referencesCache?.key === referenceKey && referencesCache?.value
      ? referencesCache.value
      : store.get(primitiveReferencesAtom);
  if (referencesCache) {
    referencesCache.key = referenceKey;
    referencesCache.value = references;
  }
  return {
    kind: "structures" as const,
    structure: store.get(selectedStructureAtom),
    references,
    taxonomy: store.get(taxonomyDocumentAtom),
    rules: store.get(rulesAtom),
    catalog: store.get(structuresDocumentAtom).structures,
    generation: store.get(focusedTshirtArtifactsAtom),
    mode: store.get(browserModeContextAtom),
    textStyles: store.get(previewTextStyleSourceAtom),
  };
}
export type EditorPreviewOutput = ReturnType<typeof computeEditorPreview>;
