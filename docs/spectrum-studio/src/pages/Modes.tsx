// Copyright 2026 Adobe. All rights reserved.
import { Button, Text } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Add from "@react-spectrum/s2/icons/Add";
import { useAtomValue, useSetAtom } from "jotai";
import { ModeSetCard } from "../components/ModeSetCard";
import { centeredPageStyles } from "../components/pageLayout";
import { PAGE_BODY_CLASS, PageHeader } from "../components/PageHeader";
import { CategoryIllustratedMessage } from "../components/CategoryIllustratedMessage";
import { EditOnly } from "../components/editable";
import { modeSetsAtom } from "../features/modes/state";
import { editModeAtom } from "../state/view/editMode";
import { ModesViewPage } from "../views/modes/ModesViewPage";
import {
  editingModeSetIdAtom,
  NEW_MODE_SET_ID,
  pendingModeSetFoundationAtom,
} from "../state/view/modesView";
import { ModeSetEditorLayout } from "./modes/ModeSetEditorLayout";

const pageStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 24,
  height: "full",
  minHeight: 0,
  overflow: "auto",
});
const listStyles = style({ display: "flex", flexDirection: "column", gap: 16 });
// ViewModePage scrolls itself, so the page passes its height down.
const viewPageStyles = style({
  display: "flex",
  flexDirection: "column",
  height: "full",
  minHeight: 0,
});

export default function Modes() {
  const modeSets = useAtomValue(modeSetsAtom);
  const editingId = useAtomValue(editingModeSetIdAtom);
  const setEditingId = useSetAtom(editingModeSetIdAtom);
  const setPendingFoundation = useSetAtom(pendingModeSetFoundationAtom);
  const editable = useAtomValue(editModeAtom);

  if (!editable)
    return (
      <div
        className={`pageMainContent ${viewPageStyles}`}
        data-component="Modes"
        data-view-mode
      >
        <ModesViewPage modeSets={modeSets} />
      </div>
    );

  if (editingId)
    return <ModeSetEditorLayout key={editingId} modeSetId={editingId} />;

  return (
    <div className="pageMainContent" data-component="Modes">
      <div className={`${pageStyles} ${centeredPageStyles} ${PAGE_BODY_CLASS}`}>
        <PageHeader
          title="Modes"
          actions={
            <EditOnly>
              <Button
                variant="accent"
                onPress={() => {
                  setPendingFoundation(null);
                  setEditingId(NEW_MODE_SET_ID);
                }}
              >
                <Add />
                <Text>Add mode set</Text>
              </Button>
            </EditOnly>
          }
        />
        {modeSets.length === 0 ? (
          <CategoryIllustratedMessage category="modes" title="No modes">
            Create a mode set to begin.
          </CategoryIllustratedMessage>
        ) : (
          <div className={listStyles}>
            {modeSets.map((modeSet, index) => (
              <ModeSetCard key={modeSet.id} modeSet={modeSet} index={index} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
