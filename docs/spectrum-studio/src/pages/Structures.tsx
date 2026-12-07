// Copyright 2026 Adobe. All rights reserved.
import { Button, Text } from "@react-spectrum/s2";
import Add from "@react-spectrum/s2/icons/Add";
import { useAtom, useAtomValue, useStore } from "jotai";
import { useCallback, useState } from "react";
import {
  AuthoringBreadcrumbs,
  AuthoringCardView,
} from "../components/AuthoringCards";
import {
  EditablePageDescription,
  PAGE_BODY_CLASS,
  PageHeader,
} from "../components/PageHeader";
import { useIsReadOnly } from "../components/editable";
import { useNotify } from "../components/notifications/notificationContext";
import {
  addStructureAtom,
  removeStructureAtom,
  restoreStructureAtom,
  resolvedStructuresAtom,
  selectedStructureIdAtom,
} from "../features/structures/state";
import { topLevelStructures } from "../features/structures/children";
import { StructureThumbnail } from "../views/structures/StructureThumbnail";
import Design from "./Design";
import { structureDetailOpenAtom } from "../state/view/authoringPages";
import "./AuthoringPages.css";

export default function Structures() {
  const [returnFocus, setReturnFocus] = useState<string | null>(null);
  const clearFocus = useCallback(() => setReturnFocus(null), []);
  const resolved = useAtomValue(resolvedStructuresAtom);
  const structures = topLevelStructures(resolved);
  const [selected, select] = useAtom(selectedStructureIdAtom);
  const [detailOpen, setDetailOpen] = useAtom(structureDetailOpenAtom);
  const readOnly = useIsReadOnly();
  const store = useStore();
  const notify = useNotify();
  const current = detailOpen
    ? resolved.find((structure) => structure.conceptId === selected)
    : undefined;
  if (current)
    return (
      <div className="authoringPage">
        <Design
          fixedSection="structures"
          header={
            <AuthoringBreadcrumbs
              root="Structures"
              current={current.name}
              onBack={() => {
                setReturnFocus(current.conceptId);
                setDetailOpen(false);
              }}
            />
          }
        />
      </div>
    );
  return (
    <div className={`authoringPage authoringLanding ${PAGE_BODY_CLASS}`}>
      <PageHeader
        title="Structures"
        description={
          <EditablePageDescription page="structures" title="Structures" />
        }
        actions={
          !readOnly && (
            <Button
              variant="primary"
              onPress={() => {
                const added = notify.added("structure", () =>
                  store.set(addStructureAtom),
                );
                if (added) setDetailOpen(true);
              }}
            >
              <Add />
              <Text>Add structure</Text>
            </Button>
          )
        }
      />
      {structures.length ? (
        <AuthoringCardView
          label="Structures"
          focusId={returnFocus}
          onFocused={clearFocus}
          onOpen={(id) => {
            select(id);
            setDetailOpen(true);
          }}
          cards={structures.map((structure) => ({
            id: structure.conceptId,
            title: structure.name,
            preview: (
              <div className="authoringStructurePreview">
                <StructureThumbnail structure={structure} />
              </div>
            ),
            ...(!readOnly && {
              actions: [
                {
                  id: "delete",
                  label: "Delete",
                  onAction: () =>
                    notify.remove({
                      kind: "structure",
                      noun: structure.name,
                      run: (target) =>
                        target.set(removeStructureAtom, structure.conceptId),
                      undo: (removed) => {
                        if (removed) store.set(restoreStructureAtom, removed);
                      },
                    }),
                },
              ],
            }),
          }))}
        />
      ) : (
        <div className="authoringPageMessage">
          <Text>
            {readOnly
              ? "Enter Edit mode to add a structure."
              : "Add a structure to begin."}
          </Text>
        </div>
      )}
    </div>
  );
}
