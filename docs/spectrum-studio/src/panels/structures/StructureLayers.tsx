// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  ActionButtonGroup,
  IconContext,
  type IconContextValue,
  Button,
  DialogTrigger,
  PickerItem,
  Popover,
  Text,
  TextField,
  Tooltip,
  TooltipTrigger,
  TreeView,
  TreeViewItem,
  TreeViewItemContent,
  Content,
  Heading,
  ButtonGroup,
  Dialog as SpectrumDialog,
} from "@react-spectrum/s2";
import { Dialog, useContextProps, useDragAndDrop } from "react-aria-components";
import Delete from "@react-spectrum/s2/icons/Delete";
import Visibility from "@react-spectrum/s2/icons/Visibility";
import VisibilityOff from "@react-spectrum/s2/icons/VisibilityOff";
import { useEffect, useRef, useState } from "react";
import { PropertyBindingIcon } from "../../assets/svgs/PropertyBindingIcon";
import { CategoryIcon } from "../../components/CategoryIcon";
import { Picker } from "../../components/fields/Picker";
import { popoverDialogStyles } from "../../components/popoverLayout";
import { createBooleanProperty } from "../../features/option-groups/model";
import { isLeaf } from "../../features/structures/children";
import { elementLabel } from "../../features/structures/elements";
import type { Structure } from "../../features/structures/model";
import {
  structureEditor,
  type StructureEditorData,
} from "../../features/structures/variants";
import {
  activeVariant,
  bindLayerToBoolean,
  layerBooleanBinding,
  reorderLayers,
  type LayerBooleanBinding,
} from "../../features/structures/variantOperations";
import { hasCustomElementTargets } from "../../features/structures/elementResolution";
import {
  structureLayers,
  structureLayerPreview,
  findStructureLayer,
  type StructureLayer,
} from "../../features/structures/layers";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { structurePreviewsAtom } from "../../features/structures/documentState";
import { updateStructureEditorAtom } from "../../features/structures/variantState";
import {
  editStructureLayersAtom,
  removeElementAtom,
  restoreElementAtom,
} from "../../features/structures/elementState";
import { variantEditScope } from "../../features/edit-session/editScope";
import { useNotify } from "../../components/notifications/notificationContext";
import "./StructureEditorPanel.css";

interface StructureLayersProps {
  structure: Structure;
  catalog: readonly Structure[];
  order: readonly string[];
  visibility: Record<string, boolean>;
  selectedId: string | null;
  isReadOnly: boolean;
  onSelect: (id: string | null) => void;
  onChange: (editor: StructureEditorData) => void;
  onOrder: (ids: string[]) => void;
  onVisibility: (id: string, visible: boolean) => void;
  onDelete: (id: string, confirmed?: boolean) => void;
  report: (error: unknown) => void;
}

export function StructureLayers(props: StructureLayersProps) {
  const { structure, order, selectedId, isReadOnly, report } = props;
  const previews = useAtomValue(structurePreviewsAtom);
  const editLayers = useSetAtom(editStructureLayersAtom);
  const updateEditor = useSetAtom(updateStructureEditorAtom);
  const notify = useNotify();
  const store = useStore();
  const layers = structureLayers(structure, props.catalog, previews);
  const rootPreview = structureLayerPreview(structure, previews);
  const rootVariant = activeVariant(
    structure,
    rootPreview.activePropertyId,
    rootPreview.options,
    rootPreview.booleans,
  );
  const expandedLayouts = (items: readonly StructureLayer[]): string[] =>
    items.flatMap((layer) =>
      layer.layout ? [layer.key, ...expandedLayouts(layer.children)] : [],
    );
  const [expanded, setExpanded] = useState(
    new Set(["main-structure", ...expandedLayouts(layers)]),
  );
  useEffect(() => {
    if (!selectedId) return;
    const path = selectedId.split("/").filter(Boolean);
    setExpanded(
      (current) =>
        new Set([
          ...current,
          "main-structure",
          ...path
            .slice(0, -1)
            .map((_, index) =>
              index === 0 ? path[0] : `/${path.slice(0, index + 1).join("/")}`,
            ),
        ]),
    );
  }, [selectedId]);
  const renderLayer = (layer: StructureLayer) => {
    const child = layer.child;
    const owner = layer.owner;
    const id = child.id;
    const isRootChild = owner.conceptId === structure.conceptId;
    const ownerPath = layer.path.slice(0, layer.path.lastIndexOf("/"));
    const ownerPreview = structureLayerPreview(owner, previews);
    const active = activeVariant(
      owner,
      ownerPreview.activePropertyId,
      ownerPreview.options,
      ownerPreview.booleans,
    );
    const visible = layer.configuration.visibility[id] !== false;
    const label = isLeaf(child)
      ? elementLabel(child)
      : (props.catalog.find((item) => item.conceptId === child.structureId)
          ?.name ?? "Unavailable structure");
    return (
      <TreeViewItem key={layer.key} id={layer.key} textValue={label}>
        <TreeViewItemContent>
          <StructureLayerIcon
            category={
              isLeaf(layer.child) ? `element.${layer.child.kind}` : "structures"
            }
          />
          <Text>
            <span title={label}>{label}</span>
          </Text>
          {!isReadOnly && (
            <ActionButtonGroup
              size="M"
              isQuiet
              UNSAFE_className="structureLayerActions"
              aria-label={`${label} layer actions`}
            >
              <ActionButton
                UNSAFE_className="structureVisibilityAction"
                aria-label={`${visible ? "Hide" : "Show"} ${label}`}
                onPress={() => {
                  if (isRootChild) props.onVisibility(id, !visible);
                  else {
                    try {
                      editLayers(
                        rootVariant.option && !rootVariant.isDefault
                          ? {
                              structureId: structure.conceptId,
                              scope: {
                                kind: "path",
                                path: ownerPath,
                                optionId: rootVariant.option.id,
                              },
                              edit: { visibility: { id, visible: !visible } },
                            }
                          : {
                              structureId: owner.conceptId,
                              scope: variantEditScope(active),
                              edit: { visibility: { id, visible: !visible } },
                            },
                      );
                    } catch (error) {
                      report(error);
                    }
                  }
                }}
              >
                {visible ? <VisibilityOff /> : <Visibility />}
              </ActionButton>
              <ShowWhenButton
                label={label}
                editor={structureEditor(owner)}
                layerId={id}
                report={report}
                onChange={(editor) => {
                  if (isRootChild) props.onChange(editor);
                  else updateEditor({ structureId: owner.conceptId, editor });
                }}
              />
              <DeleteLayerButton
                label={label}
                needsConfirmation={hasCustomElementTargets(owner, id)}
                onDelete={(confirmed) => {
                  if (isRootChild && !layer.layout)
                    props.onDelete(id, confirmed);
                  else
                    notify.remove({
                      kind: layer.layout ? "structure" : "structureElement",
                      noun: layer.layout ? "Layout" : undefined,
                      run: (store) =>
                        store.set(removeElementAtom, {
                          structureId: owner.conceptId,
                          elementId: id,
                          selectionId: layer.key,
                          confirmed: true,
                        }),
                      undo: (removed) => store.set(restoreElementAtom, removed),
                      confirmed,
                    });
                }}
              />
            </ActionButtonGroup>
          )}
        </TreeViewItemContent>
        {layer.children.map(renderLayer)}
      </TreeViewItem>
    );
  };
  const { dragAndDropHooks } = useDragAndDrop({
    isDisabled: isReadOnly,
    getItems: (keys) =>
      [...keys]
        .filter((key) => !!findStructureLayer(layers, String(key)))
        .map((key) => ({ "text/plain": String(key) })),
    getAllowedDropOperations: () => ["move"],
    onReorder: (event) => {
      try {
        const target = findStructureLayer(layers, String(event.target.key));
        if (
          event.target.dropPosition === "on" ||
          !target ||
          [...event.keys].some((key) => {
            const moving = findStructureLayer(layers, String(key));
            return (
              !moving ||
              moving.path.slice(0, moving.path.lastIndexOf("/")) !==
                target.path.slice(0, target.path.lastIndexOf("/"))
            );
          })
        )
          throw new Error("Layers can be reordered, but not nested.");
        const owner = target.owner;
        const ownerPreview = structureLayerPreview(owner, previews);
        const nextOrder = reorderLayers(
          owner.conceptId === structure.conceptId
            ? order
            : target.configuration.order,
          new Set(
            [...event.keys].map(
              (key) => findStructureLayer(layers, String(key))!.child.id,
            ),
          ),
          target.child.id,
          event.target.dropPosition,
        );
        if (owner.conceptId === structure.conceptId) props.onOrder(nextOrder);
        else if (rootVariant.option && !rootVariant.isDefault)
          editLayers({
            structureId: structure.conceptId,
            scope: {
              kind: "path",
              path: target.path.slice(0, target.path.lastIndexOf("/")),
              optionId: rootVariant.option.id,
            },
            edit: { order: nextOrder },
          });
        else
          editLayers({
            structureId: owner.conceptId,
            scope: variantEditScope(
              activeVariant(
                owner,
                ownerPreview.activePropertyId,
                ownerPreview.options,
                ownerPreview.booleans,
              ),
            ),
            edit: { order: nextOrder },
          });
      } catch (error) {
        report(error);
      }
    },
  });
  return (
    <div className="structureLayersTree">
      <TreeView
        aria-label="Structure layers"
        selectionMode="single"
        selectionStyle="highlight"
        selectedKeys={[selectedId ?? "main-structure"]}
        expandedKeys={expanded}
        onExpandedChange={(keys) => setExpanded(new Set([...keys].map(String)))}
        dragAndDropHooks={dragAndDropHooks}
        onSelectionChange={(keys) => {
          if (keys === "all") return;
          const key = [...keys][0];
          props.onSelect(!key || key === "main-structure" ? null : String(key));
        }}
      >
        <TreeViewItem id="main-structure" textValue="Main structure">
          <TreeViewItemContent>
            <StructureLayerIcon category="structures" />
            <Text>Main structure</Text>
          </TreeViewItemContent>
          {order.flatMap((id) => {
            const layer = layers.find((item) => item.child.id === id);
            return layer ? [renderLayer(layer)] : [];
          })}
        </TreeViewItem>
      </TreeView>
    </div>
  );
}

function StructureLayerIcon({ category }: { category: string }) {
  const iconProps: IconContextValue = { slot: "icon" };
  const [props] = useContextProps(
    iconProps,
    useRef<SVGElement>(null),
    IconContext,
  );
  // Lazy-loaded icons may have a separate S2 context. Use the tree's icon slot.
  const icon = (
    <IconContext.Provider value={null}>
      <CategoryIcon category={category} />
    </IconContext.Provider>
  );
  return props.render ? props.render(icon) : icon;
}

function DeleteLayerButton({
  label,
  needsConfirmation,
  onDelete,
}: {
  label: string;
  needsConfirmation: boolean;
  onDelete: (confirmed: boolean) => void;
}) {
  const trigger = (
    <ActionButton
      size="M"
      isQuiet
      aria-label={`Delete ${label}`}
      onPress={needsConfirmation ? undefined : () => onDelete(false)}
    >
      <Delete />
    </ActionButton>
  );
  if (!needsConfirmation) return trigger;
  return (
    <DialogTrigger>
      {trigger}
      <SpectrumDialog size="M">
        {({ close }) => (
          <>
            <Heading slot="title">Delete this element</Heading>
            <Content>
              Its Custom element-preview targets will also be removed.
              Layout-token targets stay unchanged. Undo restores the element and
              its selections.
            </Content>
            <ButtonGroup>
              <Button size="M" variant="secondary" onPress={close}>
                Cancel
              </Button>
              <Button
                size="M"
                variant="negative"
                onPress={() => {
                  onDelete(true);
                  close();
                }}
              >
                Delete
              </Button>
            </ButtonGroup>
          </>
        )}
      </SpectrumDialog>
    </DialogTrigger>
  );
}

/** Shows a layer only while a Boolean has one value (On or Off). */
function ShowWhenButton({
  label,
  editor,
  layerId,
  onChange,
  report,
}: {
  label: string;
  editor: StructureEditorData;
  layerId: string;
  onChange: (editor: StructureEditorData) => void;
  report: (error: unknown) => void;
}) {
  const [name, setName] = useState("");
  const binding = layerBooleanBinding(editor, layerId);
  const booleans = editor.properties.filter((item) => item.kind === "boolean");
  const bind = (
    base: StructureEditorData,
    next: LayerBooleanBinding | null,
  ) => {
    try {
      onChange(bindLayerToBoolean(base, layerId, next));
    } catch (error) {
      report(error);
    }
  };
  const tip = binding
    ? `Shown when ${booleans.find((item) => item.id === binding.propertyId)?.name ?? "Boolean"} is ${binding.showWhen ? "On" : "Off"}`
    : "Show when a Boolean is On or Off";
  return (
    <TooltipTrigger>
      <DialogTrigger>
        <ActionButton
          size="M"
          isQuiet
          aria-label={`${label}: ${tip}`}
          UNSAFE_className={binding ? "structureBoundProperty" : undefined}
        >
          <PropertyBindingIcon />
        </ActionButton>
        <Popover padding="none">
          <Dialog
            aria-label={`Show ${label} when`}
            className={popoverDialogStyles}
          >
            <Picker
              size="S"
              label="Show when"
              selectedKey={binding?.propertyId ?? null}
              onSelectionChange={(key) => {
                if (key !== null)
                  bind(editor, {
                    propertyId: String(key),
                    showWhen: binding?.showWhen ?? true,
                  });
              }}
            >
              {booleans.map((property) => (
                <PickerItem key={property.id} id={property.id}>
                  {property.name}
                </PickerItem>
              ))}
            </Picker>
            <Picker
              size="S"
              label="Is"
              isDisabled={!binding}
              selectedKey={binding ? String(binding.showWhen) : null}
              onSelectionChange={(key) => {
                if (binding && key !== null)
                  bind(editor, { ...binding, showWhen: key === "true" });
              }}
            >
              <PickerItem id="true">On</PickerItem>
              <PickerItem id="false">Off</PickerItem>
            </Picker>
            <TextField
              size="S"
              label="New Boolean name"
              value={name}
              onChange={setName}
            />
            <Button
              size="S"
              variant="secondary"
              isDisabled={!name.trim()}
              onPress={() => {
                try {
                  const property = createBooleanProperty(name);
                  bind(
                    { ...editor, properties: [...editor.properties, property] },
                    { propertyId: property.id, showWhen: true },
                  );
                  setName("");
                } catch (error) {
                  report(error);
                }
              }}
            >
              Create and use
            </Button>
            {binding && (
              <Button
                size="S"
                variant="secondary"
                onPress={() => bind(editor, null)}
              >
                Always show
              </Button>
            )}
          </Dialog>
        </Popover>
      </DialogTrigger>
      <Tooltip>{tip}</Tooltip>
    </TooltipTrigger>
  );
}
