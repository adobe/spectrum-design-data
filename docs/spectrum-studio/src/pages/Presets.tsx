// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Button,
  DialogTrigger,
  PickerItem,
  Popover,
  Text,
} from "@react-spectrum/s2";
import { Dialog } from "react-aria-components";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Add from "@react-spectrum/s2/icons/Add";
import Settings from "@react-spectrum/s2/icons/Settings";
import { useAtomValue, useSetAtom } from "jotai";
import { CategoryIllustratedMessage } from "../components/CategoryIllustratedMessage";
import { EditOnly } from "../components/editable";
import { Picker } from "../components/fields/Picker";
import { centeredPageStyles } from "../components/pageLayout";
import { PAGE_BODY_CLASS, PageHeader } from "../components/PageHeader";
import { popoverDialogStyles } from "../components/popoverLayout";
import { PresetCard } from "../components/PresetCard";
import { presetsDocumentAtom } from "../features/modes/presetDocumentState";
import { setPresetSizeReferenceAtom } from "../features/modes/presetState";
import { structuresDocumentAtom } from "../features/structures/documentState";
import { topLevelStructures } from "../features/structures/children";
import { editingPresetIdAtom, NEW_PRESET_ID } from "../state/view/presetsView";
import { PresetEditorLayout } from "./modes/PresetEditorLayout";

const pageStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 24,
  height: "full",
  minHeight: 0,
  overflow: "auto",
});
const actionsStyles = style({ display: "flex", alignItems: "center", gap: 8 });
const settingsDialogStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 8,
  padding: 16,
});
const settingsHeadingStyles = style({ font: "title-sm", margin: 0 });
const settingsHintStyles = style({
  font: "body-xs",
  color: "neutral-subdued",
  margin: 0,
});
const listStyles = style({ display: "flex", flexDirection: "column", gap: 16 });

/** Admin-only setting: which structure supplies the size steps for every preset. */
function SizeSettingsButton() {
  const presetsDocument = useAtomValue(presetsDocumentAtom);
  const structures = topLevelStructures(
    useAtomValue(structuresDocumentAtom).structures,
  );
  const setReference = useSetAtom(setPresetSizeReferenceAtom);
  return (
    <DialogTrigger>
      <ActionButton isQuiet aria-label="Component size settings">
        <Settings />
      </ActionButton>
      <Popover size="M" padding="none">
        <Dialog
          aria-label="Component size settings"
          className={`${popoverDialogStyles} ${settingsDialogStyles}`}
        >
          <h3 className={settingsHeadingStyles}>Component size settings</h3>
          <Picker
            label="Size reference structure"
            placeholder="Choose a structure"
            selectedKey={presetsDocument.sizeReferenceStructureId ?? null}
            onSelectionChange={(key) =>
              setReference(key == null ? undefined : String(key))
            }
          >
            {structures.map((structure) => (
              <PickerItem key={structure.conceptId} id={structure.conceptId}>
                {structure.name}
              </PickerItem>
            ))}
          </Picker>
          <p className={settingsHintStyles}>
            Every preset reads its component size steps (minimum height and font
            size) from this structure.
          </p>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

export default function Presets() {
  const presetsDocument = useAtomValue(presetsDocumentAtom);
  const editingId = useAtomValue(editingPresetIdAtom);
  const setEditingId = useSetAtom(editingPresetIdAtom);

  if (editingId)
    return <PresetEditorLayout key={editingId} presetId={editingId} />;

  return (
    <div className="pageMainContent" data-component="Presets">
      <div className={`${pageStyles} ${centeredPageStyles} ${PAGE_BODY_CLASS}`}>
        <PageHeader
          title="Presets"
          description="A preset sets a product's default component size and which modes it offers. Presets change the preview and the export, never the shared mode sets."
          actions={
            <EditOnly>
              <div className={actionsStyles}>
                <SizeSettingsButton />
                <Button
                  variant="accent"
                  onPress={() => setEditingId(NEW_PRESET_ID)}
                >
                  <Add />
                  <Text>Add preset</Text>
                </Button>
              </div>
            </EditOnly>
          }
        />
        {presetsDocument.presets.length === 0 ? (
          <CategoryIllustratedMessage category="presets" title="No presets">
            Create a preset to begin.
          </CategoryIllustratedMessage>
        ) : (
          <div className={listStyles}>
            {presetsDocument.presets.map((preset, index) => (
              <PresetCard key={preset.id} preset={preset} index={index} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
