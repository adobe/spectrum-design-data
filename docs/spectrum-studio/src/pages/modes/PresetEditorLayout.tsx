// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  AlertDialog,
  Button,
  ButtonGroup,
  Content,
  DialogContainer,
  Heading,
  InlineAlert,
  PickerItem,
  Switch,
  Text,
  TextArea,
  TextField,
} from "@react-spectrum/s2";
import { css, style } from "@react-spectrum/s2/style" with { type: "macro" };
import ChevronLeft from "@react-spectrum/s2/icons/ChevronLeft";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useState } from "react";
import { Picker } from "../../components/fields/Picker";
import { useIsReadOnly } from "../../components/editable";
import { useNotify } from "../../components/notifications/notificationContext";
import { authoringSnapshotAtom } from "../../features/edit-session/state";
import { MODE_ICONS } from "../../features/modes/icons";
import type { ModeSet } from "../../features/modes/model";
import { modeSetsAtom } from "../../features/modes/documentState";
import { presetsDocumentAtom } from "../../features/modes/presetDocumentState";
import { presetExportZip } from "../../features/modes/presetExport";
import {
  DEFAULT_PRESET,
  DEFAULT_PRESET_ID,
  presetDefaultModeId,
  presetDiagnostics,
  presetSizing,
  supportedModes,
  type Preset,
} from "../../features/modes/presets";
import {
  SIZE_OPTIONS,
  addPresetAtom,
  presetSizeReferenceAtom,
  presetSizeStepsAtom,
  removePresetAtom,
  restorePresetAtom,
  updatePresetAtom,
} from "../../features/modes/presetState";
import {
  editingPresetIdAtom,
  NEW_PRESET_ID,
} from "../../state/view/presetsView";

const pageStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 20,
  height: "full",
  minHeight: 0,
  overflow: "auto",
  padding: 24,
});
const headerStyles = style({
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 12,
});
const titleStyles = style({ font: "heading-lg", margin: 0, flexGrow: 1 });
const editorContainerStyles = css("container: preset-editor / inline-size;");
const columnsStyles = style({
  display: "grid",
  gridTemplateColumns: {
    default: "minmax(300px, 0.8fr) minmax(0, 1.5fr)",
    "@container preset-editor (width < 900px)": "minmax(0, 1fr)",
  },
  alignItems: "start",
  gap: 24,
});
const leftStyles = style({ display: "flex", flexDirection: "column", gap: 16 });
const panelStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 16,
  padding: 16,
  borderRadius: "xl",
  backgroundColor: "layer-1",
  minWidth: 0,
});
const sectionHeadingStyles = style({ font: "title-sm", margin: 0 });
const largeHeadingStyles = style({ font: "title-lg", margin: 0 });
const subduedStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});
const sizeTableStyles = style({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto auto",
  columnGap: 16,
  alignItems: "center",
});
const sizeHeaderStyles = style({
  font: "detail",
  color: "neutral-subdued",
  paddingBlock: 8,
});
const sizeCellStyles = style({
  font: {
    default: "body-sm",
    isSelected: "title-sm",
  },
  borderBlockStartWidth: 1,
  borderBlockStartStyle: "solid",
  borderBlockStartColor: "border",
  paddingBlock: 8,
});
const modeSetCardStyles = style({
  display: "grid",
  gridTemplateColumns: {
    default: "minmax(200px, 0.8fr) minmax(0, 1fr)",
    "@container preset-editor (width < 700px)": "minmax(0, 1fr)",
  },
  gap: 16,
  padding: 12,
  borderRadius: "lg",
  backgroundColor: "layer-2",
});
const modeSetSettingsStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 12,
  minWidth: 0,
});
const modeTableStyles = style({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 120px",
  alignItems: "center",
  alignSelf: "start",
});
const modeTableHeaderStyles = style({
  font: "detail",
  color: "neutral-subdued",
  paddingBlock: 8,
});
const rowStyles = style({ display: "contents" });
const modeLabelStyles = style({
  display: "flex",
  alignItems: "center",
  gap: 8,
  borderBlockStartWidth: 1,
  borderBlockStartStyle: "solid",
  borderBlockStartColor: "border",
  paddingBlock: 8,
  minWidth: 0,
});
const switchCellStyles = style({
  display: "flex",
  justifyContent: "center",
  borderBlockStartWidth: 1,
  borderBlockStartStyle: "solid",
  borderBlockStartColor: "border",
  paddingBlock: 8,
});

function download(data: Uint8Array, name: string) {
  const url = URL.createObjectURL(
    new Blob([data as BlobPart], { type: "application/zip" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Every mode checked is stored as "no restriction" so new modes stay supported. */
function withSupported(preset: Preset, modeSet: ModeSet, ids: string[]) {
  const { [modeSet.id]: _previous, ...rest } = preset.supportedModeIds;
  return {
    ...preset,
    supportedModeIds:
      ids.length === modeSet.modes.length
        ? rest
        : { ...rest, [modeSet.id]: ids },
  };
}

function ModeSetSettings({
  draft,
  modeSet,
  isReadOnly,
  setDraft,
}: {
  draft: Preset;
  modeSet: ModeSet;
  isReadOnly: boolean;
  setDraft: (preset: Preset) => void;
}) {
  const included = !draft.excludedModeSetIds.includes(modeSet.id);
  const available = supportedModes(draft, modeSet);
  const supported = available.map((mode) => mode.id);
  const setIcon =
    modeSet.iconId && modeSet.iconId !== "none"
      ? MODE_ICONS[modeSet.iconId]
      : null;
  return (
    <section
      className={modeSetCardStyles}
      data-component="PresetModeSetCard"
      aria-label={modeSet.name}
    >
      <div className={modeSetSettingsStyles}>
        <h4 className={sectionHeadingStyles}>{modeSet.name}</h4>
        <Switch
          isSelected={included}
          isDisabled={isReadOnly}
          onChange={(selected) =>
            setDraft({
              ...draft,
              excludedModeSetIds: selected
                ? draft.excludedModeSetIds.filter((id) => id !== modeSet.id)
                : [...draft.excludedModeSetIds, modeSet.id],
            })
          }
        >
          Include in this preset
        </Switch>
        {included ? (
          <Picker
            label="Default mode"
            isDisabled={isReadOnly || available.length === 0}
            selectedKey={presetDefaultModeId(draft, modeSet)}
            onSelectionChange={(key) =>
              key != null &&
              setDraft({
                ...draft,
                defaultModeIds: {
                  ...draft.defaultModeIds,
                  [modeSet.id]: String(key),
                },
              })
            }
          >
            {available.map((mode) => (
              <PickerItem key={mode.id} id={mode.id}>
                {mode.name}
              </PickerItem>
            ))}
          </Picker>
        ) : (
          <p className={subduedStyles}>
            Products using this preset always use{" "}
            {modeSet.modes.find((mode) => mode.id === modeSet.defaultModeId)
              ?.name ?? "the default mode"}
            .
          </p>
        )}
      </div>
      {included && (
        <div
          className={modeTableStyles}
          role="table"
          aria-label={`${modeSet.name} supported modes`}
        >
          <span className={modeTableHeaderStyles} role="columnheader">
            Mode
          </span>
          <span className={modeTableHeaderStyles} role="columnheader">
            Supported
          </span>
          {modeSet.modes.map((mode) => (
            <div key={mode.id} className={rowStyles} role="row">
              <span className={modeLabelStyles} role="rowheader">
                <span aria-hidden="true">
                  {setIcon ?? MODE_ICONS[mode.iconId]}
                </span>
                {mode.name}
              </span>
              <span className={switchCellStyles} role="cell">
                <Switch
                  size="S"
                  aria-label={`Support ${mode.name}`}
                  isSelected={supported.includes(mode.id)}
                  isDisabled={isReadOnly}
                  onChange={(selected) =>
                    setDraft(
                      withSupported(
                        draft,
                        modeSet,
                        selected
                          ? modeSet.modes
                              .map((item) => item.id)
                              .filter(
                                (id) =>
                                  id === mode.id || supported.includes(id),
                              )
                          : supported.filter((id) => id !== mode.id),
                      ),
                    )
                  }
                />
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function PresetEditorLayout({ presetId }: { presetId: string }) {
  const notify = useNotify();
  const store = useStore();
  const isReadOnly = useIsReadOnly();
  const setEditing = useSetAtom(editingPresetIdAtom);
  const presets = useAtomValue(presetsDocumentAtom).presets;
  const modeSets = useAtomValue(modeSetsAtom);
  const steps = useAtomValue(presetSizeStepsAtom);
  const reference = useAtomValue(presetSizeReferenceAtom);
  const addPreset = useSetAtom(addPresetAtom);
  const updatePreset = useSetAtom(updatePresetAtom);
  const stored = presets.find((preset) => preset.id === presetId);
  const isNew = presetId === NEW_PRESET_ID;
  const [draft, setDraft] = useState<Preset | null>(() =>
    isNew
      ? { ...structuredClone(DEFAULT_PRESET), id: NEW_PRESET_ID, name: "" }
      : stored
        ? structuredClone(stored)
        : null,
  );
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false);

  if (!draft)
    return (
      <div className="pageMainContent" data-component="PresetEditorLayout">
        <div className={pageStyles}>
          <Button variant="secondary" onPress={() => setEditing(null)}>
            Back to Presets
          </Button>
          <Text>This preset no longer exists.</Text>
        </div>
      </div>
    );

  const close = () => setEditing(null);
  const isDirty = isNew || JSON.stringify(draft) !== JSON.stringify(stored);
  const requestClose = () => {
    if (isDirty && !isReadOnly) setDiscardPromptOpen(true);
    else close();
  };
  const save = () => {
    const name = draft.name.trim();
    if (!name) return notify.error("Give the preset a name before saving.");
    const next = { ...draft, name };
    if (isNew) {
      const added = notify.added("preset", () => {
        const id = addPreset(name);
        updatePreset(id, () => ({ ...next, id }));
        return true;
      });
      if (!added) return;
    } else updatePreset(presetId, () => next);
    close();
  };
  const remove = () => {
    if (isNew) return close();
    const preset = stored ?? draft;
    const index = presets.findIndex((item) => item.id === presetId);
    notify.remove({
      kind: "preset",
      noun: preset.name,
      run: (currentStore) => {
        currentStore.set(removePresetAtom, presetId);
        return { preset, index };
      },
      undo: (removed) => store.set(restorePresetAtom, removed),
    });
    close();
  };
  const sizing = presetSizing(steps, draft.sizeTermId);
  const notes = presetDiagnostics(
    { schemaVersion: 1, presets: [draft] },
    modeSets,
    SIZE_OPTIONS.map((size) => size.id),
  );

  return (
    <div className="pageMainContent" data-component="PresetEditorLayout">
      <div className={`${pageStyles} ${editorContainerStyles}`}>
        <header className={headerStyles}>
          <ActionButton onPress={requestClose}>
            <ChevronLeft />
            <Text>Back to Presets</Text>
          </ActionButton>
          <h2 className={titleStyles}>{draft.name || "New preset"}</h2>
          <ButtonGroup>
            {!isNew && (
              <Button
                variant="secondary"
                isDisabled={isDirty}
                onPress={() =>
                  download(
                    presetExportZip(
                      store.get(authoringSnapshotAtom),
                      draft,
                      sizing.sizing,
                    ),
                    `${draft.id}.zip`,
                  )
                }
              >
                Export
              </Button>
            )}
            {!isReadOnly && (
              <>
                <Button variant="secondary" onPress={requestClose}>
                  Cancel
                </Button>
                <Button variant="accent" onPress={save}>
                  {isNew ? "Add preset" : "Save changes"}
                </Button>
                {!isNew && draft.id !== DEFAULT_PRESET_ID && (
                  <Button variant="negative" onPress={remove}>
                    Delete preset
                  </Button>
                )}
              </>
            )}
          </ButtonGroup>
        </header>
        <div className={columnsStyles}>
          <div className={leftStyles}>
            <section className={panelStyles} aria-label="Preset details">
              <TextField
                label="Name"
                isRequired
                isReadOnly={isReadOnly}
                value={draft.name}
                onChange={(name) => setDraft({ ...draft, name })}
              />
              <TextArea
                label="Description"
                isReadOnly={isReadOnly}
                value={draft.description ?? ""}
                onChange={(description) => {
                  const { description: _previous, ...rest } = draft;
                  setDraft(description ? { ...rest, description } : rest);
                }}
              />
            </section>
            <section className={panelStyles} aria-label="Component size">
              <h3 className={sectionHeadingStyles}>Component size</h3>
              <Picker
                label="Default component size"
                isDisabled={isReadOnly}
                selectedKey={draft.sizeTermId}
                onSelectionChange={(key) =>
                  key != null && setDraft({ ...draft, sizeTermId: String(key) })
                }
              >
                {SIZE_OPTIONS.map((size) => (
                  <PickerItem key={size.id} id={size.id}>
                    {size.label}
                  </PickerItem>
                ))}
              </Picker>
              {steps.length ? (
                <>
                  <p className={subduedStyles}>
                    Sizes come from the {reference?.name} structure.
                  </p>
                  <div
                    className={sizeTableStyles}
                    role="table"
                    aria-label="Component sizes"
                  >
                    <span className={sizeHeaderStyles} role="columnheader">
                      Size
                    </span>
                    <span className={sizeHeaderStyles} role="columnheader">
                      Minimum height
                    </span>
                    <span className={sizeHeaderStyles} role="columnheader">
                      Font size
                    </span>
                    {steps.map((step) => {
                      const isSelected = step.termId === draft.sizeTermId;
                      return (
                        <div key={step.termId} className={rowStyles} role="row">
                          <span
                            className={sizeCellStyles({ isSelected })}
                            role="rowheader"
                          >
                            {step.label}
                          </span>
                          <span
                            className={sizeCellStyles({ isSelected })}
                            role="cell"
                          >
                            {step.minHeight ?? "—"}
                          </span>
                          <span
                            className={sizeCellStyles({ isSelected })}
                            role="cell"
                          >
                            {step.fontSize ?? "—"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className={subduedStyles}>
                  No size steps yet. An admin can choose a size reference
                  structure in Component size settings (the gear button on the
                  Presets page).
                </p>
              )}
              {sizing.diagnostics.length > 0 && (
                <InlineAlert variant="notice">
                  <Heading>Size not fully available</Heading>
                  <Content>
                    {[...new Set(sizing.diagnostics)].join(" ")}
                  </Content>
                </InlineAlert>
              )}
            </section>
            {notes.length > 0 && (
              <InlineAlert variant="notice">
                <Heading>Check this preset</Heading>
                <Content>{notes.join(" ")}</Content>
              </InlineAlert>
            )}
          </div>
          <section className={panelStyles} aria-label="Mode sets">
            <h3 className={largeHeadingStyles}>Mode sets</h3>
            {modeSets.map((modeSet) => (
              <ModeSetSettings
                key={modeSet.id}
                draft={draft}
                modeSet={modeSet}
                isReadOnly={isReadOnly}
                setDraft={setDraft}
              />
            ))}
          </section>
        </div>
      </div>
      <DialogContainer onDismiss={() => setDiscardPromptOpen(false)}>
        {discardPromptOpen && (
          <AlertDialog
            variant="destructive"
            title="Discard changes"
            primaryActionLabel="Discard"
            cancelLabel="Keep editing"
            onPrimaryAction={() => {
              setDiscardPromptOpen(false);
              close();
            }}
          >
            Your unsaved changes will be lost.
          </AlertDialog>
        )}
      </DialogContainer>
    </div>
  );
}
