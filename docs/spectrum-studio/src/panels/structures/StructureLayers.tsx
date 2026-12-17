// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  ActionButtonGroup,
  IconContext,
  type IconContextValue,
  Button,
  DialogTrigger,
  Text,
  TreeView,
  TreeViewItem,
  TreeViewItemContent,
  Content,
  Heading,
  ButtonGroup,
  Dialog as SpectrumDialog,
} from "@react-spectrum/s2";
import { useContextProps, useDragAndDrop } from "react-aria-components";
import Delete from "@react-spectrum/s2/icons/Delete";
import Visibility from "@react-spectrum/s2/icons/Visibility";
import VisibilityOff from "@react-spectrum/s2/icons/VisibilityOff";
import { useEffect, useRef, useState } from "react";
import { CategoryIcon } from "../../components/CategoryIcon";
import { isLeaf } from "../../features/structures/children";
import { elementLabel } from "../../features/structures/elements";
import type { Structure } from "../../features/structures/model";
import { type StructureEditorData } from "../../features/structures/variants";
import {
  activeVariant,
  reorderLayers,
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
