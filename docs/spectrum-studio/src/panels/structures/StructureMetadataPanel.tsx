// Copyright 2026 Adobe. All rights reserved.
import { useNotify } from "../../components/notifications/notificationContext";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { DesignMetadataPanel } from "../design/DesignMetadataPanel";
import type { Structure } from "../../features/structures/model";
import { renameStructureAtom } from "../../features/structures/state";
import { updateStructureEditorAtom } from "../../features/structures/variantState";
import {
  structureEditor,
  resolveStructureOptions,
  type StructurePreviewState,
  type StructureEditorData,
} from "../../features/structures/variants";
import { activeVariant } from "../../features/structures/variantOperations";
import {
  editStructureLayersAtom,
  selectedElementIdAtom,
  removeElementAtom,
  restoreElementAtom,
} from "../../features/structures/elementState";
import { variantEditScope } from "../../features/edit-session/editScope";
import { structureUsedIn } from "../../features/structures/children";
import { StructureGenerationControls } from "./StructureGenerationControls";
import { StructureLayers } from "./StructureLayers";
import { StructureRules } from "./StructureRules";

export function StructureMetadataPanel({
  structure,
  catalog,
  preview,
  isReadOnly,
}: {
  structure: Structure;
  catalog: readonly Structure[];
  preview: StructurePreviewState;
  isReadOnly: boolean;
}) {
  const notify = useNotify();
  const rename = useSetAtom(renameStructureAtom);
  const update = useSetAtom(updateStructureEditorAtom);
  const selected = useAtomValue(selectedElementIdAtom);
  const select = useSetAtom(selectedElementIdAtom);
  const store = useStore();
  const editLayers = useSetAtom(editStructureLayersAtom);
  const editor = structureEditor(structure);
  const active = activeVariant(
    structure,
    preview.activePropertyId,
    preview.options,
    preview.booleans,
  );
  const overrides =
    active.option && !active.isDefault
      ? (editor.overrides[active.option.id] ?? {})
      : {};
  const order = resolveStructureOptions(structure, preview).order;
  const report = (error: unknown) =>
    notify.error(error instanceof Error ? error.message : String(error));
  const save = (next: StructureEditorData) => {
    update({ structureId: structure.conceptId, editor: next });
  };
  return (
    <DesignMetadataPanel
      label="Structure metadata and layers"
      name={structure.name}
      onRename={(name) => rename({ id: structure.conceptId, name })}
      description={{
        value: structure.description ?? "",
        onChange: (description) =>
          update({ structureId: structure.conceptId, description }),
      }}
      usedIn={
        structureUsedIn(catalog, structure.conceptId).join(", ") ||
        "Not used in other Structures"
      }
      isReadOnly={isReadOnly}
      report={report}
      generation={
        <StructureGenerationControls
          structure={structure}
          isReadOnly={isReadOnly}
          report={report}
        />
      }
      rules={
        <StructureRules
          structure={structure}
          isReadOnly={isReadOnly}
          onChange={save}
          report={report}
        />
      }
      layers={
        <StructureLayers
          structure={structure}
          catalog={catalog}
          order={order}
          visibility={{ ...editor.visibility, ...overrides.visibility }}
          selectedId={selected}
          isReadOnly={isReadOnly}
          onSelect={select}
          onChange={save}
          report={report}
          onOrder={(ids) => {
            try {
              editLayers({
                structureId: structure.conceptId,
                scope: variantEditScope(active),
                edit: { order: ids },
              });
            } catch (error) {
              report(error);
            }
          }}
          onVisibility={(id, visible) => {
            try {
              editLayers({
                structureId: structure.conceptId,
                scope: variantEditScope(active),
                edit: { visibility: { id, visible } },
              });
            } catch (error) {
              report(error);
            }
          }}
          onDelete={(id, confirmed) =>
            notify.remove({
              kind: "structureElement",
              run: (store) =>
                store.set(removeElementAtom, {
                  structureId: structure.conceptId,
                  elementId: id,
                  confirmed: true,
                }),
              undo: (removed) => store.set(restoreElementAtom, removed),
              confirmed,
            })
          }
        />
      }
    />
  );
}
