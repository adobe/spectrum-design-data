// Copyright 2026 Adobe. All rights reserved.
import { Picker, PickerItem } from "@react-spectrum/s2";
import { useAtomValue, useSetAtom } from "jotai";
import { CategoryIcon } from "./CategoryIcon";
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
  return (
    <Picker
      isQuiet
      aria-label="Preset"
      label={<CategoryIcon category="presets" />}
      labelPosition="side"
      selectedKey={selected}
      onSelectionChange={(key) =>
        setActive(key === NONE || key == null ? null : String(key))
      }
      UNSAFE_style={{ alignItems: "center" }}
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
