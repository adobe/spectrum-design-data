// Copyright 2026 Adobe. All rights reserved.
import {
  Accordion,
  AccordionItem,
  AccordionItemPanel,
  AccordionItemTitle,
  ActionButton,
  Button,
  Checkbox,
  CheckboxGroup,
  PickerItem,
  TextField,
} from "@react-spectrum/s2";
import Delete from "@react-spectrum/s2/icons/Delete";
import { memo, useCallback, useMemo, useRef } from "react";
import { useAtom, useAtomValue, useStore } from "jotai";
import { DesignMetadataPanel } from "../../panels/design/DesignMetadataPanel";
import {
  DesignEditorPanel,
  DesignValueDisplay,
} from "../../panels/design/DesignEditorPanel";
import { DesignProperties } from "../../panels/design/DesignProperties";
import { EditorEmptyState } from "../../panels/design/EditorEmptyState";
import { EditorIssues } from "../../panels/design/EditorIssues";
import { Picker } from "../../components/fields/Picker";
import { IconSamplePicker } from "../../components/fields/IconSamplePicker";
import { SideLabelRow } from "../../components/fields/SideLabelRow";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { StyleSample } from "../../components/styles/StyleSample";
import { StyleAppearanceFields } from "../../panels/styles/StyleAppearanceFields";
import { StyleColorExceptions } from "../../panels/styles/StyleColorExceptions";
import { useNotify } from "../../components/notifications/notificationContext";
import {
  stylesDocumentAtom,
  selectedStyleIdAtom,
  stylePreviewAtom,
  styleSampleTextAtom,
  styleSampleIconsAtom,
  renameStyleAtom,
  setStyleDescriptionAtom,
  editStylePropertiesAtom,
  editStyleAppearanceAtom,
  resetStyleOptionAppearanceAtom,
  addStyleApplicationAtom,
  setStyleApplicationOutputsAtom,
  setStyleApplicationFamiliesAtom,
  removeStyleApplicationAtom,
  restoreStyleApplicationAtom,
} from "../../features/styles/state";
import {
  styleColorSources,
  styleName,
  styleVariants,
  type StyleRow,
} from "../../features/styles/generation";
import type { StyleAppearance, StyleRecipe } from "../../features/styles/model";
import { styleNameParts } from "../../features/styles/nameParts";
import {
  styleVariantLabel,
  stylePreviewFamily,
  stylePreviewColors,
} from "../../features/styles/preview";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { authoringSourceSnapshotAtom } from "../../features/edit-session/state";
import { browserModeContextAtom } from "../../features/tokens/browserState";
import { tokenModePairs } from "../../features/tokens/browserModel";
import { elementsSurfaceStyleAtom } from "../../state/view/elementsSurface";
import { editModeAtom } from "../../state/view/editMode";
import type { VariantProperty } from "../../features/option-groups/model";
import {
  styleIconChoices,
  styleSampleIcon,
} from "../../features/styles/iconPreview";
import { ruleAppliesTo } from "../../features/logic/applicability";
import type { ConditionalRule } from "../../features/logic/model";
import { previewStyleApplication } from "../../features/styles/artifacts";
import {
  StyleRuleDialog,
  type StyleRuleDraft,
} from "../../panels/styles/StyleRuleDialog";
import { termLabel } from "../../features/taxonomy/termPresentation";
import {
  stylePropertiesEditor,
  stylePropertyOperations,
  stylePreviewOptions,
  styleEditTarget,
  stylePreviewForSample,
} from "../../features/styles/variants";
import { useCanvasPanZoom } from "../../panels/design/useCanvasPanZoom";
import "./Styles.css";
import { useEditorPreview } from "../../features/edit-session/useEditorPreview";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { ZoomBar } from "../../components/ZoomBar";
import type { EditorPreviewOutput } from "../../features/edit-session/editorPreviewWork";

export function StyleDesignView({
  permutations = false,
}: {
  permutations?: boolean;
}) {
  const selected = useAtomValue(selectedStyleIdAtom),
    document = useAtomValue(stylesDocumentAtom);
  const recipe = document.recipes.find((recipe) => recipe.id === selected);
  const result = useEditorPreview("styles", selected);
  const ready =
    result.ready?.value.kind === "styles" &&
    result.ready.input.selectedId === selected
      ? result.ready
      : undefined;
  if (!recipe)
    return (
      <EditorEmptyState
        heading={
          document.recipes.length
            ? "Select a style to edit"
            : "Add a style to begin"
        }
      />
    );
  // Only the preview waits for derived work; editing panels stay usable.
  return ready && ready.value.kind === "styles" ? (
    <StyleDesignContent
      key={recipe.id}
      recipe={recipe}
      permutations={permutations}
      computed={ready.value}
      status={result.status}
      error={result.error}
      onRetry={result.retry}
      sampleRecipe={
        ready.input.source.styles?.recipes.find(
          (item) => item.id === recipe.id,
        ) ?? recipe
      }
    />
  ) : (
    <DerivedContentBoundary
      state={result.status}
      label="Updating Style preview"
      error={result.error}
      onRetry={result.retry}
    >
      <div className="stylesWork" />
    </DerivedContentBoundary>
  );
}
const StyleDesignContent = memo(function StyleDesignContent({
  recipe,
  permutations,
  computed,
  status,
  error,
  onRetry,
  sampleRecipe,
}: {
  recipe: StyleRecipe;
  permutations: boolean;
  computed: Extract<EditorPreviewOutput, { kind: "styles" }>;
  status: "pending" | "ready" | "unavailable";
  error?: string;
  onRetry?: () => void;
  sampleRecipe: StyleRecipe;
}) {
  const taxonomy = useAtomValue(taxonomyDocumentAtom),
    source = useAtomValue(authoringSourceSnapshotAtom);
  const { artifacts, contexts } = computed;
  const mode = useAtomValue(browserModeContextAtom),
    selection = Object.fromEntries(tokenModePairs(mode.key));
  const [preview, setPreview] = useAtom(stylePreviewAtom);
  const [sampleText, setSampleText] = useAtom(styleSampleTextAtom);
  const [sampleIcons, setSampleIcons] = useAtom(styleSampleIconsAtom);
  const surface = useAtomValue(elementsSurfaceStyleAtom),
    editing = useAtomValue(editModeAtom);
  const store = useStore(),
    notify = useNotify();
  const activePropertyId = preview.activePropertyId ?? null;
  const name = styleName(recipe, taxonomy);
  const report = (operation: () => void) => {
    try {
      operation();
    } catch (failure) {
      notify.error(failure);
    }
  };
  const variants = recipe.options.filter(
    (option): option is VariantProperty => option.kind === "variant",
  );
  const previewOptions = stylePreviewOptions(recipe, preview.options);
  const differenceId = styleEditTarget(recipe, preview);
  const selectedOptions = variants.map(
    (property) => previewOptions[property.id],
  );
  const previewOutputId = recipe.applications.some((application) =>
    application.outputIds.includes(preview.outputId ?? ""),
  )
    ? preview.outputId
    : undefined;
  const variant = styleVariants(recipe).find(
    (variant) =>
      JSON.stringify(variant.optionIds) === JSON.stringify(selectedOptions),
  );
  const appearance = variant?.appearance ?? recipe.appearance;
  const previewFamilyId = stylePreviewFamily(
    appearance.color,
    preview.familyId,
  );
  const changeAppearance = (difference: Partial<StyleAppearance>) =>
    report(() =>
      store.set(editStyleAppearanceAtom, {
        recipeId: recipe.id,
        preview,
        difference,
      }),
    );
  const context = contexts.contexts.find((context) =>
    Object.entries(context.selection).every(
      ([axis, id]) => selection[axis] === id,
    ),
  );
  const references = context?.references ?? [];
  const colorSources = styleColorSources(
    source.colorSystem.scales,
    { colorRoles: source.styles?.colorRoles ?? [] },
    taxonomy,
    source.opacity?.transparentScales,
  );
  const chosenColors =
    recipe.appearance.color?.kind === "families"
      ? recipe.appearance.color.familyIds
      : [];
  const rows = artifacts.rows.filter(
    (row) => row.recipeId === recipe.id && row.modeKey === mode.key,
  );
  const colors = stylePreviewColors(
    rows,
    appearance.color,
    {
      optionIds: selectedOptions,
      outputId: previewOutputId,
      familyId: previewFamilyId,
      permutations,
    },
    recipe.kind === "shadow" ? "shadow" : "color",
  );
  const sampleRows = (color: StyleRow) => {
    const applicable = rows.filter(
      (row) =>
        JSON.stringify(row.optionIds) === JSON.stringify(color.optionIds) &&
        (!row.familyId || row.familyId === color.familyId) &&
        (row.property !== color.property || row.outputId === color.outputId),
    );
    const indices = applicable.filter((row) => row.property === "lineHeight");
    const index = indices.some((row) => row.scaleIndex === preview.scaleIndex)
      ? preview.scaleIndex
      : indices[0]?.scaleIndex;
    return applicable.filter(
      (row) => row.property !== "lineHeight" || row.scaleIndex === index,
    );
  };
  const usedIn = useMemo(() => {
    const publications = new Set(
      (source.styles?.publications ?? [])
        .filter((row) => row.recipeId === recipe.id)
        .flatMap((row) => Object.values(row.rows)),
    );
    return (
      source.components?.components
        .filter((component) =>
          component.assignments.some(
            (assignment) =>
              assignment.$ref && publications.has(assignment.$ref),
          ),
        )
        .map((component) => component.declaration.displayName) ?? []
    );
  }, [source.styles?.publications, source.components, recipe.id]);
  const rules = useMemo(
    () =>
      source.rules?.filter(
        (rule): rule is ConditionalRule => rule.type === "conditional",
      ) ?? [],
    [source.rules],
  );
  const availableRules = rules.filter(
    (rule) =>
      ruleAppliesTo(rule, recipe.kind === "shadow" ? "elevation" : "color") &&
      !recipe.applications.some(
        (application) => application.ruleId === rule.id,
      ),
  );
  const previewRule = useCallback(
    (draft: StyleRuleDraft) =>
      previewStyleApplication(source, recipe.id, draft),
    [source, recipe.id],
  );
  const sampleIcon = styleSampleIcon(
    recipe,
    sampleIcons[recipe.id] ?? source.styles?.examples[recipe.id]?.icon,
  );
  const outputLabel = (classification: StyleRow["classification"]) =>
    Object.values(classification)
      .flatMap((value) => (Array.isArray(value) ? value : [value]))
      .map((id) =>
        termLabel(taxonomy.terms.find((term) => term.id === id)?.value ?? id),
      )
      .join(" + ");
  const canvas = useCanvasPanZoom(".stylesSampleButton");
  const canvasStage = useRef<HTMLDivElement>(null);
  const canvasContent = useRef<HTMLDivElement>(null);
  const shownOptions = JSON.stringify(selectedOptions);
  const issues = (
    <EditorIssues
      heading="Style preview needs repair"
      issues={[
        contexts.error ?? "",
        ...artifacts.issues
          .filter((issue) => !issue.recipeId || issue.recipeId === recipe.id)
          .map((issue) => issue.message),
      ]}
    />
  );
  const figure = (color: StyleRow, details: boolean) => {
    const label = [
      styleVariantLabel(recipe, color.optionIds),
      color.outputId && outputLabel(color.classification),
    ]
      .filter(Boolean)
      .join(" · ");
    const sample = (
      <StyleSample
        recipe={sampleRecipe}
        rows={sampleRows(color)}
        surface={String(surface.backgroundColor)}
        gamut={source.colorSystem.settings.colorOutput.authoringGamut}
        icon={sampleIcon}
        label={color.name}
        sampleText={sampleText}
        large
      />
    );
    return (
      <figure key={color.token.uuid}>
        {label && <figcaption>{label}</figcaption>}
        {details ? (
          <>
            {sample}
            <ul className="stylesPermutationTokens">
              {sampleRows(color).map((row) => (
                <li key={row.conceptId}>{row.name}</li>
              ))}
            </ul>
          </>
        ) : (
          <button
            type="button"
            className="stylesSampleButton"
            aria-pressed={JSON.stringify(color.optionIds) === shownOptions}
            aria-label={`Select ${label || name}`}
            onClick={() =>
              setPreview(stylePreviewForSample(recipe, preview, color))
            }
          >
            {sample}
          </button>
        )}
      </figure>
    );
  };
  if (permutations)
    return (
      <div
        className="stylePermutations"
        data-component="StylePermutationsView"
        style={surface}
      >
        <h1>{name} permutations</h1>
        {!recipe.applications.length && (
          <p>
            Add an interaction rule to derive state-specific tokens. Untargeted
            properties keep their default values.
          </p>
        )}
        <DerivedContentBoundary
          state={status}
          label="Updating Style permutations"
          error={error}
          onRetry={onRetry}
        >
          {issues}
          <div className="stylePermutationsGrid">
            {colors.map((color) => figure(color, true))}
          </div>
        </DerivedContentBoundary>
      </div>
    );
  return (
    <div className="stylesWork" data-component="StyleDesignView">
      <DesignMetadataPanel
        label="Style metadata"
        name={name}
        onRename={(name) => store.set(renameStyleAtom, { id: recipe.id, name })}
        description={{
          value: recipe.description ?? "",
          onChange: (description) =>
            store.set(setStyleDescriptionAtom, {
              recipeId: recipe.id,
              description,
            }),
        }}
        usedIn={usedIn.join(", ") || "Not used in Components"}
        isReadOnly={!editing}
        report={notify.error}
        generation={
          <div className="structureEditorFields">
            {editing && (
              <StyleRuleDialog
                rules={availableRules}
                outputLabel={(output) => outputLabel(output.classification)}
                preview={previewRule}
                onApply={(draft) =>
                  store.set(addStyleApplicationAtom, {
                    recipeId: recipe.id,
                    ruleId: draft.ruleId,
                    outputIds: draft.outputIds,
                  })
                }
                trigger={
                  <Button variant="secondary" size="S">
                    Add interaction rule
                  </Button>
                }
              />
            )}
            {recipe.applications.map((application) => {
              const rule = rules.find((rule) => rule.id === application.ruleId);
              return (
                <div key={application.id} className="structureEditorFields">
                  <CheckboxGroup
                    label={rule?.name ?? "Unavailable rule"}
                    value={application.outputIds}
                    isReadOnly={!editing}
                    onChange={(outputIds) =>
                      report(() =>
                        store.set(setStyleApplicationOutputsAtom, {
                          recipeId: recipe.id,
                          applicationId: application.id,
                          outputIds,
                        }),
                      )
                    }
                  >
                    {(rule?.outputs ?? []).map((output) => (
                      <Checkbox key={output.id} value={output.id}>
                        {outputLabel(output.classification)}
                      </Checkbox>
                    ))}
                  </CheckboxGroup>
                  {chosenColors.length > 1 && (
                    <>
                      <Checkbox
                        isSelected={!!application.familyIds}
                        isReadOnly={!editing}
                        onChange={(limited) =>
                          report(() =>
                            store.set(setStyleApplicationFamiliesAtom, {
                              recipeId: recipe.id,
                              applicationId: application.id,
                              familyIds: limited
                                ? [...chosenColors]
                                : undefined,
                            }),
                          )
                        }
                      >
                        Apply to some colors only
                      </Checkbox>
                      {application.familyIds && (
                        <CheckboxGroup
                          label="Colors"
                          value={application.familyIds}
                          isReadOnly={!editing}
                          onChange={(familyIds) =>
                            report(() =>
                              store.set(setStyleApplicationFamiliesAtom, {
                                recipeId: recipe.id,
                                applicationId: application.id,
                                familyIds,
                              }),
                            )
                          }
                        >
                          {chosenColors.map((id) => (
                            <Checkbox key={id} value={id}>
                              {colorSources.find((entry) => entry.id === id)
                                ?.name ?? "Unavailable color"}
                            </Checkbox>
                          ))}
                        </CheckboxGroup>
                      )}
                    </>
                  )}
                  {editing && (
                    <ActionButton
                      size="S"
                      aria-label={`Remove ${rule?.name ?? "rule"}`}
                      onPress={() =>
                        notify.remove({
                          kind: "rule",
                          noun: rule?.name ?? "Rule",
                          run: (target) =>
                            target.set(removeStyleApplicationAtom, {
                              recipeId: recipe.id,
                              applicationId: application.id,
                            }),
                          undo: (removed) =>
                            store.set(restoreStyleApplicationAtom, removed),
                        })
                      }
                    >
                      <Delete />
                    </ActionButton>
                  )}
                </div>
              );
            })}
          </div>
        }
        rules={
          <StyleColorExceptions
            key={differenceId ?? "base"}
            color={appearance.color}
            optionLabel={
              variants
                .map(
                  (property, index) =>
                    property.options.find(
                      (option) => option.id === selectedOptions[index],
                    )?.name,
                )
                .filter(Boolean)
                .join(", ") || "the base Style"
            }
            families={colorSources}
            modeSets={source.modeSets}
            taxonomy={taxonomy}
            isReadOnly={!editing}
            onChange={(color) => changeAppearance({ color })}
          />
        }
      />
      <div className="stylesCanvasFrame">
        <DerivedContentBoundary
          state={status}
          label="Updating Style preview"
          error={error}
          onRetry={onRetry}
        >
          <div
            className="stylesCanvas"
            ref={canvasStage}
            data-style-kind={recipe.kind}
            style={surface}
            aria-label={`${name} preview canvas`}
            {...canvas.stageProps}
          >
            <div
              className="stylesCanvasViewport"
              ref={canvasContent}
              style={canvas.viewportStyle}
            >
              {issues}
              {colors.map((color) => figure(color, false))}
            </div>
          </div>
        </DerivedContentBoundary>
        <ZoomBar canvas={canvas} stage={canvasStage} content={canvasContent} />
      </div>
      <DesignEditorPanel label="Style properties and appearance">
        <DesignProperties
          namingScope="styles"
          previewControls={
            appearance.color?.kind === "families" && (
              <Picker
                size="S"
                label="Color"
                selectedKey={previewFamilyId ?? null}
                onSelectionChange={(id) => {
                  if (typeof id === "string")
                    setPreview({ ...preview, familyId: id });
                }}
              >
                {appearance.color.familyIds.map((id) => (
                  <PickerItem key={id} id={id}>
                    {colorSources.find((family) => family.id === id)?.name ??
                      "Unavailable family"}
                  </PickerItem>
                ))}
              </Picker>
            )
          }
          editor={stylePropertiesEditor(recipe)}
          operations={stylePropertyOperations}
          supportedKinds={["variant"]}
          taxonomy={taxonomy}
          preview={{
            activePropertyId,
            options: previewOptions,
            booleans: {},
            indentationLevel: 0,
          }}
          isReadOnly={!editing}
          report={notify.error}
          onPreview={(patch) => {
            if (patch.activePropertyId !== undefined || patch.options)
              setPreview({
                ...preview,
                ...(patch.activePropertyId !== undefined && {
                  activePropertyId: patch.activePropertyId,
                }),
                ...(patch.options && { options: patch.options }),
              });
          }}
          onChange={(editor, nextTaxonomy) => {
            const before = stylePropertiesEditor(recipe);
            const removedProperty = before.properties.find(
              (property) =>
                !editor.properties.some((entry) => entry.id === property.id),
            );
            const removedOption = before.properties
              .flatMap((property) =>
                property.kind === "variant" ? property.options : [],
              )
              .find(
                (option) =>
                  !editor.properties.some(
                    (property) =>
                      property.kind === "variant" &&
                      property.options.some((entry) => entry.id === option.id),
                  ),
              );
            const input = {
              recipeId: recipe.id,
              editor,
              taxonomy: nextTaxonomy,
            };
            if (removedProperty || removedOption) {
              notify.remove({
                kind: removedProperty ? "styleProperty" : "styleOption",
                noun: (removedProperty ?? removedOption)!.name,
                run: (store) => {
                  store.set(editStylePropertiesAtom, input);
                  return before;
                },
                undo: (editor) =>
                  store.set(editStylePropertiesAtom, {
                    recipeId: recipe.id,
                    editor,
                  }),
              });
            } else store.set(editStylePropertiesAtom, input);
          }}
        />
        <div className="structureAppearanceLoose">
          {recipe.kind === "icon" && (
            <IconSamplePicker
              selectedIcon={sampleIcon}
              allowedIcons={styleIconChoices(recipe)}
              size="S"
              onChange={(icon) =>
                setSampleIcons({ ...sampleIcons, [recipe.id]: icon })
              }
            />
          )}
          {recipe.kind === "text" && (
            <SideLabelRow label="Sample text" size="S" labelWidth="auto">
              {(labelId) => (
                <TextField
                  aria-labelledby={labelId}
                  size="S"
                  value={sampleText}
                  onChange={setSampleText}
                  styles={style({ width: "full", minWidth: 0 })}
                />
              )}
            </SideLabelRow>
          )}
          <DesignValueDisplay
            value={preview.display}
            onChange={(display) => setPreview({ ...preview, display })}
          />
        </div>
        <Accordion
          size="S"
          density="spacious"
          defaultExpandedKeys={["appearance"]}
        >
          <AccordionItem id="appearance">
            <AccordionItemTitle>Appearance</AccordionItemTitle>
            <AccordionItemPanel>
              <div className="structureEditorFields">
                <Picker
                  size="S"
                  label="Preview state"
                  selectedKey={previewOutputId ?? "base"}
                  onSelectionChange={(id) => {
                    if (typeof id === "string")
                      setPreview({
                        ...preview,
                        outputId: id === "base" ? undefined : id,
                      });
                  }}
                >
                  <PickerItem id="base">Default</PickerItem>
                  {recipe.applications
                    .flatMap((application) =>
                      rules
                        .filter((rule) => rule.id === application.ruleId)
                        .flatMap((rule) =>
                          (rule.outputs ?? []).filter((output) =>
                            application.outputIds.includes(output.id),
                          ),
                        ),
                    )
                    .map((output) => (
                      <PickerItem key={output.id} id={output.id}>
                        {outputLabel(output.classification)}
                      </PickerItem>
                    ))}
                </Picker>
                {recipe.kind === "text" && appearance.lineHeight && (
                  <Picker
                    label="Text size index"
                    selectedKey={String(
                      preview.scaleIndex ??
                        references.find(
                          (reference) =>
                            reference.metricId ===
                            appearance.lineHeight?.metricId,
                        )?.index ??
                        "",
                    )}
                    onSelectionChange={(id) => {
                      if (typeof id === "string")
                        setPreview({ ...preview, scaleIndex: Number(id) });
                    }}
                  >
                    {references
                      .filter(
                        (reference) =>
                          reference.metricId ===
                            appearance.lineHeight?.metricId &&
                          reference.index !== undefined,
                      )
                      .map((reference) => (
                        <PickerItem
                          key={reference.id}
                          id={String(reference.index)}
                        >
                          {String(reference.index)}
                        </PickerItem>
                      ))}
                  </Picker>
                )}
                {editing &&
                  differenceId &&
                  recipe.differences[differenceId] && (
                    <ActionButton
                      onPress={() =>
                        report(() =>
                          store.set(resetStyleOptionAppearanceAtom, {
                            recipeId: recipe.id,
                            optionId: differenceId,
                          }),
                        )
                      }
                    >
                      Use base appearance
                    </ActionButton>
                  )}
                <StyleAppearanceFields
                  key={differenceId ?? "base"}
                  taxonomy={taxonomy}
                  kind={recipe.kind}
                  value={appearance}
                  references={references}
                  families={colorSources}
                  display={preview.display}
                  isReadOnly={!editing}
                  modeSets={source.modeSets}
                  modeSelection={selection}
                  onChange={changeAppearance}
                />
              </div>
            </AccordionItemPanel>
          </AccordionItem>
          {colors[0] && (
            <AccordionItem id="naming">
              <AccordionItemTitle>How this name is built</AccordionItemTitle>
              <AccordionItemPanel>
                <div className="stylesNameParts">
                  {sampleRows(colors[0]).map((row) => (
                    <section key={row.conceptId}>
                      <h3>{row.name}</h3>
                      <ol>
                        {styleNameParts(recipe, row, taxonomy, rules).map(
                          (part) => (
                            <li key={part.categoryId}>
                              <strong>{part.value}</strong>
                              <span>
                                {part.category} · from {part.source}
                              </span>
                            </li>
                          ),
                        )}
                      </ol>
                    </section>
                  ))}
                </div>
              </AccordionItemPanel>
            </AccordionItem>
          )}
        </Accordion>
      </DesignEditorPanel>
    </div>
  );
});
