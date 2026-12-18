// Copyright 2026 Adobe. All rights reserved.
// The component editor. Left = what the component is made of, center = the
// drawn component (Design) or every combination (Grid), right = settings for
// the chosen layer and target. Drawings come from the shared preview worker
// (SVG); every edit is a model function saved through setComponentEditorAtom.
import {
  Accordion,
  AccordionItem,
  AccordionItemHeader,
  AccordionItemPanel,
  AccordionItemTitle,
  ActionButton,
  ActionMenu,
  Badge,
  Button,
  Checkbox,
  CheckboxGroup,
  DialogTrigger,
  IconContext,
  type IconContextValue,
  MenuItem,
  PickerItem,
  Popover,
  SegmentedControl,
  SegmentedControlItem,
  Switch,
  Text,
  TextArea,
  TextField,
  TreeView,
  TreeViewItem,
  TreeViewItemContent,
} from "@react-spectrum/s2";
import Checkmark from "@react-spectrum/s2/icons/Checkmark";
import Close from "@react-spectrum/s2/icons/Close";
import Visibility from "@react-spectrum/s2/icons/Visibility";
import VisibilityOff from "@react-spectrum/s2/icons/VisibilityOff";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog, useContextProps } from "react-aria-components";
import { CategoryIcon } from "../../components/CategoryIcon";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { Panel } from "../../components/Panel";
import { ZoomBar } from "../../components/ZoomBar";
import { useIsReadOnly } from "../../components/editable/useIsReadOnly";
import { Picker } from "../../components/fields/Picker";
import { useNotify } from "../../components/notifications/notificationContext";
import { popoverDialogStyles } from "../../components/popoverLayout";
import {
  findLayer,
  insertLayer,
  layerEntries,
  removeLayer,
  renameLayer,
} from "../../features/components/composition";
import { defaultSelection } from "../../features/components/constraints";
import { loadComponentRecipe } from "../../features/components/designDataRecipes";
import {
  editorTargets,
  fieldValues,
  layerFieldRows,
  layerVisibility,
  plainValue,
  resetField,
  setFieldValue,
  setLayerVisible,
  targetLabel,
  valueText,
  withStoredIds,
  type FieldRow,
} from "../../features/components/editorFields";
import type {
  ComponentEditorData,
  ComponentLayer,
  DifferenceTarget,
  OptionValue,
  Selection,
  StructureLayer,
  StructureSetting,
  StyleSetting,
} from "../../features/components/editorModel";
import {
  componentEditorData,
  selectionLabel,
  valueLabel,
  type ComponentEditorView,
  type EditorSample,
} from "../../features/components/editorSamples";
import {
  allProperties,
  followSetting,
  setStructurePart,
  setStructureSetting,
  settingValues,
  structureCatalog,
  structureOptions,
} from "../../features/components/settings";
import {
  addStyleLink,
  removeStyleLink,
  setStyleLinkSetting,
  styleBase,
  styleLinkContext,
} from "../../features/components/styleLinks";
import { componentTokensAtom } from "../../features/components/state";
import type { ComposedStyle } from "../../features/styles/model";
import { stylesDocumentAtom } from "../../features/styles/state";
import { browserModeContextAtom } from "../../features/tokens/browserState";
import { TokenComboBox } from "../../components/fields/TokenComboBox";
import { AppearanceControls } from "../../panels/design/AppearanceControls";
import {
  applyLayerControlChanges,
  CONTROLLED_FIELDS,
  layerControlFields,
  layerSlots,
  ownControlledFields,
} from "./layerControls";
import {
  setComponentEditorAtom,
  setComponentMetadataAtom,
} from "../../features/components/editorState";
import { componentPropertyOperations } from "../../features/components/propertyOperations";
import type { TaxonomyDocument } from "../../features/taxonomy/model";
import type { OptionProperty } from "../../features/option-groups/model";
import { EditableTextField } from "../../components/editable";
import { DesignProperties } from "../../panels/design/DesignProperties";
import { ComponentRules } from "./ComponentRules";
import { ComponentStructureLoader } from "./StructureLoader";
import {
  INTERACTION_PROPERTY_ID,
  INTERACTIVE_CONTEXT_PROPERTY_ID,
  isStateAxisProperty,
} from "../../features/components/interactionAxes";
import type {
  ComponentRecord,
  JsonObject,
  JsonValue,
} from "../../features/components/model";
import { svgSize, zoomBox } from "../../features/components/canvasGeometry";
import { partNames } from "../../features/components/recipeProjection";
import type { ComponentVisualRender } from "../../features/components/visualRuntime";
import { componentPreviewContentAtom } from "../../features/components/visualState";
import { useEditorPreview } from "../../features/edit-session/useEditorPreview";
import { appColorSchemeAtom } from "../../features/modes/capabilities";
import {
  createElement,
  elementLabel,
} from "../../features/structures/elements";
import { structuresDocumentAtom } from "../../features/structures/documentState";
import type { Structure } from "../../features/structures/model";
import { structureElementEntries } from "../../features/components/structureParts";
import { topLevelStructures } from "../../features/structures/children";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { EditorIssues } from "../../panels/design/EditorIssues";
import { EditorEmptyState } from "../../panels/design/EditorEmptyState";
import { useCanvasPanZoom } from "../../panels/design/useCanvasPanZoom";
import { elementsSurfaceStyleAtom } from "../../state/view/elementsSurface";
import { spectrumChromeClassName } from "../../utils/spectrumChrome";
import { AddStructureElement } from "../structures/AddStructureElement";
import "./ComponentEditor.css";

type Render = ComponentVisualRender & Partial<EditorSample>;
const ALL: DifferenceTarget = { kind: "all" };
const targetKey = (target: DifferenceTarget) => JSON.stringify(target);
const svgSource = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const sameSelection = (left: Selection, right: Selection) =>
  Object.keys(left).length === Object.keys(right).length &&
  Object.entries(left).every(([id, value]) => right[id] === value);

function useComponentRecipe(name: string) {
  const [loaded, setLoaded] = useState<{ name: string; recipe?: JsonObject }>();
  useEffect(() => {
    let live = true;
    void loadComponentRecipe(name).then(
      (recipe) => live && setLoaded({ name, recipe }),
      () => live && setLoaded({ name }),
    );
    return () => {
      live = false;
    };
  }, [name]);
  return loaded?.name === name
    ? { ready: true, recipe: loaded.recipe }
    : { ready: false, recipe: undefined };
}

export function ComponentEditor({
  component,
  header,
}: {
  component: ComponentRecord;
  header: ReactNode;
}) {
  const readOnly = useIsReadOnly();
  const notify = useNotify();
  const setEditor = useSetAtom(setComponentEditorAtom);
  const recipe = useComponentRecipe(component.declaration.name);
  const data = useMemo(
    () => componentEditorData(component, recipe.recipe),
    [component, recipe.recipe],
  );
  const editor = data.editor;
  const names = useMemo(() => partNames(component), [component]);
  const [view, setView] = useState<ComponentEditorView>("design");
  const [picked, setPicked] = useState<Selection>({});
  const [layer, setLayer] = useState<string | null>(null);
  const [target, setTarget] = useState<DifferenceTarget>(ALL);
  const structures = useAtomValue(structuresDocumentAtom).structures;
  const catalog = useMemo(() => structureCatalog(structures), [structures]);
  const properties = useMemo(
    () => allProperties(editor, catalog),
    [editor, catalog],
  );
  const selection = { ...defaultSelection(properties), ...picked };
  const work = useEditorPreview("components", component.id, {
    view,
    selection,
  });
  const output =
    work.ready?.value.kind === "components" ? work.ready.value : undefined;
  const renders = (output?.renders ?? []) as Render[];
  const entries = layerEntries(editor.layers);
  const layerPath =
    layer && findLayer(editor.layers, layer)
      ? layer
      : (entries[0]?.path ?? null);

  const save = (
    change: (current: ComponentEditorData) => ComponentEditorData,
    taxonomy?: TaxonomyDocument,
  ) => {
    try {
      const next = change(editor);
      const stored = data.imported
        ? withStoredIds(next, () => crypto.randomUUID())
        : { editor: next, ids: new Map<string, string>() };
      setEditor({ id: component.id, editor: stored.editor, taxonomy });
      if (target.kind === "exception" && stored.ids.has(target.exceptionId))
        setTarget({
          kind: "exception",
          exceptionId: stored.ids.get(target.exceptionId)!,
        });
    } catch (error) {
      notify.error(error instanceof Error ? error : new Error(String(error)));
    }
  };
  const chooseTarget = (next: DifferenceTarget) => {
    setTarget(next);
    if (next.kind === "option")
      setPicked((current) => ({ ...current, [next.propertyId]: next.value }));
    if (next.kind === "exception") {
      const exception = editor.exceptions.find(
        (item) => item.id === next.exceptionId,
      );
      if (exception)
        setPicked((current) => ({ ...current, ...exception.when }));
    }
  };
  const selectPart = (part: unknown) => {
    const id =
      typeof part === "string" ? component.identities.parts[part] : undefined;
    const entry = entries.find((item) => item.layer.id === id);
    if (entry) setLayer(entry.path);
  };
  const layerName = (item: ComponentLayer) =>
    item.kind === "layout"
      ? item.name
      : (item.name ??
        names.get(item.id) ??
        (item.kind === "structureReference"
          ? "Structure"
          : elementLabel(item)));
  const insert = (
    parent: string | null,
    index: number,
    item: ComponentLayer,
  ) => {
    save((current) => insertLayer(current, parent, index, item));
    setLayer(`${parent && parent !== "/" ? parent : ""}/${item.id}`);
  };

  const context = {
    component,
    editor,
    included: properties.slice(editor.properties.length),
    readOnly,
    layerPath,
    onLayer: setLayer,
    target,
    onTarget: chooseTarget,
    selection,
    onPick: (choice: Selection) =>
      setPicked((current) => ({ ...current, ...choice })),
    save,
    layerName,
    insert,
  };

  return (
    <div className="componentEditor" data-component="ComponentEditor">
      <header className="componentEditorHeader">{header}</header>
      <div className="ced">
        <Panel label="Component" className="cedSide">
          <ComponentPanel {...context} />
        </Panel>
        <section className="cedCenter" aria-label="Preview">
          <div className="cedBar">
            <div className="cedRow">
              <SegmentedControl
                aria-label="View"
                selectedKey={view}
                onSelectionChange={(key) => setView(key as ComponentEditorView)}
              >
                <SegmentedControlItem id="design">
                  <CategoryIcon category="view.design" />
                  <Text>Design</Text>
                </SegmentedControlItem>
                <SegmentedControlItem id="grid">
                  <CategoryIcon category="view.permutations" />
                  <Text>Grid</Text>
                </SegmentedControlItem>
              </SegmentedControl>
              <PreviewChoices
                editor={{ ...editor, properties }}
                selection={selection}
                onSelection={setPicked}
              />
            </div>
          </div>
          <EditorIssues
            heading="Component preview"
            issues={[
              ...new Set([
                ...(output?.issues ?? []),
                ...renders.flatMap((item) => item.diagnostics),
              ]),
            ]}
          />
          <Stage
            {...context}
            ready={recipe.ready}
            work={work}
            renders={renders}
            view={view}
            onPart={selectPart}
          />
        </section>
        <Panel label="Settings" className="cedSide">
          <Settings {...context} />
        </Panel>
      </div>
    </div>
  );
}

interface EditorContext {
  component: ComponentRecord;
  editor: ComponentEditorData;
  /** Properties that structure layers include; owned by those structures. */
  included: readonly OptionProperty[];
  readOnly: boolean;
  layerPath: string | null;
  onLayer: (path: string | null) => void;
  target: DifferenceTarget;
  onTarget: (target: DifferenceTarget) => void;
  selection: Selection;
  onPick: (choice: Selection) => void;
  save: (
    change: (current: ComponentEditorData) => ComponentEditorData,
    taxonomy?: TaxonomyDocument,
  ) => void;
  layerName: (layer: ComponentLayer) => string;
  insert: (parent: string | null, index: number, layer: ComponentLayer) => void;
}

/** Adds an element, layout or structure from the Layers header, with the structure editor's menu. */
function AddLayer({
  parent,
  index,
  insert,
}: Pick<EditorContext, "insert"> & { parent: string | null; index: number }) {
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const structures = topLevelStructures(
    useAtomValue(structuresDocumentAtom).structures,
  );
  return (
    <AddStructureElement
      headerLabel="Add layer"
      index={index}
      taxonomy={taxonomy}
      structures={structures}
      onInsert={(kind, at) => insert(parent, at, createElement(kind))}
      onInsertLayout={(at) =>
        insert(parent, at, {
          id: crypto.randomUUID(),
          kind: "layout",
          name: "Layout",
          direction: "horizontal",
          children: [],
        })
      }
      onInsertStructure={(structureId, at) =>
        insert(parent, at, {
          id: crypto.randomUUID(),
          kind: "structureReference",
          structureId,
          settings: {},
        })
      }
    />
  );
}

/** Where a new layer goes: inside the chosen layout, or at the end of the top layout. */
function addTarget(editor: ComponentEditorData, layerPath: string | null) {
  const chosen = layerPath ? findLayer(editor.layers, layerPath) : undefined;
  if (chosen?.kind === "layout")
    return { parent: layerPath, index: chosen.children.length };
  const [top] = editor.layers;
  if (top?.kind === "layout")
    return { parent: `/${top.id}`, index: top.children.length };
  return { parent: null, index: editor.layers.length };
}

function ComponentPanel(props: EditorContext) {
  const { component, editor, readOnly } = props;
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const notify = useNotify();
  const [activePropertyId, setActivePropertyId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const add = addTarget(editor, props.layerPath);
  const report = (error: unknown) =>
    notify.error(error instanceof Error ? error : new Error(String(error)));
  // Interaction and Interactive context come from the Registry, not from
  // the component, so the Properties panel edits only the component's own.
  const listed = {
    ...editor,
    properties: editor.properties.filter(
      (property) => !isStateAxisProperty(property),
    ),
  };
  const withAxes = (next: ComponentEditorData): ComponentEditorData => {
    const properties = [...next.properties];
    editor.properties.forEach((property, index) => {
      if (isStateAxisProperty(property))
        properties.splice(Math.min(index, properties.length), 0, property);
    });
    return { ...next, properties };
  };
  const preview = {
    activePropertyId,
    options: Object.fromEntries(
      Object.entries(props.selection).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ),
    booleans: Object.fromEntries(
      Object.entries(props.selection).filter(
        (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
      ),
    ),
    indentationLevel: 0 as const,
  };
  const renamingLayer = renaming
    ? findLayer(editor.layers, renaming)
    : undefined;
  return (
    <>
      <Accordion
        size="S"
        density="spacious"
        allowsMultipleExpanded
        defaultExpandedKeys={["metadata", "layers"]}
      >
        <AccordionItem id="metadata">
          <AccordionItemTitle>Metadata</AccordionItemTitle>
          <AccordionItemPanel>
            <ComponentMetadata
              component={component}
              readOnly={readOnly}
              report={report}
            />
          </AccordionItemPanel>
        </AccordionItem>
        <AccordionItem id="layers">
          <AccordionItemHeader>
            <AccordionItemTitle>Layers</AccordionItemTitle>
            {!readOnly && (
              <AddLayer
                parent={add.parent}
                index={add.index}
                insert={props.insert}
              />
            )}
          </AccordionItemHeader>
          <AccordionItemPanel>
            <div className="cedStack">
              {renaming && renamingLayer && (
                <LayerNameEditor
                  key={renaming}
                  initial={props.layerName(renamingLayer)}
                  onCancel={() => setRenaming(null)}
                  onSave={(name) => {
                    props.save((current) =>
                      renameLayer(current, renaming, name),
                    );
                    setRenaming(null);
                  }}
                />
              )}
              {editor.layers.length ? (
                <LayerTree {...props} onRename={setRenaming} />
              ) : (
                <Text UNSAFE_className="cedHint">No layers yet.</Text>
              )}
            </div>
          </AccordionItemPanel>
        </AccordionItem>
      </Accordion>
      <DesignProperties
        editor={listed}
        taxonomy={taxonomy}
        preview={preview}
        operations={componentPropertyOperations}
        isReadOnly={readOnly}
        onChange={(next, nextTaxonomy) =>
          props.save(() => withAxes(next), nextTaxonomy)
        }
        onPreview={(change) => {
          if (change.activePropertyId !== undefined)
            setActivePropertyId(change.activePropertyId);
          if (change.options || change.booleans)
            props.onPick({ ...change.options, ...change.booleans });
        }}
        report={report}
      />
      {props.included.length > 0 && (
        <Text UNSAFE_className="cedHint">
          {`From structures: ${props.included.map((property) => property.name).join(", ")}. Change these in each structure layer's options.`}
        </Text>
      )}
      <ComponentRules
        editor={editor}
        readOnly={readOnly}
        selection={props.selection}
        target={props.target}
        onTarget={props.onTarget}
        save={props.save}
      />
    </>
  );
}

/** Name and description, saved on blur like other Studio metadata panels. */
function ComponentMetadata({
  component,
  readOnly,
  report,
}: {
  component: ComponentRecord;
  readOnly: boolean;
  report: (error: unknown) => void;
}) {
  const setMetadata = useSetAtom(setComponentMetadataAtom);
  const { displayName, description = "" } = component.declaration;
  const [name, setName] = useState(displayName);
  const [about, setAbout] = useState(description);
  useEffect(() => setName(displayName), [displayName]);
  useEffect(() => setAbout(description), [description]);
  const commit = (next: { displayName: string; description: string }) => {
    try {
      setMetadata({ id: component.id, ...next });
    } catch (failure) {
      setName(displayName);
      setAbout(description);
      report(failure);
    }
  };
  return (
    <div className="structureEditorFields">
      <EditableTextField
        size="S"
        label="Name"
        isRequired
        value={name}
        onChange={setName}
        isReadOnly={readOnly}
        onBlur={() => {
          if (!readOnly && name !== displayName)
            commit({ displayName: name, description });
        }}
      />
      <TextArea
        size="S"
        label="Description"
        value={about}
        onChange={setAbout}
        isReadOnly={readOnly}
        onBlur={() => {
          if (!readOnly && about !== description)
            commit({ displayName, description: about });
        }}
      />
    </div>
  );
}

/** Renames a layer above the tree, so typing never triggers tree navigation. */
function LayerNameEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), []);
  return (
    <div className="cedRename">
      <TextField
        ref={field as never}
        size="S"
        aria-label="Layer name"
        value={name}
        onChange={setName}
        onKeyDown={(event) => {
          if (event.key === "Enter") onSave(name);
          if (event.key === "Escape") onCancel();
        }}
        UNSAFE_style={{ flexGrow: 1, minWidth: 0 }}
      />
      <ActionButton
        size="S"
        isQuiet
        aria-label="Save name"
        onPress={() => onSave(name)}
      >
        <Checkmark />
      </ActionButton>
      <ActionButton
        size="S"
        isQuiet
        aria-label="Cancel rename"
        onPress={onCancel}
      >
        <Close />
      </ActionButton>
    </div>
  );
}

function layerCategory(layer: ComponentLayer) {
  return layer.kind === "layout" || layer.kind === "structureReference"
    ? "structures"
    : `element.${layer.kind}`;
}

function LayerIcon({ category }: { category: string }) {
  const iconProps: IconContextValue = { slot: "icon" };
  const [props] = useContextProps(
    iconProps,
    useRef<SVGElement>(null),
    IconContext,
  );
  // Same as the structure editor: render inside the tree's icon slot.
  const icon = (
    <IconContext.Provider value={null}>
      <CategoryIcon category={category} />
    </IconContext.Provider>
  );
  return props.render ? props.render(icon) : icon;
}

function LayerTree({
  editor,
  readOnly,
  layerPath,
  onLayer,
  save,
  layerName,
  onRename,
}: EditorContext & { onRename: (path: string) => void }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const entries = layerEntries(editor.layers);
  const paths = entries.map((entry) => entry.path);
  const renderLayer = (item: ComponentLayer, path: string): ReactNode => {
    const name = layerName(item);
    return (
      <TreeViewItem key={path} id={path} textValue={name}>
        <TreeViewItemContent>
          <LayerIcon category={layerCategory(item)} />
          <Text>
            <span
              title={name}
              onDoubleClick={readOnly ? undefined : () => onRename(path)}
            >
              {name}
            </span>
          </Text>
          {!readOnly && (
            <ActionMenu
              aria-label={`${name} layer actions`}
              onAction={(key) => {
                if (key === "rename") {
                  onRename(path);
                  return;
                }
                save((current) => removeLayer(current, path));
                if (layerPath?.startsWith(path)) onLayer(null);
              }}
            >
              <MenuItem id="rename">Rename</MenuItem>
              <MenuItem id="delete">Delete</MenuItem>
            </ActionMenu>
          )}
        </TreeViewItemContent>
        {item.kind === "layout" &&
          item.children.map((child) =>
            renderLayer(child, `${path}/${child.id}`),
          )}
      </TreeViewItem>
    );
  };
  return (
    <div className="cedLayersTree">
      <TreeView
        aria-label="Layers"
        selectionMode="single"
        selectionStyle="highlight"
        disallowEmptySelection
        selectedKeys={layerPath ? [layerPath] : []}
        expandedKeys={paths.filter((path) => !collapsed.has(path))}
        onExpandedChange={(keys) =>
          setCollapsed(new Set(paths.filter((path) => !keys.has(path))))
        }
        onSelectionChange={(keys) => {
          if (keys === "all") return;
          const [first] = [...keys];
          if (first !== undefined) onLayer(String(first));
        }}
      >
        {editor.layers.map((item) => renderLayer(item, `/${item.id}`))}
      </TreeView>
    </div>
  );
}

/** Preview-only choices: they change what the canvas shows, never the design. */
function PreviewChoices({
  editor,
  selection,
  onSelection,
}: {
  editor: ComponentEditorData;
  selection: Selection;
  onSelection: (selection: Selection) => void;
}) {
  const colorScheme = useAtomValue(appColorSchemeAtom);
  const [content, setContent] = useAtom(componentPreviewContentAtom);
  const contextProperty = editor.properties.find(
    (property) => property.id === INTERACTIVE_CONTEXT_PROPERTY_ID,
  );
  const interactionProperty = editor.properties.find(
    (property) => property.id === INTERACTION_PROPERTY_ID,
  );
  const optionProperties = editor.properties.filter(
    (property) => !isStateAxisProperty(property),
  );
  return (
    <DialogTrigger>
      <ActionButton>
        <Text>Preview</Text>
      </ActionButton>
      <Popover placement="bottom start" size="S" padding="none">
        <Dialog
          aria-label="Preview choices"
          className={`${spectrumChromeClassName(colorScheme)} ${popoverDialogStyles} cedPopover`}
        >
          <Text UNSAFE_className="cedHint">
            Only changes what you see. The design stays the same.
          </Text>
          {optionProperties.map((property) =>
            property.kind === "boolean" ? (
              <Switch
                key={property.id}
                size="S"
                isSelected={selection[property.id] === true}
                onChange={(on) =>
                  onSelection({ ...selection, [property.id]: on })
                }
              >
                {property.name}
              </Switch>
            ) : (
              <Picker
                key={property.id}
                size="S"
                label={property.name}
                selectedKey={String(selection[property.id])}
                onSelectionChange={(key) =>
                  key !== null &&
                  onSelection({ ...selection, [property.id]: String(key) })
                }
              >
                {property.options.map((option) => (
                  <PickerItem key={option.id} id={option.id}>
                    {option.name}
                  </PickerItem>
                ))}
              </Picker>
            ),
          )}
          {contextProperty?.kind === "variant" && (
            <Picker
              size="S"
              label="Interactive context"
              selectedKey={String(selection[contextProperty.id])}
              onSelectionChange={(key) =>
                key !== null &&
                onSelection({
                  ...selection,
                  [contextProperty.id]: String(key),
                })
              }
            >
              {contextProperty.options.map((option) => (
                <PickerItem key={option.id} id={option.id}>
                  {option.name}
                </PickerItem>
              ))}
            </Picker>
          )}
          {interactionProperty?.kind === "variant" && (
            <Picker
              size="S"
              label="Interaction"
              selectedKey={String(selection[interactionProperty.id])}
              onSelectionChange={(key) =>
                key !== null &&
                onSelection({
                  ...selection,
                  [interactionProperty.id]: String(key),
                })
              }
            >
              {interactionProperty.options.map((option) => (
                <PickerItem key={option.id} id={option.id}>
                  {option.name}
                </PickerItem>
              ))}
            </Picker>
          )}
          <TextField
            size="S"
            label="Text"
            value={content.label}
            onChange={(label) => setContent({ ...content, label })}
          />
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/** Only the drawing follows the zoom; it is resized as a vector, so it stays sharp. */
function Drawing({
  sample,
  label,
  zoom,
  children,
}: {
  sample: Render;
  label: string;
  zoom: number;
  children?: ReactNode;
}) {
  const size = svgSize(sample.svg);
  return (
    <div
      className="cedSampleDrawing"
      style={
        size
          ? { width: size.width * zoom, height: size.height * zoom }
          : undefined
      }
    >
      <img alt={label} src={svgSource(sample.svg)} />
      {children}
    </div>
  );
}

const boxes = (sample: Render) =>
  sample.nodes.filter(
    (node) =>
      typeof node.part === "string" &&
      typeof node.x === "number" &&
      typeof node.y === "number" &&
      typeof node.w === "number" &&
      typeof node.h === "number",
  );
const nodeBox = (node: Render["nodes"][number]) => ({
  x: Number(node.x),
  y: Number(node.y),
  w: Number(node.w),
  h: Number(node.h),
});

function Stage(
  props: EditorContext & {
    ready: boolean;
    work: ReturnType<typeof useEditorPreview>;
    renders: Render[];
    view: ComponentEditorView;
    onPart: (part: unknown) => void;
  },
) {
  const { work, renders, view } = props;
  const notify = useNotify();
  const surface = useAtomValue(elementsSurfaceStyleAtom);
  const frame = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useCanvasPanZoom(".cedCell:not(.cedMain), .cedInsertPoint");
  return (
    <div className="cedStageFrame" ref={frame}>
      <DerivedContentBoundary
        state={props.ready ? work.status : "pending"}
        label="Drawing component"
        error={work.error}
        onRetry={work.retry}
        loader={
          renders.length ? undefined : (
            <ComponentStructureLoader
              editor={props.editor}
              label="Drawing component"
            />
          )
        }
      >
        {work.status === "ready" && !renders.length && (
          <EditorEmptyState heading="No component preview is available" />
        )}
        <div
          ref={stage}
          className="cedStage cedPanStage"
          style={surface}
          aria-label="Component canvas"
          {...canvas.stageProps}
        >
          <div
            ref={viewport}
            className="cedViewport"
            style={{
              transform: `translate3d(${canvas.pan.x}px, ${canvas.pan.y}px, 0)`,
            }}
          >
            {view === "design" ? (
              <DesignView {...props} zoom={canvas.zoom} />
            ) : (
              <GridView {...props} zoom={canvas.zoom} />
            )}
          </div>
        </div>
      </DerivedContentBoundary>
      <ZoomBar
        canvas={canvas}
        stage={stage}
        content={viewport}
        fullScreenTarget={frame}
        onError={notify.error}
      />
    </div>
  );
}

/** The top drawing picks layers and inserts new ones; the rows below show each option. */
function DesignView({
  component,
  editor,
  readOnly,
  renders,
  target,
  onTarget,
  layerPath,
  onPart,
  insert,
  zoom,
}: EditorContext & {
  renders: Render[];
  onPart: (part: unknown) => void;
  zoom: number;
}) {
  const main = renders.find((item) => item.key === "main");
  const columns = [
    ...new Set(
      renders.filter((item) => item.key !== "main").map((item) => item.column),
    ),
  ];
  const name = component.declaration.displayName;
  const chosenId = layerPath?.split("/").at(-1);
  const chosenPart = [...Object.entries(component.identities.parts)].find(
    ([, id]) => id === chosenId,
  )?.[0];
  const [top] = editor.layers;
  const insertPoints = () => {
    if (!main || readOnly || top?.kind !== "layout") return null;
    const placed = top.children.flatMap((child, index) => {
      const part = Object.entries(component.identities.parts).find(
        ([, id]) => id === child.id,
      )?.[0];
      const node = part
        ? boxes(main).find((item) => item.part === part)
        : undefined;
      const box = node && zoomBox(nodeBox(node), zoom);
      return box
        ? [{ index, x: box.x, end: box.x + box.w, y: box.y + box.h / 2 }]
        : [];
    });
    const last = placed.at(-1);
    return [
      ...placed.map((point) => ({
        index: point.index,
        x: point.x,
        y: point.y,
      })),
      ...(last ? [{ index: last.index + 1, x: last.end, y: last.y }] : []),
    ].map((point) => (
      <span
        key={point.index}
        className="cedInsertPoint"
        style={{ left: point.x, top: point.y }}
      >
        <AddLayer parent={`/${top.id}`} index={point.index} insert={insert} />
      </span>
    ));
  };
  return (
    <div className="cedCanvas">
      {main && (
        <div
          className="cedCell cedMain cedEditable"
          data-selected={target.kind === "all" || undefined}
          data-blocked={main.blocked || undefined}
        >
          <ActionButton size="S" isQuiet onPress={() => onTarget(ALL)}>
            Edit all variations
          </ActionButton>
          <Drawing sample={main} label={`${name}, design`} zoom={zoom}>
            {boxes(main).map((node, index) => {
              const box = zoomBox(nodeBox(node), zoom);
              return (
                <button
                  key={index}
                  type="button"
                  className="cedHit"
                  aria-label={`Select ${String(node.part)}`}
                  data-selected={node.part === chosenPart || undefined}
                  style={{
                    left: box.x,
                    top: box.y,
                    width: box.w,
                    height: box.h,
                  }}
                  onClick={() => onPart(node.part)}
                />
              );
            })}
            {insertPoints()}
          </Drawing>
          {main.blocked && (
            <Badge size="S" variant="negative" fillStyle="subtle">
              Not allowed
            </Badge>
          )}
        </div>
      )}
      <div className="cedColumns">
        {columns.map((column) => (
          <section key={column} className="cedColumn" aria-label={column}>
            <Text UNSAFE_className="cedColumnLabel">{column}</Text>
            {renders
              .filter((item) => item.column === column && item.key !== "main")
              .map((item) => {
                const [propertyId] = item.key.split("=");
                const value = item.selection?.[propertyId];
                const own: DifferenceTarget | undefined =
                  value === undefined
                    ? undefined
                    : { kind: "option", propertyId, value };
                return (
                  <button
                    key={item.key}
                    type="button"
                    className="cedCell"
                    aria-label={`${column}: ${item.label}`}
                    data-selected={
                      (own && targetKey(own) === targetKey(target)) || undefined
                    }
                    data-blocked={item.blocked || undefined}
                    onClick={() => own && onTarget(own)}
                  >
                    <Drawing
                      sample={item}
                      label={`${name}, ${column}: ${item.label}`}
                      zoom={zoom}
                    />
                    <Text UNSAFE_className="cedHint">{item.label}</Text>
                    {item.blocked && (
                      <Badge size="S" variant="negative" fillStyle="subtle">
                        Not allowed
                      </Badge>
                    )}
                  </button>
                );
              })}
          </section>
        ))}
      </div>
    </div>
  );
}

/** Every combination. Picking one offers to make it an exception. */
function GridView({
  component,
  editor,
  readOnly,
  renders,
  save,
  onTarget,
  zoom,
}: EditorContext & { renders: Render[]; zoom: number }) {
  const [picked, setPicked] = useState<Selection | null>(null);
  const existing =
    picked &&
    editor.exceptions.find((item) => sameSelection(item.when, picked));
  const makeException = () => {
    if (!picked) return;
    const id = crypto.randomUUID();
    save((current) => ({
      ...current,
      exceptions: [
        ...current.exceptions,
        {
          id,
          name: selectionLabel(current.properties, picked),
          reason: "",
          when: picked,
        },
      ],
    }));
    onTarget({ kind: "exception", exceptionId: id });
  };
  return (
    <div className="cedStack cedGridView">
      {picked && (
        <div className="cedRow cedInsertPoint">
          <Text>{selectionLabel(editor.properties, picked)}</Text>
          {existing ? (
            <Button
              size="S"
              variant="secondary"
              onPress={() =>
                onTarget({ kind: "exception", exceptionId: existing.id })
              }
            >
              Edit this exception
            </Button>
          ) : (
            !readOnly && (
              <Button size="S" variant="secondary" onPress={makeException}>
                Make exception for this combination
              </Button>
            )
          )}
        </div>
      )}
      <div className="cedColumns" role="grid" aria-label="Every combination">
        {renders.map((item) => {
          const when = item.selection ?? {};
          const exception = editor.exceptions.find((entry) =>
            Object.entries(entry.when).every(
              ([id, value]) => when[id] === value,
            ),
          );
          return (
            <button
              key={item.key}
              type="button"
              role="gridcell"
              className="cedCell"
              aria-label={item.label}
              data-blocked={item.blocked || undefined}
              data-selected={
                (picked && sameSelection(picked, when)) || undefined
              }
              onClick={() => setPicked(when)}
            >
              <Drawing
                sample={item}
                label={`${component.declaration.displayName}, ${item.label}`}
                zoom={zoom}
              />
              <Text UNSAFE_className="cedHint">{item.label}</Text>
              {exception && (
                <Badge size="S" variant="yellow" fillStyle="subtle">
                  {exception.name}
                </Badge>
              )}
              {item.blocked && (
                <Badge size="S" variant="negative" fillStyle="subtle">
                  Not allowed
                </Badge>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The chosen layer's settings for the chosen target. Layout reuses the shared
 * Structures controls; every edit is a difference for that target only, so a
 * shared structure is never changed from here.
 */
function Settings(props: EditorContext) {
  const { editor, layerPath, target, onTarget, selection, readOnly, save } =
    props;
  const stylesDocument = useAtomValue(stylesDocumentAtom);
  const tokens = useAtomValue(componentTokensAtom);
  const modeKey = useAtomValue(browserModeContextAtom).key;
  const context = useMemo(
    () => styleLinkContext(stylesDocument, tokens, modeKey),
    [stylesDocument, tokens, modeKey],
  );
  const base = useMemo(
    () =>
      editor.styles?.length
        ? styleBase(editor, selection, context).fields
        : new Map(),
    [editor, selection, context],
  );
  const chosen = layerPath ? findLayer(editor.layers, layerPath) : undefined;
  const targets = editorTargets(editor.properties, editor);
  const newId = () => crypto.randomUUID();
  const styles = <ComponentStyles {...props} styles={context.styles} />;
  const targetPicker = (
    <Picker
      size="S"
      label="Apply changes to"
      selectedKey={targetKey(target)}
      onSelectionChange={(key) => {
        const next = targets.find((item) => targetKey(item) === key);
        if (next) onTarget(next);
      }}
    >
      {targets.map((item) => (
        <PickerItem key={targetKey(item)} id={targetKey(item)}>
          {targetLabel(editor, item)}
        </PickerItem>
      ))}
    </Picker>
  );
  if (!chosen || !layerPath)
    return (
      <div className="cedStack">
        {styles}
        {targetPicker}
        <EditorEmptyState heading="Choose a layer to see its settings" />
      </div>
    );
  const slots = layerSlots(editor, layerPath, chosen);
  const ownLayout = ownControlledFields(editor, layerPath, target);
  const appearance = layerFieldRows(
    editor,
    layerPath,
    target,
    selection,
    base,
  ).filter((row) => !CONTROLLED_FIELDS.has(row.field));
  return (
    <div className="cedStack">
      {styles}
      {chosen.kind === "structureReference" && (
        <StructureOptions {...props} layer={chosen} layerPath={layerPath} />
      )}
      <LayerShown {...props} layerPath={layerPath} />
      <AppearanceControls
        key={`${layerPath}:${targetKey(target)}`}
        header={targetPicker}
        fields={layerControlFields(editor, layerPath, slots, target, selection)}
        sizingLayout={chosen.kind === "layout" ? "paired" : "individual"}
        isReadOnly={readOnly}
        layoutControls={
          ownLayout.length > 0 && !readOnly ? (
            <ActionButton
              size="S"
              isQuiet
              onPress={() =>
                save((current) =>
                  ownLayout.reduce(
                    (next, field) =>
                      resetField(next, { layer: layerPath, field, target }),
                    current,
                  ),
                )
              }
            >
              Reset layout for {targetLabel(editor, target)}
            </ActionButton>
          ) : undefined
        }
        onChange={(changes) =>
          save((current) =>
            applyLayerControlChanges(
              current,
              layerPath,
              target,
              changes,
              newId,
            ),
          )
        }
      />
      {appearance.length > 0 && (
        <Accordion
          size="S"
          density="spacious"
          defaultExpandedKeys={["appearance"]}
        >
          <AccordionItem id="appearance">
            <AccordionItemTitle>Appearance</AccordionItemTitle>
            <AccordionItemPanel>
              <div className="cedStack">
                {appearance.map((row) => (
                  <FieldSetting
                    key={`${layerPath}:${row.field}:${targetKey(target)}`}
                    row={row}
                    {...props}
                    layerPath={layerPath}
                  />
                ))}
              </div>
            </AccordionItemPanel>
          </AccordionItem>
        </Accordion>
      )}
    </div>
  );
}

/** Shows or hides the chosen layer for every variation of the target. */
function LayerShown({
  editor,
  layerPath,
  target,
  readOnly,
  save,
}: EditorContext & { layerPath: string }) {
  const { shown, own, source } = layerVisibility(editor, layerPath, target);
  return (
    <div className="cedStack">
      <Switch
        size="S"
        isSelected={shown}
        isDisabled={readOnly}
        onChange={(next) =>
          save((current) =>
            setLayerVisible(
              current,
              { layer: layerPath, target, shown: next },
              () => crypto.randomUUID(),
            ),
          )
        }
      >
        {`Shown for ${targetLabel(editor, target)}`}
      </Switch>
      {(own || !shown) && <Text>{`From: ${source}`}</Text>}
    </div>
  );
}

/** One appearance field, picked from the values this layer already uses. */
function FieldSetting({
  row,
  layerPath,
  target,
  editor,
  readOnly,
  save,
}: EditorContext & { row: FieldRow; layerPath: string }) {
  const change = { layer: layerPath, field: row.field, target };
  const options = fieldValues(editor, layerPath, [row.field]).map((value) => ({
    id: JSON.stringify(value),
    kind:
      plainValue(value) === undefined
        ? ("token" as const)
        : ("preset" as const),
    name: valueText(value),
    displayValue: valueText(value),
  }));
  const selectedKey =
    options.find((option) => option.name === row.text)?.id ?? null;
  const set = (value: JsonValue) =>
    save((current) =>
      setFieldValue(current, { ...change, value }, () => crypto.randomUUID()),
    );
  return (
    <div className="cedRow cedEnd">
      <TokenComboBox
        size="S"
        label={row.label}
        placeholder="Not set"
        description={`From: ${row.source}`}
        options={options}
        selectedKey={selectedKey}
        isDisabled={readOnly}
        customValue={
          typeof row.editable === "number"
            ? {
                displayValue: String(row.editable),
                onAccept: (text) => {
                  const number = Number(text);
                  if (text.trim() !== "" && Number.isFinite(number))
                    set({ value: number });
                },
              }
            : undefined
        }
        onChange={(id) =>
          id === null
            ? save((current) => resetField(current, change))
            : set(JSON.parse(id) as JsonValue)
        }
      />
      {row.own && !readOnly && (
        <ActionButton
          size="S"
          isQuiet
          onPress={() => save((current) => resetField(current, change))}
        >
          Reset
        </ActionButton>
      )}
    </div>
  );
}

const INCLUDE = "include";
const fixKey = (value: OptionValue) => `fix:${JSON.stringify(value)}`;
const followKey = (propertyId: string) => `follow:${propertyId}`;

/**
 * Whole combined Styles this component uses. Each Style option group is the
 * Style default, always one entry, or follows a component property.
 */
function ComponentStyles({
  editor,
  readOnly,
  save,
  styles,
}: EditorContext & { styles: readonly ComposedStyle[] }) {
  const links = editor.styles ?? [];
  const sources = editor.properties.filter(
    (property) => !isStateAxisProperty(property),
  );
  if (!links.length && (readOnly || !styles.length)) return null;
  return (
    <Accordion
      size="S"
      density="spacious"
      defaultExpandedKeys={links.length ? ["styles"] : []}
    >
      <AccordionItem id="styles">
        <AccordionItemTitle>Styles</AccordionItemTitle>
        <AccordionItemPanel>
          <div className="cedStack">
            {links.map((link) => {
              const style = styles.find((item) => item.id === link.styleId);
              const remove = !readOnly && (
                <ActionButton
                  size="S"
                  isQuiet
                  onPress={() =>
                    save((current) => removeStyleLink(current, link.id))
                  }
                >
                  Remove
                </ActionButton>
              );
              if (!style)
                return (
                  <div key={link.id} className="cedRow cedEnd">
                    <EditorIssues
                      heading="Style"
                      issues={["This Style no longer exists."]}
                    />
                    {remove}
                  </div>
                );
              return (
                <div key={link.id} className="cedStack">
                  <div className="cedRow cedEnd">
                    <Text>{style.label}</Text>
                    {remove}
                  </div>
                  {style.options.map((group) => {
                    const setting = link.settings[group.id];
                    const selected =
                      setting?.mode === "fix"
                        ? fixKey(setting.value)
                        : setting?.mode === "follow"
                          ? followKey(setting.propertyId)
                          : STYLE_DEFAULT;
                    return (
                      <Picker
                        key={group.id}
                        size="S"
                        label={group.name}
                        isDisabled={readOnly}
                        selectedKey={selected}
                        onSelectionChange={(key) => {
                          if (key === null || key === selected) return;
                          const followed = sources.find(
                            (item) => followKey(item.id) === key,
                          );
                          const fixed = settingValues(group).find(
                            (value) => fixKey(value) === key,
                          );
                          save((current) =>
                            setStyleLinkSetting(
                              current,
                              link.id,
                              group.id,
                              followed
                                ? (followSetting(
                                    followed,
                                    group,
                                  ) as StyleSetting)
                                : fixed !== undefined
                                  ? { mode: "fix", value: fixed }
                                  : undefined,
                            ),
                          );
                        }}
                      >
                        {[
                          <PickerItem key={STYLE_DEFAULT} id={STYLE_DEFAULT}>
                            {`Style default (${valueLabel(group, group.defaultOptionId)})`}
                          </PickerItem>,
                          ...settingValues(group).map((value) => (
                            <PickerItem key={fixKey(value)} id={fixKey(value)}>
                              {`Always ${valueLabel(group, value)}`}
                            </PickerItem>
                          )),
                          ...sources.map((item) => (
                            <PickerItem
                              key={followKey(item.id)}
                              id={followKey(item.id)}
                            >
                              {`Follow ${item.name}`}
                            </PickerItem>
                          )),
                        ]}
                      </Picker>
                    );
                  })}
                </div>
              );
            })}
            {!readOnly && styles.length > 0 && (
              <Picker
                size="S"
                label="Add a Style"
                placeholder="Choose a combined Style"
                selectedKey={null}
                onSelectionChange={(key) => {
                  if (key !== null)
                    save((current) =>
                      addStyleLink(current, String(key), crypto.randomUUID()),
                    );
                }}
              >
                {styles.map((style) => (
                  <PickerItem key={style.id} id={style.id}>
                    {style.label}
                  </PickerItem>
                ))}
              </Picker>
            )}
          </div>
        </AccordionItemPanel>
      </AccordionItem>
    </Accordion>
  );
}

const STYLE_DEFAULT = "default";

/** The name an included option shows in this component; empty uses the default. */
function IncludedName({
  initial,
  placeholder,
  readOnly,
  onSave,
}: {
  initial: string;
  placeholder: string;
  readOnly: boolean;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <EditableTextField
      size="S"
      label="Name in this component"
      value={name}
      placeholder={placeholder}
      onChange={setName}
      isReadOnly={readOnly}
      onBlur={() => {
        if (!readOnly && name.trim() !== initial) onSave(name.trim());
      }}
    />
  );
}

/**
 * How this component uses each option of the structure a layer references:
 * each variation chooses it, or it is always one value.
 */
function StructureOptions({
  component,
  editor,
  layer,
  layerPath,
  readOnly,
  save,
  target,
}: EditorContext & { layer: StructureLayer; layerPath: string }) {
  const structures = useAtomValue(structuresDocumentAtom).structures;
  const structure = structures.find(
    (item) => item.conceptId === layer.structureId,
  );
  const properties = useMemo(
    () => (structure ? structureOptions(structure, structures) : []),
    [structure, structures],
  );
  const sources = editor.properties.filter(
    (property) => !isStateAxisProperty(property),
  );
  if (!structure)
    return (
      <EditorIssues
        heading="Structure"
        issues={["This layer uses a structure that no longer exists."]}
      />
    );
  const parts = (
    <StructurePartPickers
      component={component}
      layer={layer}
      readOnly={readOnly}
      structure={structure}
      onChange={(key, partId) =>
        save((current) => setStructurePart(current, layerPath, key, partId))
      }
      targetName={targetLabel(editor, target)}
      visibility={(key) =>
        layerVisibility(editor, `${layerPath}/${key}`, target)
      }
      onVisible={(key, shown) =>
        save((current) =>
          setLayerVisible(
            current,
            { layer: `${layerPath}/${key}`, target, shown },
            () => crypto.randomUUID(),
          ),
        )
      }
    />
  );
  if (!properties.length) return parts;
  const store = (propertyId: string, next: StructureSetting) =>
    save((current) =>
      setStructureSetting(current, layerPath, propertyId, next),
    );
  return (
    <>
      {parts}
      <Accordion size="S" density="spacious" defaultExpandedKeys={["options"]}>
        <AccordionItem id="options">
          <AccordionItemTitle>{`${structure.name} options`}</AccordionItemTitle>
          <AccordionItemPanel>
            <div className="cedStack">
              {properties.map((property) => {
                const setting = layer.settings[property.id];
                const values = settingValues(property);
                const source =
                  setting?.mode === "follow"
                    ? sources.find((item) => item.id === setting.propertyId)
                    : undefined;
                const selected =
                  setting?.mode === "include"
                    ? INCLUDE
                    : setting?.mode === "fix"
                      ? fixKey(setting.value)
                      : setting?.mode === "follow"
                        ? followKey(setting.propertyId)
                        : null;
                return (
                  <div key={property.id} className="cedStack">
                    <Picker
                      size="S"
                      label={property.name}
                      placeholder="Structure default"
                      isDisabled={readOnly}
                      selectedKey={selected}
                      onSelectionChange={(key) => {
                        if (key === null || key === selected) return;
                        const followed = sources.find(
                          (item) => followKey(item.id) === key,
                        );
                        store(
                          property.id,
                          key === INCLUDE
                            ? { mode: "include" }
                            : followed
                              ? followSetting(followed, property)
                              : {
                                  mode: "fix",
                                  value: values.find(
                                    (value) => fixKey(value) === key,
                                  )!,
                                },
                        );
                      }}
                    >
                      {[
                        <PickerItem key={INCLUDE} id={INCLUDE}>
                          Let each variation choose
                        </PickerItem>,
                        ...values.map((value) => (
                          <PickerItem key={fixKey(value)} id={fixKey(value)}>
                            {`Always ${valueLabel(property, value)}`}
                          </PickerItem>
                        )),
                        ...sources.map((item) => (
                          <PickerItem
                            key={followKey(item.id)}
                            id={followKey(item.id)}
                          >
                            {`Follow ${item.name}`}
                          </PickerItem>
                        )),
                      ]}
                    </Picker>
                    {setting?.mode === "include" && (
                      <IncludedName
                        key={setting.name ?? ""}
                        initial={setting.name ?? ""}
                        placeholder={
                          layer.name
                            ? `${layer.name} ${property.name}`
                            : property.name
                        }
                        readOnly={readOnly}
                        onSave={(name) => {
                          const { name: _old, ...rest } = setting;
                          void _old;
                          store(property.id, name ? { ...rest, name } : rest);
                        }}
                      />
                    )}
                    {setting?.mode === "include" &&
                      property.kind === "variant" && (
                        <CheckboxGroup
                          label="Options this component offers"
                          isDisabled={readOnly}
                          value={
                            setting.optionIds ??
                            property.options.map((option) => option.id)
                          }
                          onChange={(ids) => {
                            const { optionIds: _old, ...rest } = setting;
                            void _old;
                            const kept = property.options
                              .map((option) => option.id)
                              .filter((id) => ids.includes(id));
                            if (!kept.length) return;
                            store(
                              property.id,
                              kept.length === property.options.length
                                ? rest
                                : { ...rest, optionIds: kept },
                            );
                          }}
                        >
                          {property.options.map((option) => (
                            <Checkbox key={option.id} value={option.id}>
                              {option.name}
                            </Checkbox>
                          ))}
                        </CheckboxGroup>
                      )}
                    {setting?.mode === "follow" &&
                      source &&
                      settingValues(source).map((from) => (
                        <Picker
                          key={String(from)}
                          size="S"
                          label={`When ${source.name} is ${valueLabel(source, from)}`}
                          isDisabled={readOnly}
                          selectedKey={
                            setting.map[String(from)] === undefined
                              ? null
                              : fixKey(setting.map[String(from)])
                          }
                          onSelectionChange={(key) => {
                            const value = values.find(
                              (item) => fixKey(item) === key,
                            );
                            if (value === undefined) return;
                            store(property.id, {
                              ...setting,
                              map: { ...setting.map, [String(from)]: value },
                            });
                          }}
                        >
                          {values.map((value) => (
                            <PickerItem key={fixKey(value)} id={fixKey(value)}>
                              {valueLabel(property, value)}
                            </PickerItem>
                          ))}
                        </Picker>
                      ))}
                  </div>
                );
              })}
            </div>
          </AccordionItemPanel>
        </AccordionItem>
      </Accordion>
    </>
  );
}

const NOT_DRAWN = "__not-drawn__";

/**
 * Which component part each element of the Structure draws, and whether it
 * shows for the chosen target. Unnamed elements are not drawn; a part names
 * at most one element.
 */
function StructurePartPickers({
  component,
  layer,
  readOnly,
  structure,
  onChange,
  targetName,
  visibility,
  onVisible,
}: {
  component: ComponentRecord;
  layer: StructureLayer;
  readOnly: boolean;
  structure: Structure;
  onChange: (elementKey: string, partId: string | undefined) => void;
  targetName: string;
  visibility: (elementKey: string) => { shown: boolean; source: string };
  onVisible: (elementKey: string, shown: boolean) => void;
}) {
  const { structures } = useAtomValue(structuresDocumentAtom);
  const entries = useMemo(
    () =>
      structureElementEntries(structure, (id) =>
        structures.find((item) => item.conceptId === id),
      ),
    [structure, structures],
  );
  const choices = Object.entries(component.identities.parts);
  if (!entries.length) return null;
  return (
    <Accordion size="S" density="spacious" defaultExpandedKeys={["parts"]}>
      <AccordionItem id="parts">
        <AccordionItemTitle>{`${structure.name} parts`}</AccordionItemTitle>
        <AccordionItemPanel>
          <div className="cedStack">
            {entries.map((entry) => {
              const drawn = !!layer.parts?.[entry.key];
              const { shown, source } = visibility(entry.key);
              const picker = (
                <Picker
                  size="S"
                  label={entry.label}
                  placeholder="Not drawn"
                  description={
                    drawn && !shown ? `Hidden · From: ${source}` : undefined
                  }
                  isDisabled={readOnly}
                  selectedKey={layer.parts?.[entry.key] ?? null}
                  onSelectionChange={(key) => {
                    if (key === null) return;
                    const next = key === NOT_DRAWN ? undefined : String(key);
                    if (next === layer.parts?.[entry.key]) return;
                    onChange(entry.key, next);
                  }}
                >
                  {[
                    <PickerItem key={NOT_DRAWN} id={NOT_DRAWN}>
                      Not drawn
                    </PickerItem>,
                    ...choices.map(([name, id]) => (
                      <PickerItem key={id} id={id}>
                        {name}
                      </PickerItem>
                    )),
                  ]}
                </Picker>
              );
              if (!drawn) return <div key={entry.key}>{picker}</div>;
              return (
                <div key={entry.key} className="cedRow cedEnd">
                  {picker}
                  <ActionButton
                    size="S"
                    isQuiet
                    isDisabled={readOnly}
                    aria-label={`${shown ? "Hide" : "Show"} ${entry.label} for ${targetName}`}
                    onPress={() => onVisible(entry.key, !shown)}
                  >
                    {shown ? <Visibility /> : <VisibilityOff />}
                  </ActionButton>
                </div>
              );
            })}
          </div>
        </AccordionItemPanel>
      </AccordionItem>
    </Accordion>
  );
}
