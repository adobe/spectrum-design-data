// Copyright 2026 Adobe. All rights reserved.
import { Button, ActionButton, Text } from "@react-spectrum/s2";
import Add from "@react-spectrum/s2/icons/Add";
import {
  atom,
  useAtomValue,
  useSetAtom,
  useStore,
  type ExtractAtomValue,
} from "jotai";
import {
  useCallback,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useCanvasPanZoom } from "../../panels/design/useCanvasPanZoom";
import { editModeAtom } from "../../state/view/editMode";
import {
  assignStructureAtom,
  selectedStructureAtom,
  structuresDocumentAtom,
  selectedStructureIdAtom,
  renameStructureAtom,
} from "../../features/structures/state";
import {
  resolveStructure,
  UNMEASURED_LAYOUT,
  type PreviewLayoutContext,
} from "../../features/structures/resolution";
import { StructureEditorPanel } from "../../panels/structures/StructureEditorPanel";
import { StructurePreview } from "./StructurePreview";
import { StructureElementEditorPanel } from "../../panels/structures/StructureElementEditorPanel";
import {
  insertElementAtom,
  insertLayoutAtom,
  insertStructureInstanceAtom,
  removeElementAtom,
  restoreElementAtom,
  selectedElementIdAtom,
  setReferenceSettingAtom,
  updateElementAtom,
} from "../../features/structures/elementState";
import { StructureReferenceSettings } from "../../panels/structures/StructureReferenceSettings";
import { resolveElements } from "../../features/structures/elementResolution";
import {
  bindingSizeResults,
  type BindingSizeResult,
} from "../../features/structures/bindingSizeResults";
import { bindingRuleNotes } from "../../features/structures/bindingRuleNotes";
import {
  DERIVED_PADDING_SLOTS,
  structureSlot,
  type StructureSlot,
} from "../../features/structures/model";
import { offeredProperties } from "../../features/structures/passAlong";
import "./StructureDesignView.css";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { DesignEditorPanel } from "../../panels/design/DesignEditorPanel";
import { EditorIssues } from "../../panels/design/EditorIssues";
import { EditorEmptyState } from "../../panels/design/EditorEmptyState";
import {
  isLeaf,
  structureCandidates,
} from "../../features/structures/children";
import {
  resolveCompositionResult,
  structureHasIndentation,
} from "../../features/structures/composition";
import { measureCompositionLayouts } from "./compositionMeasurement";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { ZoomBar } from "../../components/ZoomBar";
import { StructureMetadataPanel } from "../../panels/structures/StructureMetadataPanel";
import { StructureProperties } from "../../panels/structures/StructureProperties";
import {
  structurePreviewStateAtom,
  updateStructureEditorAtom,
  restoreStructureEditorRemovalAtom,
} from "../../features/structures/variantState";
import { structurePreviewsAtom } from "../../features/structures/documentState";
import {
  findStructureLayer,
  structureLayers,
  structureLayerPreview,
} from "../../features/structures/layers";
import {
  resolveStructureOptions,
  structureEditor,
} from "../../features/structures/variants";
import { activeVariant } from "../../features/structures/variantOperations";
import { structureCanvasGrid } from "../../features/structures/canvasGrid";
import { StructureOptionSample } from "./StructureOptionSample";
import { useNotify } from "../../components/notifications/notificationContext";
import { configuredStructure } from "../../features/structures/configuration";
import { editStructureOptionBindingsAtom } from "../../features/structures/configurationState";
import { useEditorPreview } from "../../features/edit-session/useEditorPreview";
import type { EditorPreviewOutput } from "../../features/edit-session/editorPreviewWork";
import { primitiveReferencesAtom } from "../../features/tokens/primitiveReferenceState";

const variantLabelTextStyles = style({ color: "neutral-subdued" });
const variantColumnLabelTextStyles = style({ color: "neutral" });

const structureDesignInputAtom = atom((get) => ({
  structure: get(selectedStructureAtom),
  editing: get(editModeAtom),
  catalog: get(structuresDocumentAtom).structures,
  selectedElementId: get(selectedElementIdAtom),
}));

export function StructureDesignView() {
  const incoming = useAtomValue(structureDesignInputAtom);
  const result = useEditorPreview(
    "structures",
    incoming.structure?.conceptId ?? null,
  );
  const referenceCache = useRef<{
    signature: string;
    references: Extract<
      EditorPreviewOutput,
      { kind: "structures" }
    >["references"];
  }>(undefined);
  const references = useMemo(() => {
    if (result.ready?.value.kind !== "structures") return undefined;
    const next = result.ready.value.references;
    const signature = JSON.stringify(next);
    if (referenceCache.current?.signature === signature)
      return referenceCache.current.references;
    referenceCache.current = { signature, references: next };
    return next;
  }, [result.ready?.value]);
  const deferred = useDeferredValue(incoming);
  const pending =
    incoming.structure !== null &&
    incoming.structure.conceptId !== deferred.structure?.conceptId;
  const displayed = pending ? deferred : incoming;
  const status = pending ? "pending" : result.status;
  const content = useMemo(
    () =>
      result.ready?.value.kind === "structures" &&
      result.ready.input.selectedId ===
        (displayed.structure?.conceptId ?? null) && (
        <StructureDesignContent
          status={status}
          error={result.error}
          onRetry={result.retry}
          input={{
            ...result.ready.value,
            ...displayed,
            references: references ?? result.ready.value.references,
            previewStructure: result.ready.value.structure,
            previewCatalog: result.ready.value.catalog,
          }}
        />
      ),
    [displayed, result.ready, references, status, result.error, result.retry],
  );
  // Only the canvas waits for derived work; editing panels stay usable.
  return (
    <div
      className="structureDesignWork"
      inert={
        pending ||
        result.ready?.input.selectedId !==
          (incoming.structure?.conceptId ?? null) ||
        undefined
      }
    >
      {content || (
        <DerivedContentBoundary
          state={status}
          label="Updating Structure preview"
          error={result.error}
          onRetry={result.retry}
        >
          <div />
        </DerivedContentBoundary>
      )}
    </div>
  );
}

function StructureDesignContent({
  input,
  status,
  error,
  onRetry,
}: {
  status: "pending" | "ready" | "unavailable";
  error?: string;
  onRetry?: () => void;
  input: ExtractAtomValue<typeof structureDesignInputAtom> &
    Omit<
      Extract<EditorPreviewOutput, { kind: "structures" }>,
      "structure" | "catalog"
    > & {
      previewStructure: Extract<
        EditorPreviewOutput,
        { kind: "structures" }
      >["structure"];
      previewCatalog: Extract<
        EditorPreviewOutput,
        { kind: "structures" }
      >["catalog"];
    };
}) {
  const notify = useNotify();
  const {
    structure: authoredStructure,
    references,
    editing,
    taxonomy,
    rules,
    catalog,
    generation,
    mode,
    selectedElementId,
    textStyles,
    previewStructure,
    previewCatalog,
  } = input;
  const preview = useAtomValue(structurePreviewStateAtom);
  const [previews, setPreviews] = [
    useAtomValue(structurePreviewsAtom),
    useSetAtom(structurePreviewsAtom),
  ];
  const setPreview = useSetAtom(structurePreviewStateAtom);
  const updateEditor = useSetAtom(updateStructureEditorAtom);
  const editOptionBindings = useSetAtom(editStructureOptionBindingsAtom);
  const restoreEditor = useSetAtom(restoreStructureEditorRemovalAtom);
  const [addOptionRequest, setAddOptionRequest] = useState(0);
  const [canvasCell, setCanvasCell] = useState<string | null>(null);
  const [propertyScope, setPropertyScope] = useState<"parent" | "local">(
    "parent",
  );
  const effective = useMemo(
    () =>
      previewStructure
        ? resolveStructureOptions(previewStructure, preview)
        : null,
    [previewStructure, preview],
  );
  const structure = effective?.structure ?? null;
  const variant = useMemo(
    () =>
      authoredStructure
        ? activeVariant(
            authoredStructure,
            preview.activePropertyId,
            preview.options,
            preview.booleans,
          )
        : null,
    [
      authoredStructure,
      preview.activePropertyId,
      preview.options,
      preview.booleans,
    ],
  );
  const canvasGrid = authoredStructure
    ? structureCanvasGrid(
        offeredProperties(authoredStructure, catalog),
        preview,
        canvasCell,
      )
    : [];
  const assign = useSetAtom(assignStructureAtom);
  const rename = useSetAtom(renameStructureAtom);
  const store = useStore();
  const selectStructure = useSetAtom(selectedStructureIdAtom);
  const insertStructure = useSetAtom(insertStructureInstanceAtom);
  const insertLayout = useSetAtom(insertLayoutAtom);
  const selectElement = useSetAtom(selectedElementIdAtom);
  const insert = useSetAtom(insertElementAtom),
    updateElement = useSetAtom(updateElementAtom);
  const setReferenceSetting = useSetAtom(setReferenceSettingAtom);

  const selectedLayer = authoredStructure
    ? findStructureLayer(
        structureLayers(authoredStructure, catalog, {
          ...previews,
          [authoredStructure.conceptId]: preview,
        }),
        selectedElementId,
      )
    : undefined;
  const selectedElement = selectedLayer?.child;
  const inspectorSource =
    selectedLayer?.layout ?? selectedLayer?.owner ?? authoredStructure;
  const inspectorPath = selectedLayer?.layout
    ? selectedLayer.path
    : selectedLayer?.owner.conceptId !== authoredStructure?.conceptId &&
        selectedLayer
      ? selectedLayer.path.slice(0, selectedLayer.path.lastIndexOf("/"))
      : "";
  const inspectorPreview =
    inspectorSource?.conceptId === authoredStructure?.conceptId
      ? preview
      : inspectorSource
        ? structureLayerPreview(inspectorSource, previews)
        : preview;
  const setInspectorPreview = (patch: Partial<typeof preview>) => {
    setPropertyScope("local");
    if (
      !inspectorSource ||
      inspectorSource.conceptId === authoredStructure?.conceptId
    ) {
      setPreview(patch);
      return;
    }
    setPreviews((current) => ({
      ...current,
      [inspectorSource.conceptId]: { ...inspectorPreview, ...patch },
    }));
  };
  const hasInspector = !!inspectorSource;
  // Stable across canvas-only renders (such as panning) so the settings panel reuses its picker options.
  const inspectorStructure = useMemo(
    () =>
      hasInspector && authoredStructure
        ? configuredStructure(authoredStructure, inspectorPath, catalog, {
            ...previews,
            [authoredStructure.conceptId]: preview,
          }).structure
        : null,
    [
      hasInspector,
      authoredStructure,
      inspectorPath,
      catalog,
      previews,
      preview,
    ],
  );
  const inspectorVariant = useMemo(
    () =>
      inspectorSource
        ? activeVariant(
            inspectorSource,
            inspectorPreview.activePropertyId,
            inspectorPreview.options,
            inspectorPreview.booleans,
          )
        : null,
    [
      inspectorSource,
      inspectorPreview.activePropertyId,
      inspectorPreview.options,
      inspectorPreview.booleans,
    ],
  );
  const parentVariant =
    propertyScope === "parent" && variant?.option && !variant.isDefault
      ? variant
      : null;
  const elements = useMemo(
    () =>
      structure
        ? resolveElements(structure, references, rules, "m", textStyles)
        : [],
    [structure, references, rules, textStyles],
  );
  const stage = useRef<HTMLDivElement>(null);
  const canvasContent = useRef<HTMLDivElement>(null);
  const natural = useRef<HTMLDivElement>(null);
  const canvas = useCanvasPanZoom(".structurePreview");
  const [layout, setLayout] = useState<PreviewLayoutContext>(UNMEASURED_LAYOUT);
  const [moduleLayouts, setModuleLayouts] = useState<
    Record<string, PreviewLayoutContext>
  >({});
  const resolved = useMemo(
    () =>
      structure
        ? resolveStructure(
            structure,
            references,
            layout,
            preview.indentationLevel,
          )
        : null,
    [structure, references, layout, preview.indentationLevel],
  );
  const compositionResult = useMemo(() => {
    if (
      !previewStructure ||
      !authoredStructure ||
      generation.status !== "ready"
    )
      return null;
    return resolveCompositionResult(
      previewStructure,
      previewCatalog,
      references,
      rules,
      generation.bundle,
      Object.fromEntries(JSON.parse(mode.key) as [string, string][]),
      "m",
      layout,
      moduleLayouts,
      preview.options,
      preview.indentationLevel,
      { ...previews, [authoredStructure.conceptId]: preview },
      textStyles,
    );
  }, [
    previewStructure,
    authoredStructure,
    previewCatalog,
    references,
    rules,
    generation,
    mode.key,
    layout,
    moduleLayouts,
    previews,
    preview,
    textStyles,
  ]);
  const composition =
    compositionResult?.status === "ready" ? compositionResult.value : null;
  const measurementKey = JSON.stringify([
    resolved?.styles,
    resolved?.intrinsicStyles,
    composition?.children ?? elements,
  ]);
  const naturalInvalid =
    elements.some((element) => element.issues.length) ||
    (!!resolved &&
      [
        "gap",
        "paddingTop",
        "paddingRight",
        "paddingBottom",
        "paddingLeft",
      ].some((slot) => slot in resolved.issues));
  useLayoutEffect(() => {
    if (!stage.current || !natural.current) return;
    const measure = () => {
      const frame = stage.current;
      const sample = natural.current;
      if (!frame || !sample) return;
      const rect = sample.getBoundingClientRect();
      const next: PreviewLayoutContext = {
        availableWidth: frame.clientWidth,
        availableHeight: frame.clientHeight,
        naturalWidth: naturalInvalid ? null : rect.width,
        naturalHeight: naturalInvalid ? null : rect.height,
      };
      setLayout((previous) =>
        Object.keys(next).every(
          (key) =>
            next[key as keyof PreviewLayoutContext] ===
            previous[key as keyof PreviewLayoutContext],
        )
          ? previous
          : next,
      );
      if (!resolved) return;
      const modules = measureCompositionLayouts(sample, frame, resolved);
      setModuleLayouts((previous) =>
        JSON.stringify(previous) === JSON.stringify(modules)
          ? previous
          : modules,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage.current);
    observer.observe(natural.current);
    return () => observer.disconnect();
  }, [measurementKey, structure?.conceptId, naturalInvalid, resolved]);
  const requireCurrentStructure = useCallback(() => {
    const current = store.get(selectedStructureAtom);
    if (!current || current.conceptId !== structure?.conceptId)
      throw new Error(
        "The selected Structure has changed. Reopen its settings before editing.",
      );
    return current;
  }, [store, structure?.conceptId]);
  const requireCurrentInspector = useCallback(() => {
    requireCurrentStructure();
    const current = store
      .get(structuresDocumentAtom)
      .structures.find((item) => item.conceptId === inspectorSource?.conceptId);
    if (!current)
      throw new Error("The selected layout is no longer available.");
    return current;
  }, [requireCurrentStructure, store, inspectorSource?.conceptId]);
  const layoutInsertionPreview = (id: string) => {
    const owner = catalog.find((item) => item.conceptId === id);
    if (!owner) throw new Error("The selected layout is no longer available.");
    return structureLayerPreview(owner, previews);
  };
  const inspectorLayout = selectedLayer?.layout
    ? (moduleLayouts[selectedLayer.path] ?? UNMEASURED_LAYOUT)
    : selectedLayer?.owner.conceptId !== authoredStructure?.conceptId &&
        selectedLayer
      ? (moduleLayouts[
          selectedLayer.path.slice(0, selectedLayer.path.lastIndexOf("/"))
        ] ?? UNMEASURED_LAYOUT)
      : layout;
  const inspectorSizeResults = useMemo(() => {
    if (!inspectorStructure || generation.status !== "ready") return undefined;
    const selection = Object.fromEntries(
      JSON.parse(mode.key) as [string, string][],
    );
    const results: Partial<Record<StructureSlot, BindingSizeResult[]>> = {};
    for (const binding of inspectorStructure.properties) {
      const slot = structureSlot(binding);
      if (!slot || !(DERIVED_PADDING_SLOTS as readonly string[]).includes(slot))
        continue;
      results[slot] = bindingSizeResults(
        generation.bundle,
        inspectorStructure.conceptId,
        binding.id,
        selection,
        references,
        inspectorPreview.options,
      );
    }
    return results;
  }, [
    inspectorStructure,
    generation,
    mode.key,
    references,
    inspectorPreview.options,
  ]);
  const inspectorRuleNotes = useMemo(() => {
    if (!inspectorStructure) return undefined;
    const ready = generation.status === "ready" ? generation : undefined;
    const selection = Object.fromEntries(
      JSON.parse(mode.key) as [string, string][],
    );
    return bindingRuleNotes(inspectorStructure, rules, (bindingId) =>
      ready
        ? bindingSizeResults(
            ready.bundle,
            inspectorStructure.conceptId,
            bindingId,
            selection,
            references,
            inspectorPreview.options,
          )
        : [],
    );
  }, [
    inspectorStructure,
    rules,
    generation,
    mode.key,
    references,
    inspectorPreview.options,
  ]);
  const inspectorSettings = useMemo(
    () =>
      inspectorStructure && (
        <StructureEditorPanel
          embedded
          key={inspectorStructure.conceptId}
          structure={inspectorStructure}
          references={references}
          layout={inspectorLayout}
          sizeResults={inspectorSizeResults}
          ruleNotes={inspectorRuleNotes}
          isReadOnly={!editing}
          report={notify.error}
          onRename={
            selectedLayer?.layout
              ? (name) => {
                  const current = requireCurrentInspector();
                  rename({ id: current.conceptId, name });
                }
              : undefined
          }
          onChange={(changes) => {
            const frame = stage.current;
            const sample = natural.current;
            const current = requireCurrentInspector();
            if (parentVariant?.option && inspectorPath && authoredStructure) {
              const root = requireCurrentStructure();
              editOptionBindings({
                target: {
                  structureId: root.conceptId,
                  path: inspectorPath.slice(1).split("/"),
                },
                valueId: parentVariant.option.id,
                changes,
                layout: inspectorLayout,
              });
              return;
            }
            if (inspectorVariant?.option && !inspectorVariant.isDefault) {
              editOptionBindings({
                target: {
                  structureId: current.conceptId,
                  path: [],
                },
                valueId: inspectorVariant.option.id,
                changes,
                layout: inspectorLayout,
              });
              return;
            }
            if (!frame || !sample)
              throw new Error(
                "The selected structure preview is no longer available.",
              );
            const currentResolved = resolveStructure(
              current,
              store.get(primitiveReferencesAtom),
              inspectorLayout,
              inspectorPreview.indentationLevel,
            );
            const invalidNatural = [
              "gap",
              "paddingTop",
              "paddingRight",
              "paddingBottom",
              "paddingLeft",
            ].some((slot) => slot in currentResolved.issues);
            const rect = sample.getBoundingClientRect();
            assign({
              id: current.conceptId,
              changes,
              layout:
                current.conceptId !== authoredStructure?.conceptId
                  ? inspectorLayout
                  : {
                      availableWidth: frame.clientWidth,
                      availableHeight: frame.clientHeight,
                      naturalWidth: invalidNatural ? null : rect.width,
                      naturalHeight: invalidNatural ? null : rect.height,
                    },
            });
          }}
        />
      ),
    [
      inspectorStructure,
      references,
      inspectorLayout,
      inspectorSizeResults,
      inspectorRuleNotes,
      editing,
      notify.error,
      selectedLayer?.layout,
      requireCurrentInspector,
      rename,
      parentVariant,
      inspectorPath,
      authoredStructure,
      requireCurrentStructure,
      editOptionBindings,
      inspectorVariant,
      store,
      inspectorPreview.indentationLevel,
      assign,
    ],
  );
  const deleteSelected = () => {
    requireCurrentStructure();
    if (!structure || !selectedElement)
      throw new Error("The selected element is no longer available.");
    notify.remove({
      kind: selectedLayer?.layout ? "structure" : "structureElement",
      noun: selectedLayer?.layout ? "Layout" : undefined,
      run: (store) =>
        store.set(removeElementAtom, {
          structureId: selectedLayer?.owner.conceptId ?? structure.conceptId,
          elementId: selectedElement.id,
          selectionId: selectedElementId ?? undefined,
          confirmed: true,
        }),
      undo: (removed) => store.set(restoreElementAtom, removed),
    });
  };
  return (
    <div className="structureDesignCanvas" data-component="StructureDesignView">
      {structure && resolved ? (
        <>
          {authoredStructure && (
            <StructureMetadataPanel
              key={authoredStructure.conceptId}
              structure={authoredStructure}
              catalog={catalog}
              preview={preview}
              isReadOnly={!editing}
            />
          )}
          <div className="structureDesignStageFrame">
            <DerivedContentBoundary
              state={status}
              label="Updating Structure preview"
              error={error}
              onRetry={onRetry}
            >
              <div
                className="structureDesignStage"
                ref={stage}
                aria-label="Structure preview canvas"
                {...canvas.stageProps}
              >
                <div
                  className="structureDesignViewport"
                  ref={canvasContent}
                  style={canvas.viewportStyle}
                >
                  {effective?.issues.length ? (
                    <EditorIssues
                      heading="Resolve variant differences"
                      issues={effective.issues}
                    />
                  ) : generation.status === "error" ||
                    compositionResult?.status === "error" ? (
                    <EditorIssues
                      heading="Generation needs repair"
                      issues={[
                        generation.status === "error"
                          ? generation.error
                          : compositionResult?.status === "error"
                            ? compositionResult.error
                            : "",
                      ]}
                    />
                  ) : (
                    <div className="structureVariantFrames">
                      {canvasGrid.map((column) => (
                        <div
                          key={column.propertyId ?? "default"}
                          className="structureVariantColumn"
                        >
                          {column.label && (
                            <span
                              className={`structureVariantLabel structureVariantColumnLabel ${variantColumnLabelTextStyles}`}
                            >
                              {column.label}
                            </span>
                          )}
                          {column.cells.map((cell) => {
                            const choose = () => {
                              if (!column.propertyId) return;
                              setCanvasCell(cell.key);
                              setPropertyScope("parent");
                              setPreview({
                                activePropertyId: cell.preview.activePropertyId,
                                options: cell.preview.options,
                                booleans: cell.preview.booleans,
                              });
                            };
                            const insertionPreview = (layout?: {
                              structureId: string;
                            }) =>
                              layout
                                ? layoutInsertionPreview(layout.structureId)
                                : cell.preview;
                            const report = (failure: unknown) =>
                              notify.error(
                                failure instanceof Error
                                  ? failure.message
                                  : String(failure),
                              );
                            return (
                              <div
                                key={cell.key}
                                className="structureVariantOption"
                                data-selected={cell.isActive || undefined}
                              >
                                {cell.label && (
                                  <span
                                    className={`structureVariantLabel ${variantLabelTextStyles}`}
                                  >
                                    {cell.label}
                                  </span>
                                )}
                                <StructureOptionSample
                                  structure={previewStructure!}
                                  catalog={previewCatalog}
                                  references={references}
                                  rules={rules}
                                  bundle={
                                    generation.status === "ready"
                                      ? generation.bundle
                                      : undefined
                                  }
                                  mode={Object.fromEntries(
                                    JSON.parse(mode.key) as [string, string][],
                                  )}
                                  preview={cell.preview}
                                  structures={structureCandidates(
                                    catalog,
                                    structure.conceptId,
                                  )}
                                  taxonomy={taxonomy}
                                  selectedElementId={
                                    cell.isActive ? selectedElementId : null
                                  }
                                  onSelectElement={(id) => {
                                    choose();
                                    selectElement(id);
                                  }}
                                  onInsertStructure={
                                    editing
                                      ? (targetId, index, expected, layout) => {
                                          try {
                                            requireCurrentStructure();
                                            const id = insertStructure({
                                              structureId:
                                                layout?.structureId ??
                                                structure.conceptId,
                                              targetId,
                                              index,
                                              expected,
                                              preview: insertionPreview(layout),
                                            });
                                            if (layout)
                                              selectElement(
                                                `${layout.path}/${id}`,
                                              );
                                            choose();
                                          } catch (failure) {
                                            report(failure);
                                          }
                                        }
                                      : undefined
                                  }
                                  onInsert={
                                    editing
                                      ? (kind, index, expected, layout) => {
                                          try {
                                            requireCurrentStructure();
                                            const id = insert({
                                              structureId:
                                                layout?.structureId ??
                                                structure.conceptId,
                                              kind,
                                              index,
                                              expected,
                                              preview: insertionPreview(layout),
                                            });
                                            if (layout)
                                              selectElement(
                                                `${layout.path}/${id}`,
                                              );
                                            choose();
                                          } catch (failure) {
                                            report(failure);
                                          }
                                        }
                                      : undefined
                                  }
                                  onInsertLayout={
                                    editing
                                      ? (index, expected, layout) => {
                                          try {
                                            requireCurrentStructure();
                                            const id = insertLayout({
                                              structureId:
                                                layout?.structureId ??
                                                structure.conceptId,
                                              index,
                                              expected,
                                              preview: insertionPreview(layout),
                                            });
                                            if (layout)
                                              selectElement(
                                                `${layout.path}/${id}`,
                                              );
                                            choose();
                                          } catch (failure) {
                                            report(failure);
                                          }
                                        }
                                      : undefined
                                  }
                                />
                              </div>
                            );
                          })}
                        </div>
                      ))}
                      {editing && (
                        <ActionButton
                          size="XS"
                          aria-label="Add variant option"
                          UNSAFE_className="structureVariantAdd"
                          onPress={() =>
                            setAddOptionRequest((value) => value + 1)
                          }
                        >
                          <Add />
                        </ActionButton>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </DerivedContentBoundary>
            <ZoomBar canvas={canvas} stage={stage} content={canvasContent} />
          </div>
          <StructurePreview
            name={structure.name}
            resolved={resolved}
            elements={elements}
            composition={composition ?? undefined}
            isMeasurement
            measurementRef={natural}
          />
          <EditorIssues
            heading="Structure preview targets"
            issues={composition?.warnings ?? []}
            variant="notice"
          />
          <DesignEditorPanel label={`Structure settings for ${structure.name}`}>
            {authoredStructure && (
              <StructureProperties
                key={`properties:${authoredStructure.conceptId}`}
                editor={structureEditor(authoredStructure)}
                addOptionRequest={addOptionRequest}
                taxonomy={taxonomy}
                preview={preview}
                showIndentationLevel={structureHasIndentation(
                  authoredStructure,
                  catalog,
                )}
                isReadOnly={!editing}
                onPreview={(patch) => {
                  setPropertyScope("parent");
                  setPreview(patch);
                }}
                report={(error) =>
                  notify.error(
                    error instanceof Error ? error.message : String(error),
                  )
                }
                onUndo={(before, after) => {
                  try {
                    restoreEditor({
                      structureId: authoredStructure.conceptId,
                      before,
                      after,
                    });
                  } catch (error) {
                    notify.error(
                      error instanceof Error ? error.message : String(error),
                    );
                  }
                }}
                onChange={(editor, nextTaxonomy) =>
                  updateEditor({
                    structureId: authoredStructure.conceptId,
                    editor,
                    taxonomy: nextTaxonomy,
                  })
                }
                onRemove={(target, editor) =>
                  target.set(updateStructureEditorAtom, {
                    structureId: authoredStructure.conceptId,
                    editor,
                  })
                }
              />
            )}
            {inspectorPath && inspectorSource && (
              <StructureProperties
                key={inspectorPath}
                label={`${inspectorSource.name} properties`}
                editor={structureEditor(inspectorSource)}
                taxonomy={taxonomy}
                preview={inspectorPreview}
                isReadOnly={!editing}
                onPreview={setInspectorPreview}
                report={notify.error}
                onUndo={(before, after) =>
                  restoreEditor({
                    structureId: inspectorSource.conceptId,
                    before,
                    after,
                  })
                }
                onChange={(editor, nextTaxonomy) =>
                  updateEditor({
                    structureId: inspectorSource.conceptId,
                    editor,
                    taxonomy: nextTaxonomy,
                  })
                }
                onRemove={(target, editor) =>
                  target.set(updateStructureEditorAtom, {
                    structureId: inspectorSource.conceptId,
                    editor,
                  })
                }
              />
            )}
            {selectedElement &&
            !isLeaf(selectedElement) &&
            !selectedLayer?.layout ? (
              <div className="structureAppearanceLoose structureEditorFields">
                <Text>
                  {
                    catalog.find(
                      (source) =>
                        source.conceptId === selectedElement.structureId,
                    )?.name
                  }
                </Text>
                <p>
                  Settings, tokens and sizing rules are inherited from the
                  source Structure.
                </p>
                <StructureReferenceSettings
                  reference={selectedElement}
                  properties={(() => {
                    const target = catalog.find(
                      (source) =>
                        source.conceptId === selectedElement.structureId,
                    );
                    return target ? offeredProperties(target, catalog) : [];
                  })()}
                  isReadOnly={!editing}
                  onChange={(propertyId, setting) => {
                    try {
                      setReferenceSetting({
                        structureId:
                          selectedLayer?.owner.conceptId ?? structure.conceptId,
                        referenceId: selectedElement.id,
                        propertyId,
                        setting,
                      });
                    } catch (failure) {
                      notify.error(
                        failure instanceof Error
                          ? failure.message
                          : String(failure),
                      );
                    }
                  }}
                />
                <Button
                  size="S"
                  variant="secondary"
                  onPress={() => {
                    selectElement(null);
                    selectStructure(selectedElement.structureId);
                  }}
                >
                  Open source Structure
                </Button>
                <Button
                  size="S"
                  variant="secondary"
                  onPress={() => selectElement(null)}
                >
                  Back to Structure
                </Button>
                {editing && (
                  <Button
                    size="S"
                    variant="secondary"
                    onPress={() => {
                      try {
                        deleteSelected();
                      } catch (failure) {
                        notify.error(
                          failure instanceof Error
                            ? failure.message
                            : String(failure),
                        );
                      }
                    }}
                  >
                    Remove instance
                  </Button>
                )}
              </div>
            ) : selectedElement && isLeaf(selectedElement) ? (
              <StructureElementEditorPanel
                embedded
                key={selectedElement.id}
                element={selectedElement}
                references={references}
                styles={textStyles.document}
                taxonomy={taxonomy}
                isReadOnly={!editing}
                report={notify.error}
                onChange={(changes) => {
                  requireCurrentStructure();
                  updateElement({
                    structureId:
                      selectedLayer?.owner.conceptId ?? structure.conceptId,
                    elementId: selectedElement.id,
                    optionId: parentVariant?.option
                      ? parentVariant.option.id
                      : inspectorVariant?.option && !inspectorVariant.isDefault
                        ? inspectorVariant.option.id
                        : undefined,
                    ...(parentVariant &&
                      inspectorPath &&
                      authoredStructure && {
                        configuration: {
                          rootId: authoredStructure.conceptId,
                          path: inspectorPath,
                        },
                      }),
                    ...changes,
                  });
                }}
              />
            ) : (
              inspectorSettings
            )}
          </DesignEditorPanel>
        </>
      ) : (
        <EditorEmptyState
          heading={
            catalog.length
              ? "Select a structure to edit"
              : "Add a structure to begin"
          }
        />
      )}
    </div>
  );
}
