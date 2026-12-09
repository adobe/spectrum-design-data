// Copyright 2026 Adobe. All rights reserved.
// The component editor. Left = what the component is made of, center = the
// drawn component (Design) or every combination (Grid), right = settings for
// the chosen layer and target. Drawings come from the shared preview worker
// (SVG); every edit is a model function saved through setComponentEditorAtom.
import {
  Accordion,
  AccordionItem,
  AccordionItemPanel,
  AccordionItemTitle,
  ActionButton,
  ActionButtonGroup,
  Badge,
  Button,
  DialogTrigger,
  IconContext,
  type IconContextValue,
  PickerItem,
  Popover,
  SegmentedControl,
  SegmentedControlItem,
  Switch,
  Text,
  TextField,
  TreeView,
  TreeViewItem,
  TreeViewItemContent,
} from "@react-spectrum/s2";
import Delete from "@react-spectrum/s2/icons/Delete";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog, useContextProps } from "react-aria-components";
import { CategoryIcon } from "../../components/CategoryIcon";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { Panel } from "../../components/Panel";
import { PreviewToolbar } from "../../components/PreviewToolbar";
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
  layerFieldRows,
  resetField,
  setFieldValue,
  targetLabel,
  withStoredIds,
  type FieldRow,
} from "../../features/components/editorFields";
import type {
  ComponentEditorData,
  ComponentLayer,
  DifferenceTarget,
  Selection,
} from "../../features/components/editorModel";
import {
  componentEditorData,
  selectionLabel,
  valueLabel,
  type ComponentEditorView,
  type EditorSample,
} from "../../features/components/editorSamples";
import { setComponentEditorAtom } from "../../features/components/editorState";
import type {
  ComponentRecord,
  JsonObject,
} from "../../features/components/model";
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
  const selection = { ...defaultSelection(editor.properties), ...picked };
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
  ) => {
    try {
      const next = change(editor);
      const stored = data.imported
        ? withStoredIds(next, () => crypto.randomUUID())
        : { editor: next, ids: new Map<string, string>() };
      setEditor({ id: component.id, editor: stored.editor });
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
    readOnly,
    layerPath,
    onLayer: setLayer,
    target,
    onTarget: chooseTarget,
    selection,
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
                component={component}
                editor={editor}
                selection={selection}
                onSelection={setPicked}
              />
            </div>
            <PreviewToolbar placement="header" />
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
  readOnly: boolean;
  layerPath: string | null;
  onLayer: (path: string | null) => void;
  target: DifferenceTarget;
  onTarget: (target: DifferenceTarget) => void;
  selection: Selection;
  save: (change: (current: ComponentEditorData) => ComponentEditorData) => void;
  layerName: (layer: ComponentLayer) => string;
  insert: (parent: string | null, index: number, layer: ComponentLayer) => void;
}

/** Adds an element, layout or structure at one position, with the structure editor's menu. */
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
  const { component, editor, readOnly, onTarget, target } = props;
  const add = addTarget(editor, props.layerPath);
  return (
    <Accordion
      size="S"
      density="spacious"
      allowsMultipleExpanded
      defaultExpandedKeys={["component", "layers", "properties", "exceptions"]}
    >
      <AccordionItem id="component">
        <AccordionItemTitle>Component</AccordionItemTitle>
        <AccordionItemPanel>
          <div className="cedStack">
            <Text>{component.declaration.displayName}</Text>
            {component.declaration.description && (
              <Text UNSAFE_className="cedHint">
                {component.declaration.description}
              </Text>
            )}
          </div>
        </AccordionItemPanel>
      </AccordionItem>
      <AccordionItem id="layers">
        <AccordionItemTitle>Layers</AccordionItemTitle>
        <AccordionItemPanel>
          <div className="cedStack">
            {editor.layers.length ? (
              <LayerTree {...props} />
            ) : (
              <Text UNSAFE_className="cedHint">No layers yet.</Text>
            )}
            {!readOnly && (
              <AddLayer
                parent={add.parent}
                index={add.index}
                insert={props.insert}
              />
            )}
          </div>
        </AccordionItemPanel>
      </AccordionItem>
      <AccordionItem id="properties">
        <AccordionItemTitle>Properties</AccordionItemTitle>
        <AccordionItemPanel>
          <div className="cedStack">
            {editor.properties.length === 0 && (
              <Text UNSAFE_className="cedHint">No properties.</Text>
            )}
            {editor.properties.map((property) => (
              <div key={property.id} className="cedProperty">
                <Text>{property.name}</Text>
                <Text UNSAFE_className="cedHint">
                  {(property.kind === "boolean"
                    ? [true, false]
                    : property.options.map((option) => option.id)
                  )
                    .map((value) => valueLabel(property, value))
                    .join(", ")}
                </Text>
              </div>
            ))}
          </div>
        </AccordionItemPanel>
      </AccordionItem>
      <AccordionItem id="exceptions">
        <AccordionItemTitle>Exceptions</AccordionItemTitle>
        <AccordionItemPanel>
          <div className="cedStack">
            {editor.exceptions.length === 0 && (
              <Text UNSAFE_className="cedHint">
                No exceptions. Make one from the Grid.
              </Text>
            )}
            {editor.exceptions.map((exception) => {
              const own: DifferenceTarget = {
                kind: "exception",
                exceptionId: exception.id,
              };
              return (
                <button
                  key={exception.id}
                  type="button"
                  className="cedPressable cedListItem"
                  data-selected={
                    targetKey(target) === targetKey(own) || undefined
                  }
                  onClick={() => onTarget(own)}
                >
                  <Text>{exception.name}</Text>
                  {exception.reason && (
                    <Text UNSAFE_className="cedHint">{exception.reason}</Text>
                  )}
                </button>
              );
            })}
          </div>
        </AccordionItemPanel>
      </AccordionItem>
      <AccordionItem id="not-allowed">
        <AccordionItemTitle>Not allowed</AccordionItemTitle>
        <AccordionItemPanel>
          <div className="cedStack">
            {editor.notAllowed.length === 0 && (
              <Text UNSAFE_className="cedHint">
                Every combination is allowed.
              </Text>
            )}
            {editor.notAllowed.map((rule) => (
              <div key={rule.id} className="cedListItem">
                <Text>
                  {rule.description ??
                    selectionLabel(editor.properties, rule.when)}
                </Text>
                <Text UNSAFE_className="cedHint">
                  {rule.severity === "error" ? "Blocked" : "Advice"}
                </Text>
              </div>
            ))}
          </div>
        </AccordionItemPanel>
      </AccordionItem>
    </Accordion>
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
}: EditorContext) {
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
            <span title={name}>{name}</span>
          </Text>
          {!readOnly && (
            <ActionButtonGroup
              size="M"
              isQuiet
              UNSAFE_className="cedLayerActions"
              aria-label={`${name} layer actions`}
            >
              <ActionButton
                aria-label={`Delete ${name}`}
                onPress={() => {
                  save((current) => removeLayer(current, path));
                  if (layerPath?.startsWith(path)) onLayer(null);
                }}
              >
                <Delete />
              </ActionButton>
            </ActionButtonGroup>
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
  component,
  editor,
  selection,
  onSelection,
}: {
  component: ComponentRecord;
  editor: ComponentEditorData;
  selection: Selection;
  onSelection: (selection: Selection) => void;
}) {
  const colorScheme = useAtomValue(appColorSchemeAtom);
  const [content, setContent] = useAtom(componentPreviewContentAtom);
  const states = component.declaration.states ?? [];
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
          {editor.properties.map((property) =>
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
          {states.length > 0 && (
            <Picker
              size="S"
              label="State"
              selectedKey={content.states[0] ?? "rest"}
              onSelectionChange={(key) =>
                key !== null &&
                setContent({
                  ...content,
                  states: key === "rest" ? [] : [String(key)],
                })
              }
            >
              {[{ name: "rest" }, ...states].map((state) => (
                <PickerItem key={state.name} id={state.name}>
                  {state.name === "rest" ? "Rest" : state.name}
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

function Drawing({
  sample,
  label,
  children,
}: {
  sample: Render;
  label: string;
  children?: ReactNode;
}) {
  return (
    <div className="cedSampleDrawing">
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
  const canvas = useCanvasPanZoom(".cedCell, .cedInsertPoint");
  return (
    <div className="cedStageFrame" ref={frame}>
      <DerivedContentBoundary
        state={props.ready ? work.status : "pending"}
        label="Drawing component"
        error={work.error}
        onRetry={work.retry}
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
            style={canvas.viewportStyle}
          >
            {view === "design" ? (
              <DesignView {...props} />
            ) : (
              <GridView {...props} />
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
}: EditorContext & { renders: Render[]; onPart: (part: unknown) => void }) {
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
      return node
        ? [
            {
              index,
              x: Number(node.x),
              end: Number(node.x) + Number(node.w),
              y: Number(node.y) + Number(node.h) / 2,
            },
          ]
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
          <Drawing sample={main} label={`${name}, design`}>
            {boxes(main).map((node, index) => (
              <button
                key={index}
                type="button"
                className="cedHit"
                aria-label={`Select ${String(node.part)}`}
                data-selected={node.part === chosenPart || undefined}
                style={{
                  left: Number(node.x),
                  top: Number(node.y),
                  width: Number(node.w),
                  height: Number(node.h),
                }}
                onClick={() => onPart(node.part)}
              />
            ))}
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
}: EditorContext & { renders: Render[] }) {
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

function Settings(props: EditorContext) {
  const {
    editor,
    layerPath,
    target,
    onTarget,
    selection,
    readOnly,
    save,
    layerName,
  } = props;
  const chosen = layerPath ? findLayer(editor.layers, layerPath) : undefined;
  const targets = editorTargets(editor.properties, editor);
  const rows =
    chosen && layerPath
      ? layerFieldRows(editor, layerPath, target, selection)
      : [];
  return (
    <div className="cedStack">
      <div className="cedTarget">
        <Text>{`Changes apply to: ${targetLabel(editor, target)}`}</Text>
        {target.kind !== "all" && (
          <ActionButton size="S" isQuiet onPress={() => onTarget(ALL)}>
            All variations
          </ActionButton>
        )}
      </div>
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
      {!chosen || !layerPath ? (
        <Text UNSAFE_className="cedHint">
          Choose a layer to see its settings.
        </Text>
      ) : (
        <>
          <TextField
            key={`name:${layerPath}`}
            size="S"
            label="Name"
            defaultValue={layerName(chosen)}
            isReadOnly={readOnly}
            onBlur={(event) => {
              const name = (event.target as HTMLInputElement).value;
              if (name !== layerName(chosen))
                save((current) => renameLayer(current, layerPath, name));
            }}
          />
          {rows.length === 0 && (
            <Text UNSAFE_className="cedHint">
              This layer has no settings yet.
            </Text>
          )}
          <Accordion
            size="S"
            density="spacious"
            allowsMultipleExpanded
            defaultExpandedKeys={["layout", "appearance"]}
          >
            {(["layout", "appearance"] as const).map((group) => {
              const shown = rows.filter((row) => row.group === group);
              return shown.length ? (
                <AccordionItem key={group} id={group}>
                  <AccordionItemTitle>
                    {group === "layout" ? "Layout" : "Appearance"}
                  </AccordionItemTitle>
                  <AccordionItemPanel>
                    <div className="cedStack">
                      {shown.map((row) => (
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
              ) : null;
            })}
          </Accordion>
        </>
      )}
    </div>
  );
}

function FieldSetting({
  row,
  layerPath,
  target,
  readOnly,
  save,
}: EditorContext & { row: FieldRow; layerPath: string }) {
  const change = { layer: layerPath, field: row.field, target };
  const description = `From: ${row.source}`;
  const commit = (text: string) => {
    if (text === String(row.editable)) return;
    const number = Number(text);
    const value =
      typeof row.editable === "number" &&
      text.trim() !== "" &&
      Number.isFinite(number)
        ? number
        : text;
    save((current) =>
      setFieldValue(current, { ...change, value: { value } }, () =>
        crypto.randomUUID(),
      ),
    );
  };
  return (
    <div className="cedRow cedEnd">
      {row.editable !== undefined && !readOnly ? (
        <TextField
          size="S"
          label={row.label}
          description={description}
          defaultValue={String(row.editable)}
          onBlur={(event) => commit((event.target as HTMLInputElement).value)}
        />
      ) : (
        <div className="cedListItem">
          <Text>{row.label}</Text>
          <Text>{row.text}</Text>
          <Text UNSAFE_className="cedHint">{description}</Text>
        </div>
      )}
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
