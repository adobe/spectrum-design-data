// Copyright 2026 Adobe. All rights reserved.
import { PickerItem, Text } from "@react-spectrum/s2";
import { useAtomValue, useSetAtom } from "jotai";
import { CategoryIcon } from "./CategoryIcon";
import { Picker } from "./fields/Picker";
import {
  activePresetIdAtom,
  presetsDocumentAtom,
} from "../features/modes/presetDocumentState";
import { setActivePresetAtom } from "../features/modes/presetState";

const NONE = "none";

/** Preview-only preset switch; it never changes authored defaults. */
export function PresetPicker() {
  const presets = useAtomValue(presetsDocumentAtom).presets;
  const activeId = useAtomValue(activePresetIdAtom);
  const setActive = useSetAtom(setActivePresetAtom);
  const selected = presets.some((preset) => preset.id === activeId)
    ? activeId!
    : NONE;
  const selectedLabel =
    presets.find((preset) => preset.id === selected)?.name ?? "No preset";
  return (
    <Picker
      size="S"
      aria-label="Preset"
      selectedKey={selected}
      renderValue={() => (
        <>
          <CategoryIcon category="presets" />
          <Text>{selectedLabel}</Text>
        </>
      )}
      onSelectionChange={(key) =>
        setActive(key === NONE || key == null ? null : String(key))
      }
    >
      {[
        <PickerItem key={NONE} id={NONE}>
          No preset
        </PickerItem>,
        ...presets.map((preset) => (
          <PickerItem key={preset.id} id={preset.id}>
            {preset.name}
          </PickerItem>
        )),
      ]}
    </Picker>
  );
}
