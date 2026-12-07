// Copyright 2026 Adobe. All rights reserved.
import { ActionButton } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Delete from "@react-spectrum/s2/icons/Delete";
import OpenIn from "@react-spectrum/s2/icons/OpenIn";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useNotify } from "./notifications/notificationContext";
import { EditOnly } from "./editable";
import { MODE_ICONS } from "../features/modes/icons";
import { modeSetsAtom } from "../features/modes/documentState";
import {
  DEFAULT_PRESET_ID,
  presetDefaultModeId,
  supportedModes,
  type Preset,
} from "../features/modes/presets";
import {
  SIZE_OPTIONS,
  removePresetAtom,
  restorePresetAtom,
} from "../features/modes/presetState";
import { editingPresetIdAtom } from "../state/view/presetsView";

const cardStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 20,
  padding: 24,
  backgroundColor: "layer-1",
  borderRadius: "xl",
});
const headerStyles = style({
  display: "flex",
  alignItems: "start",
  justifyContent: "space-between",
  gap: 16,
});
const headingGroupStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 4,
  minWidth: 0,
});
const titleStyles = style({
  font: "title-lg",
  margin: 0,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
const descriptionStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});
const actionsStyles = style({
  display: "flex",
  alignItems: "center",
  gap: 8,
  flexShrink: 0,
});
const tableStyles = style({
  display: "grid",
  gridTemplateColumns: "minmax(160px, 0.8fr) minmax(0, 1fr)",
  columnGap: 24,
  rowGap: 12,
});
const rowStyles = style({ display: "contents" });
const columnHeaderStyles = style({ font: "detail", color: "neutral-subdued" });
const labelCellStyles = style({ font: "title-sm", minWidth: 0 });
const valueCellStyles = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  columnGap: 16,
  rowGap: 4,
  font: "body-sm",
  color: "neutral-subdued",
  minWidth: 0,
});
const modeStyles = style({
  display: "flex",
  alignItems: "center",
  gap: 4,
  color: "neutral",
});
const metaStyles = style({ color: "neutral-subdued" });

export function PresetCard({
  preset,
  index,
}: {
  preset: Preset;
  index: number;
}) {
  const modeSets = useAtomValue(modeSetsAtom);
  const setEditing = useSetAtom(editingPresetIdAtom);
  const store = useStore();
  const notify = useNotify();
  const sizeLabel =
    SIZE_OPTIONS.find((size) => size.id === preset.sizeTermId)?.label ??
    "Unknown";

  function deletePreset() {
    notify.remove({
      kind: "preset",
      noun: preset.name,
      run: (currentStore) => {
        currentStore.set(removePresetAtom, preset.id);
        return { preset, index };
      },
      undo: (removed) => store.set(restorePresetAtom, removed),
    });
  }

  return (
    <article data-component="PresetCard" className={cardStyles}>
      <header className={headerStyles}>
        <div className={headingGroupStyles}>
          <h3 className={titleStyles}>{preset.name}</h3>
          {preset.description && (
            <p className={descriptionStyles}>{preset.description}</p>
          )}
        </div>
        <div className={actionsStyles}>
          <ActionButton
            isQuiet
            aria-label={`Open preset ${preset.name}`}
            onPress={() => setEditing(preset.id)}
          >
            <OpenIn />
          </ActionButton>
          {preset.id !== DEFAULT_PRESET_ID && (
            <EditOnly>
              <ActionButton
                isQuiet
                aria-label={`Delete preset ${preset.name}`}
                onPress={deletePreset}
              >
                <Delete />
              </ActionButton>
            </EditOnly>
          )}
        </div>
      </header>
      <div
        className={tableStyles}
        role="table"
        aria-label={`${preset.name} settings`}
      >
        <div className={rowStyles} role="row">
          <span className={columnHeaderStyles} role="columnheader">
            Setting
          </span>
          <span className={columnHeaderStyles} role="columnheader">
            Supported modes
          </span>
        </div>
        <div className={rowStyles} role="row">
          <span className={labelCellStyles} role="rowheader">
            Component size
          </span>
          <span className={valueCellStyles} role="cell">
            <span className={modeStyles}>{sizeLabel}</span>
          </span>
        </div>
        {modeSets.map((modeSet) => {
          const excluded = preset.excludedModeSetIds.includes(modeSet.id);
          const defaultId = presetDefaultModeId(preset, modeSet);
          const setIcon =
            modeSet.iconId && modeSet.iconId !== "none"
              ? MODE_ICONS[modeSet.iconId]
              : null;
          return (
            <div key={modeSet.id} className={rowStyles} role="row">
              <span className={labelCellStyles} role="rowheader">
                {modeSet.name}
              </span>
              <span className={valueCellStyles} role="cell">
                {excluded ? (
                  <span>Not included</span>
                ) : (
                  supportedModes(preset, modeSet).map((mode) => (
                    <span key={mode.id} className={modeStyles}>
                      <span aria-hidden="true">
                        {setIcon ?? MODE_ICONS[mode.iconId]}
                      </span>
                      {mode.name}
                      {mode.id === defaultId && (
                        <span className={metaStyles}> (default)</span>
                      )}
                    </span>
                  ))
                )}
              </span>
            </div>
          );
        })}
      </div>
    </article>
  );
}
