// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Button,
  ComboBox,
  ComboBoxItem,
  DialogTrigger,
  Popover,
  Text,
  TextArea,
  TextField,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Add from "@react-spectrum/s2/icons/Add";
import Delete from "@react-spectrum/s2/icons/Delete";
import Edit from "@react-spectrum/s2/icons/Edit";
import { Dialog } from "react-aria-components";
import { PAGE_BODY_CLASS, PageHeader } from "../../components/PageHeader";
import { useAtomValue, useStore } from "jotai";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  addColorRoleAtom,
  removeColorRoleAtom,
  restoreColorRoleAtom,
  setColorRoleScaleAtom,
  stylesDocumentAtom,
} from "../../features/styles/state";
import type { StyleColorRole } from "../../features/styles/model";
import { editColorRoleTerm } from "../../features/styles/colorRoleEdit";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { editReferencedTaxonomyAtom } from "../../features/taxonomy/editing";
import { ORDERED_CATEGORY_IDS } from "../../features/taxonomy/orderedVocabulary";
import { termLabel } from "../../features/taxonomy/termPresentation";
import { resolvedColorSystemDocumentAtom } from "../../features/color-system/state";
import { ColorScalePicker } from "../../components/color-picker/ColorScalePicker";
import { colorScaleGradient } from "../../components/color-picker/colorScaleGradient";
import { editModeAtom } from "../../state/view/editMode";
import { useNotify } from "../../components/notifications/notificationContext";
import { popoverDialogStyles } from "../../components/popoverLayout";
import "../../views/styles/Styles.css";

const bodyStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 16,
  padding: 16,
  width: "full",
  boxSizing: "border-box",
  minWidth: 0,
});
// Each role is a card like the Modes list items: scale strip, text, actions.
const listStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 12,
});
const itemStyles = style({
  display: "flex",
  alignItems: {
    default: "center",
    isDraft: "start",
  },
  gap: 24,
  padding: 16,
  backgroundColor: "layer-1",
  borderRadius: "xl",
  minWidth: 0,
});
const itemTextStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 0,
  flexGrow: 1,
  minWidth: 0,
});
// Inline edit mode: the card's text becomes its fields.
const itemEditorStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 16,
  flexGrow: 1,
  minWidth: 0,
});
const fieldStyles = style({ width: "full", maxWidth: 480 });

type ColorRoleDraft = {
  roleId: string;
  name: string;
  description: string;
  scaleId: string;
};
// Same font as a Medium S2 Card title.
const itemTitleStyles = style({ font: "title-sm", margin: 0 });
const itemDescriptionStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});
// About 12px, subdued: a quiet note under the title.
const itemSelectionStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});
const itemActionsStyles = style({
  display: "flex",
  alignItems: "center",
  gap: 8,
  flexShrink: 0,
});

/** The Color roles page: Registry roles and the color scale each one uses. No preview, just the list. */
export function ColorRolesView({
  title = "Color roles",
  description,
}: {
  title?: string;
  description?: string;
}) {
  const document = useAtomValue(stylesDocumentAtom),
    taxonomy = useAtomValue(taxonomyDocumentAtom),
    colors = useAtomValue(resolvedColorSystemDocumentAtom),
    editing = useAtomValue(editModeAtom),
    store = useStore(),
    notify = useNotify();
  const terms = useMemo(
    () =>
      new Map(
        taxonomy.terms
          .filter((term) => term.categoryId === ORDERED_CATEGORY_IDS.colorRole)
          .map((term) => [term.id, term]),
      ),
    [taxonomy.terms],
  );
  const scales = useMemo(
    () =>
      new Map(
        colors.scales.map((scale) => [
          scale.id,
          {
            name: termLabel(scale.name),
            gradient: colorScaleGradient(scale, colors.settings.colorOutput),
          },
        ]),
      ),
    [colors.scales, colors.settings.colorOutput],
  );
  const list = useRef<HTMLDivElement>(null);
  const returnRole = useRef<string | null>(null);
  const [draft, setDraft] = useState<ColorRoleDraft | null>(null);
  useEffect(() => {
    if (!editing) setDraft(null);
  }, [editing]);
  // Like the rule builder: after the editor closes, focus goes back to its Edit button.
  useLayoutEffect(() => {
    if (draft || !returnRole.current) return;
    list.current
      ?.querySelector<HTMLElement>(
        `[data-role-id="${CSS.escape(returnRole.current)}"] button`,
      )
      ?.focus();
    returnRole.current = null;
  }, [draft]);
  const finish = () => {
    returnRole.current = draft?.roleId ?? null;
    setDraft(null);
  };
  const save = (role: StyleColorRole) => {
    if (!draft) return;
    const saved = notify.edit(() => {
      if (terms.has(role.roleTermId)) {
        const current = store.get(taxonomyDocumentAtom);
        const next = editColorRoleTerm(current, role.roleTermId, draft);
        if (next !== current) store.set(editReferencedTaxonomyAtom, next);
      }
      if (draft.scaleId !== role.scaleId)
        store.set(setColorRoleScaleAtom, {
          id: role.id,
          scaleId: draft.scaleId,
        });
      return true;
    });
    if (saved) finish();
  };
  const label = (role: StyleColorRole) => {
    const term = terms.get(role.roleTermId);
    return term ? termLabel(term.value) : "Unavailable role";
  };
  const unused = [...terms.values()].filter(
    (term) => !document.colorRoles.some((role) => role.roleTermId === term.id),
  );
  return (
    <div
      className={`colorRolesPage ${PAGE_BODY_CLASS}`}
      data-component="ColorRolesView"
    >
      <PageHeader
        title={title}
        description={description}
        actions={
          editing && (
            <AddColorRole
              terms={unused.map((term) => ({
                id: term.id,
                label: termLabel(term.value),
              }))}
              colors={colors}
              onAdd={(input) =>
                notify.added("colorRole", () =>
                  store.set(addColorRoleAtom, input),
                ) !== undefined
              }
            />
          )
        }
      />
      {document.colorRoles.length ? (
        <div
          ref={list}
          role="list"
          aria-label="Color roles"
          className={`colorRolesList ${listStyles}`}
        >
          {document.colorRoles.map((role) => {
            const name = label(role);
            const term = terms.get(role.roleTermId);
            const roleDraft = draft?.roleId === role.id ? draft : null;
            const isDraft = roleDraft !== null;
            const scale = scales.get(roleDraft?.scaleId ?? role.scaleId);
            const meaning = term?.description;
            return (
              // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- catches Escape bubbling from the inline editor fields
              <div
                key={role.id}
                role="listitem"
                aria-label={name}
                className={itemStyles({ isDraft })}
                data-component="ColorRoleItem"
                data-role-id={role.id}
                onKeyDown={(event) => {
                  if (isDraft && event.key === "Escape") {
                    event.stopPropagation();
                    finish();
                  }
                }}
              >
                <span
                  className="colorRoleSwatch"
                  data-testid="color-role-gradient"
                  style={scale ? { background: scale.gradient } : undefined}
                  aria-hidden="true"
                />
                {roleDraft ? (
                  <div
                    className={itemEditorStyles}
                    role="group"
                    aria-label={`Edit ${name}`}
                  >
                    {term && (
                      <TextField
                        label="Name"
                        value={roleDraft.name}
                        // eslint-disable-next-line jsx-a11y/no-autofocus -- focus follows the user's explicit Edit action
                        autoFocus
                        isRequired
                        styles={fieldStyles}
                        onChange={(value) =>
                          setDraft({ ...roleDraft, name: value })
                        }
                      />
                    )}
                    <ColorScalePicker
                      label="Color scale"
                      labelPosition="top"
                      document={colors}
                      selectedKey={roleDraft.scaleId}
                      onSelectionChange={(scaleId) =>
                        setDraft({ ...roleDraft, scaleId })
                      }
                    />
                    {term && (
                      <TextArea
                        label="Description"
                        description="Shared with this role's Registry term."
                        value={roleDraft.description}
                        styles={fieldStyles}
                        onChange={(value) =>
                          setDraft({ ...roleDraft, description: value })
                        }
                      />
                    )}
                  </div>
                ) : (
                  <div className={itemTextStyles}>
                    <h2 className={itemTitleStyles}>{name}</h2>
                    <p className={itemSelectionStyles}>
                      {scale
                        ? `Current selection: ${scale.name}`
                        : "Current selection: unavailable scale"}
                    </p>
                    {meaning && (
                      <p className={itemDescriptionStyles}>{meaning}</p>
                    )}
                  </div>
                )}
                {editing && roleDraft && (
                  <div className={itemActionsStyles}>
                    <Button
                      size="S"
                      variant="accent"
                      isDisabled={!!term && !roleDraft.name.trim()}
                      onPress={() => save(role)}
                    >
                      Save
                    </Button>
                    <Button
                      size="S"
                      variant="secondary"
                      fillStyle="outline"
                      onPress={finish}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
                {editing && !isDraft && (
                  <div className={itemActionsStyles}>
                    <ActionButton
                      isQuiet
                      aria-label={`Edit ${name}`}
                      isDisabled={draft !== null}
                      onPress={() =>
                        setDraft({
                          roleId: role.id,
                          name: term ? String(term.value) : "",
                          description: term?.description ?? "",
                          scaleId: role.scaleId,
                        })
                      }
                    >
                      <Edit />
                    </ActionButton>
                    <ActionButton
                      isQuiet
                      aria-label={`Delete ${name}`}
                      isDisabled={draft !== null}
                      onPress={() =>
                        notify.remove({
                          kind: "colorRole",
                          noun: name,
                          run: (target) =>
                            target.set(removeColorRoleAtom, role.id),
                          undo: (removed) => {
                            if (removed)
                              store.set(restoreColorRoleAtom, removed);
                          },
                        })
                      }
                    >
                      <Delete />
                    </ActionButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <Text UNSAFE_className="colorRolesEmpty">No color roles</Text>
      )}
    </div>
  );
}

function AddColorRole({
  terms,
  colors,
  onAdd,
}: {
  terms: { id: string; label: string }[];
  colors: Parameters<typeof ColorScalePicker>[0]["document"];
  onAdd: (input: {
    roleTermId?: string;
    name?: string;
    scaleId: string;
  }) => boolean;
}) {
  const [open, setOpen] = useState(false),
    [input, setInput] = useState(""),
    [termId, setTermId] = useState<string | null>(null),
    [scaleId, setScaleId] = useState("");
  const selectedScale = scaleId || colors.scales[0]?.id || "";
  const reset = (next: boolean) => {
    setOpen(next);
    setInput("");
    setTermId(null);
    setScaleId("");
  };
  return (
    <DialogTrigger isOpen={open} onOpenChange={reset}>
      <ActionButton aria-label="Add color role">
        <Add />
        <Text>Add color role</Text>
      </ActionButton>
      <Popover padding="none" size="S">
        <Dialog
          aria-label="Add color role"
          className={`${popoverDialogStyles} ${bodyStyles}`}
        >
          <form
            className="stylesFields"
            onSubmit={(event) => {
              event.preventDefault();
              const chosen = terms.find(
                (term) => term.id === termId && term.label === input,
              );
              if (
                onAdd(
                  chosen
                    ? { roleTermId: chosen.id, scaleId: selectedScale }
                    : { name: input, scaleId: selectedScale },
                )
              )
                reset(false);
            }}
          >
            <ComboBox
              label="Role"
              inputValue={input}
              selectedKey={termId}
              defaultItems={terms}
              allowsCustomValue
              isRequired
              styles={style({ width: "full", minWidth: 0 })}
              onInputChange={setInput}
              onSelectionChange={(id) =>
                setTermId(typeof id === "string" ? id : null)
              }
            >
              {(term) => (
                <ComboBoxItem id={term.id} textValue={term.label}>
                  {term.label}
                </ComboBoxItem>
              )}
            </ComboBox>
            <ColorScalePicker
              label="Color scale"
              labelPosition="top"
              document={colors}
              selectedKey={selectedScale}
              onSelectionChange={setScaleId}
            />
            <Button type="submit" variant="primary">
              Add color role
            </Button>
          </form>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
