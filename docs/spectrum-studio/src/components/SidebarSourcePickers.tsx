// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Menu,
  MenuItem,
  MenuTrigger,
  PickerItem,
  Text,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { CategoryIcon } from "./CategoryIcon";
import { Picker } from "./fields/Picker";
import { PresetPicker } from "./PresetPicker";
import { editModeAtom, VERSION } from "../state/view/editMode";
import { BranchPicker } from "./BranchPicker";
import { PLATFORM_OPTIONS, platformIdAtom } from "../state/view/platform";
import {
  activePresetIdAtom,
  presetsDocumentAtom,
} from "../features/modes/presetDocumentState";
import { setActivePresetAtom } from "../features/modes/presetState";

const NO_PRESET = "none";

const groupStyles = style({
  display: "flex",
  flexDirection: "column",
  alignItems: { default: "stretch", isCollapsed: "center" },
  rowGap: 4,
  width: "full",
  boxSizing: "border-box",
  paddingStart: 0,
  paddingBottom: 8,
  marginBottom: 8,
  borderBottomWidth: 1,
  borderBottomStyle: "solid",
  borderColor: "gray-200",
});

const versionStyles = style({
  font: "detail-sm",
  color: "neutral-subdued",
  paddingStart: 8,
});

// Collapsed icon buttons keep their standard size; expanded pickers are small.
const rowStyles = style({
  display: "flex",
  alignItems: "center",
  height: { default: 24, isCollapsed: 32 },
  minWidth: 0,
});

/** Data source and preset pickers; both are preview choices, never authored data. */
export function SidebarSourcePickers({
  isCollapsed,
}: {
  isCollapsed: boolean;
}) {
  const [platformId, setPlatformId] = useAtom(platformIdAtom);
  const isEditMode = useAtomValue(editModeAtom);
  const platformLabel =
    PLATFORM_OPTIONS.find((platform) => platform.id === platformId)?.label ??
    "";
  if (isCollapsed)
    return (
      <div
        data-component="SidebarSourcePickers"
        className={groupStyles({ isCollapsed })}
      >
        {isEditMode && (
          <div className={rowStyles({ isCollapsed })}>
            <BranchPicker isCollapsed />
          </div>
        )}
        <div className={rowStyles({ isCollapsed })}>
          <MenuTrigger>
            <ActionButton isQuiet aria-label={`Platform: ${platformLabel}`}>
              <CategoryIcon category="platforms" />
            </ActionButton>
            <Menu
              aria-label="Platform"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[platformId]}
              disabledKeys={
                isEditMode
                  ? PLATFORM_OPTIONS.filter((p) => p.id !== platformId).map(
                      (p) => p.id,
                    )
                  : []
              }
              onSelectionChange={(keys) => {
                const [key] = [...keys];
                if (key != null) setPlatformId(String(key));
              }}
            >
              {PLATFORM_OPTIONS.map((platform) => (
                <MenuItem key={platform.id} id={platform.id}>
                  <Text slot="label">{platform.label}</Text>
                </MenuItem>
              ))}
            </Menu>
          </MenuTrigger>
        </div>
        <div className={rowStyles({ isCollapsed })}>
          <CollapsedPresetMenu />
        </div>
      </div>
    );
  return (
    <div
      data-component="SidebarSourcePickers"
      className={groupStyles({ isCollapsed })}
    >
      {isEditMode ? (
        <div className={rowStyles({ isCollapsed })}>
          <BranchPicker isCollapsed={false} />
        </div>
      ) : (
        <span data-component="SidebarVersion" className={versionStyles}>
          {VERSION}
        </span>
      )}
      <div className={rowStyles({ isCollapsed })}>
        <Picker
          size="S"
          aria-label="Platform"
          selectedKey={platformId}
          renderValue={() => (
            <>
              <CategoryIcon category="platforms" />
              <Text>{platformLabel}</Text>
            </>
          )}
          onSelectionChange={(key) => setPlatformId(String(key))}
          isDisabled={isEditMode}
        >
          {PLATFORM_OPTIONS.map((platform) => (
            <PickerItem key={platform.id} id={platform.id}>
              {platform.label}
            </PickerItem>
          ))}
        </Picker>
      </div>
      <div className={rowStyles({ isCollapsed })}>
        <PresetPicker />
      </div>
    </div>
  );
}

function CollapsedPresetMenu() {
  const presets = useAtomValue(presetsDocumentAtom).presets;
  const activeId = useAtomValue(activePresetIdAtom);
  const setActive = useSetAtom(setActivePresetAtom);
  const active = presets.find((preset) => preset.id === activeId);
  const label = active?.name ?? "No preset";
  return (
    <MenuTrigger>
      <ActionButton isQuiet aria-label={`Preset: ${label}`}>
        <CategoryIcon category="presets" />
      </ActionButton>
      <Menu
        aria-label="Preset"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[active?.id ?? NO_PRESET]}
        onSelectionChange={(keys) => {
          const [key] = [...keys];
          setActive(key == null || key === NO_PRESET ? null : String(key));
        }}
      >
        {[
          <MenuItem key={NO_PRESET} id={NO_PRESET}>
            <Text slot="label">No preset</Text>
          </MenuItem>,
          ...presets.map((preset) => (
            <MenuItem key={preset.id} id={preset.id}>
              <Text slot="label">{preset.name}</Text>
            </MenuItem>
          )),
        ]}
      </Menu>
    </MenuTrigger>
  );
}
