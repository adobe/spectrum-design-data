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
import type { ComponentVisualSample } from "../components/visualProjection";
import type { ComponentVisualRender } from "../components/visualRuntime";
import {
  componentEditorData,
  componentEditorSamples,
  type ComponentEditorView,
  type StructureResolver,
} from "../components/editorSamples";
import type { StructureLookup } from "../components/structureParts";
import { EMPTY_STRUCTURE_PREVIEW } from "../structures/variants";
import { structureCatalog } from "../components/settings";
import type { ComponentEditorData, Selection } from "../components/editorModel";
import type { JsonObject } from "../components/model";
import { resolveCompositionResult } from "../structures/composition";
import { stylesDocumentAtom } from "../styles/state";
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
  /** The component editor's view and selection; required for components. */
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
    if (!input.componentEditor)
      throw new Error("The component preview needs an editor view.");
    const data = componentEditorData(component, extras.componentRecipe);
    const result = componentEditorSamples(
      component,
      data.editor,
      extras.componentRecipe,
      {
        ...input.componentEditor,
        ...componentEditorRequest(store, data.editor),
      },
    );
    return {
      kind: "components" as const,
      samples: result.samples as ComponentVisualSample[],
      references: [] as ExtractAtomValue<typeof primitiveReferencesAtom>,
      mode,
      label:
        input.componentPreview?.label ||
        component.declaration.displayName ||
        component.declaration.name,
      states: input.componentPreview?.states ?? [],
      icon: input.componentPreview?.icon,
      components: [component.declaration as unknown as JsonObject],
      issues: [...data.issues, ...result.issues],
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

/** Resolves a component's Structure layers through the Structures resolver. */
/**
 * The Structures, Styles and catalog a component editor draws and exports
 * with, read from one snapshot store. The preview and Impact share it.
 */
export function componentEditorRequest(
  store: ReturnType<typeof createNumericValidationStore>,
  editor: ComponentEditorData,
) {
  const structureList = store.get(structuresDocumentAtom).structures;
  const hasStructure = editor.layers.some(function visit(layer): boolean {
    return (
      layer.kind === "structureReference" ||
      (layer.kind === "layout" && layer.children.some(visit))
    );
  });
  return {
    catalog: structureCatalog(structureList),
    ...(hasStructure
      ? { structures: structureResolver(store, structureList) }
      : {}),
    ...(editor.styles?.length
      ? {
          styles: styleLinkContext(
            store.get(stylesDocumentAtom),
            store.get(componentTokensAtom),
            store.get(browserModeContextAtom).key,
          ),
        }
      : {}),
  };
}

function structureResolver(
  store: ReturnType<typeof createNumericValidationStore>,
  catalog: ExtractAtomValue<typeof structuresDocumentAtom>["structures"],
): { lookup: StructureLookup; resolve: StructureResolver } {
  const byId = new Map(catalog.map((entry) => [entry.conceptId, entry]));
  let shared:
    | {
        references: ExtractAtomValue<typeof primitiveReferencesAtom>;
        rules: ExtractAtomValue<typeof rulesAtom>;
        textStyles: ExtractAtomValue<typeof previewTextStyleSourceAtom>;
      }
    | undefined;
  const bundles = new Map<
    string,
    ExtractAtomValue<typeof focusedTshirtArtifactsAtom>
  >();
  return {
    lookup: (id) => byId.get(id),
    resolve(id, size, selection) {
      const source = byId.get(id);
      if (!source)
        return { status: "error", error: "Its Structure is unavailable." };
      shared ??= {
        references: store.get(primitiveReferencesAtom),
        rules: store.get(rulesAtom),
        textStyles: store.get(previewTextStyleSourceAtom),
      };
      if (!bundles.has(id)) {
        store.set(selectedStructureIdAtom, id);
        bundles.set(id, store.get(focusedTshirtArtifactsAtom));
      }
      const generation = bundles.get(id);
      const options: Record<string, string> = {};
      const booleans: Record<string, boolean> = {};
      for (const [property, value] of Object.entries(selection))
        if (typeof value === "boolean") booleans[property] = value;
        else options[property] = String(value);
      return resolveCompositionResult(
        source,
        catalog,
        shared.references,
        shared.rules,
        generation?.status === "ready" ? generation.bundle : undefined,
        {},
        size,
        undefined,
        {},
        options,
        1,
        { [id]: { ...EMPTY_STRUCTURE_PREVIEW, options, booleans } },
        shared.textStyles,
      );
    },
  };
}
