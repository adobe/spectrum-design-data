// Copyright 2026 Adobe. All rights reserved.
// Exceptions and Not allowed rules for the component editor's left panel,
// under one "Rules" heading like the Structure and Style editors.
import {
  Accordion,
  AccordionItem,
  AccordionItemPanel,
  AccordionItemTitle,
  ActionButton,
  ActionMenu,
  Button,
  ButtonGroup,
  Checkbox,
  CheckboxGroup,
  Content,
  Dialog,
  DialogContainer,
  Heading,
  InlineAlert,
  ListView,
  ListViewItem,
  MenuItem,
  PickerItem,
  Radio,
  RadioGroup,
  Text,
  TextField,
  Tooltip,
  TooltipTrigger,
} from "@react-spectrum/s2";
import Add from "@react-spectrum/s2/icons/Add";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useState } from "react";
import { Picker } from "../../components/fields/Picker";
import {
  isSimpleRule,
  notAllowedRule,
  propertyValues,
  type NotAllowedDraft,
} from "../../features/components/constraints";
import type {
  ComponentEditorData,
  DifferenceTarget,
  NotAllowedRule,
  OptionValue,
  Selection,
} from "../../features/components/editorModel";
import {
  selectionLabel,
  valueLabel,
} from "../../features/components/editorSamples";

const fieldsStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 20,
  minWidth: 0,
});
const listStyles = { height: "auto", maxHeight: "fit-content" } as const;
const sameSelection = (left: Selection, right: Selection) =>
  Object.keys(left).length === Object.keys(right).length &&
  Object.entries(left).every(([id, value]) => right[id] === value);

export interface ComponentRulesProps {
  editor: ComponentEditorData;
  readOnly: boolean;
  selection: Selection;
  target: DifferenceTarget;
  onTarget: (target: DifferenceTarget) => void;
  save: (change: (current: ComponentEditorData) => ComponentEditorData) => void;
}

export function ComponentRules(props: ComponentRulesProps) {
  const { editor, readOnly, selection, target, onTarget, save } = props;
  const [ruleDialog, setRuleDialog] = useState<NotAllowedRule | "new" | null>(
    null,
  );
  const existing = editor.exceptions.find((item) =>
    sameSelection(item.when, selection),
  );
  const addException = () => {
    if (existing) {
      onTarget({ kind: "exception", exceptionId: existing.id });
      return;
    }
    const id = crypto.randomUUID();
    save((current) => ({
      ...current,
      exceptions: [
        ...current.exceptions,
        {
          id,
          name: selectionLabel(current.properties, selection),
          reason: "",
          when: selection,
        },
      ],
    }));
    onTarget({ kind: "exception", exceptionId: id });
  };
  const removeException = (id: string) => {
    save((current) => ({
      ...current,
      exceptions: current.exceptions.filter((item) => item.id !== id),
      differences: current.differences.filter(
        ({ target: own }) => own.kind !== "exception" || own.exceptionId !== id,
      ),
    }));
    if (target.kind === "exception" && target.exceptionId === id)
      onTarget({ kind: "all" });
  };
  const selectedException =
    target.kind === "exception" ? [target.exceptionId] : [];
  return (
    <>
      <Accordion size="S" density="spacious" defaultExpandedKeys={["rules"]}>
        <AccordionItem id="rules">
          <AccordionItemTitle>Rules</AccordionItemTitle>
          <AccordionItemPanel>
            <div className="cedStack">
              <div className="cedRuleHeading">
                <Text>Exceptions</Text>
                {!readOnly && (
                  <TooltipTrigger>
                    <ActionButton
                      size="S"
                      isQuiet
                      aria-label="Add exception for the previewed combination"
                      onPress={addException}
                    >
                      <Add />
                    </ActionButton>
                    <Tooltip>
                      Add exception for the previewed combination
                    </Tooltip>
                  </TooltipTrigger>
                )}
              </div>
              {editor.exceptions.length === 0 ? (
                <Text UNSAFE_className="cedHint">
                  No exceptions. Preview a combination, then add one.
                </Text>
              ) : (
                <ListView
                  aria-label="Exceptions"
                  selectionMode="single"
                  selectionStyle="highlight"
                  selectedKeys={selectedException}
                  onSelectionChange={(keys) => {
                    const [id] = keys === "all" ? [] : [...keys];
                    if (id !== undefined)
                      onTarget({ kind: "exception", exceptionId: String(id) });
                  }}
                  UNSAFE_style={listStyles}
                >
                  {editor.exceptions.map((exception) => (
                    <ListViewItem
                      key={exception.id}
                      id={exception.id}
                      textValue={exception.name}
                    >
                      <Text>{exception.name}</Text>
                      {exception.reason && (
                        <Text slot="description">{exception.reason}</Text>
                      )}
                      {!readOnly && (
                        <ActionMenu
                          aria-label={`${exception.name} actions`}
                          onAction={() => removeException(exception.id)}
                        >
                          <MenuItem id="delete">Delete</MenuItem>
                        </ActionMenu>
                      )}
                    </ListViewItem>
                  ))}
                </ListView>
              )}
              <div className="cedRuleHeading">
                <Text>Not allowed</Text>
                {!readOnly && (
                  <ActionButton
                    size="S"
                    isQuiet
                    aria-label="Add not allowed rule"
                    isDisabled={editor.properties.length < 2}
                    onPress={() => setRuleDialog("new")}
                  >
                    <Add />
                  </ActionButton>
                )}
              </div>
              {editor.notAllowed.length === 0 ? (
                <Text UNSAFE_className="cedHint">
                  Every combination is allowed.
                </Text>
              ) : (
                <ListView aria-label="Not allowed" UNSAFE_style={listStyles}>
                  {editor.notAllowed.map((rule) => {
                    const label = ruleLabel(editor, rule);
                    return (
                      <ListViewItem
                        key={rule.id}
                        id={rule.id}
                        textValue={label}
                      >
                        <Text>{label}</Text>
                        <Text slot="description">
                          {rule.severity === "error" ? "Blocked" : "Advice"}
                        </Text>
                        {!readOnly && (
                          <ActionMenu
                            aria-label={`${label} actions`}
                            disabledKeys={isSimpleRule(rule) ? [] : ["edit"]}
                            onAction={(key) => {
                              if (key === "edit") setRuleDialog(rule);
                              else
                                save((current) => ({
                                  ...current,
                                  notAllowed: current.notAllowed.filter(
                                    (item) => item.id !== rule.id,
                                  ),
                                }));
                            }}
                          >
                            <MenuItem id="edit">Edit</MenuItem>
                            <MenuItem id="delete">Delete</MenuItem>
                          </ActionMenu>
                        )}
                      </ListViewItem>
                    );
                  })}
                </ListView>
              )}
            </div>
          </AccordionItemPanel>
        </AccordionItem>
      </Accordion>
      <DialogContainer onDismiss={() => setRuleDialog(null)}>
        {ruleDialog && (
          <NotAllowedDialog
            editor={editor}
            rule={ruleDialog === "new" ? undefined : ruleDialog}
            onSave={(rule) =>
              save((current) => ({
                ...current,
                notAllowed: current.notAllowed.some(
                  (item) => item.id === rule.id,
                )
                  ? current.notAllowed.map((item) =>
                      item.id === rule.id ? rule : item,
                    )
                  : [...current.notAllowed, rule],
              }))
            }
          />
        )}
      </DialogContainer>
    </>
  );
}

/** Plain-language summary: "When Quiet is On, Size can only be S or M". */
function ruleLabel(editor: ComponentEditorData, rule: NotAllowedRule) {
  if (rule.description) return rule.description;
  const limits = Object.entries(rule.require).map(([id, values]) => {
    const property = editor.properties.find((item) => item.id === id);
    if (!property) return "an unavailable property is limited";
    return `${property.name} can only be ${values
      .map((value) => valueLabel(property, value))
      .join(" or ")}`;
  });
  return `When ${selectionLabel(editor.properties, rule.when)}, ${limits.join(", ")}`;
}

const key = (value: OptionValue) => String(value);

function NotAllowedDialog({
  editor,
  rule,
  onSave,
}: {
  editor: ComponentEditorData;
  rule?: NotAllowedRule;
  onSave: (rule: NotAllowedRule) => void;
}) {
  const { properties } = editor;
  const [draft, setDraft] = useState<NotAllowedDraft>(() => {
    const [whenEntry] = Object.entries(rule?.when ?? {});
    const [requireEntry] = Object.entries(rule?.require ?? {});
    return {
      whenPropertyId: whenEntry?.[0] ?? "",
      whenValue: whenEntry?.[1] ?? "",
      requirePropertyId: requireEntry?.[0] ?? "",
      allowed: requireEntry?.[1] ?? [],
      severity: rule?.severity ?? "error",
      description: rule?.description ?? "",
    };
  });
  const [error, setError] = useState("");
  const update = (patch: Partial<NotAllowedDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setError("");
  };
  const whenProperty = properties.find(
    (item) => item.id === draft.whenPropertyId,
  );
  const limited = properties.find(
    (item) => item.id === draft.requirePropertyId,
  );
  return (
    <Dialog size="M">
      {({ close }) => (
        <>
          <Heading slot="title">
            {rule ? "Edit not allowed rule" : "Add not allowed rule"}
          </Heading>
          <Content>
            <div className={fieldsStyles}>
              <Picker
                label="When"
                placeholder="Choose a property"
                selectedKey={draft.whenPropertyId || null}
                onSelectionChange={(id) => {
                  const property = properties.find((item) => item.id === id);
                  if (property)
                    update({
                      whenPropertyId: property.id,
                      whenValue: propertyValues(property)[0],
                    });
                }}
              >
                {properties.map((property) => (
                  <PickerItem key={property.id} id={property.id}>
                    {property.name}
                  </PickerItem>
                ))}
              </Picker>
              {whenProperty && (
                <Picker
                  label="Is"
                  selectedKey={key(draft.whenValue)}
                  onSelectionChange={(id) => {
                    const value = propertyValues(whenProperty).find(
                      (item) => key(item) === id,
                    );
                    if (value !== undefined) update({ whenValue: value });
                  }}
                >
                  {propertyValues(whenProperty).map((value) => (
                    <PickerItem key={key(value)} id={key(value)}>
                      {valueLabel(whenProperty, value)}
                    </PickerItem>
                  ))}
                </Picker>
              )}
              <Picker
                label="Then limit"
                placeholder="Choose a property"
                selectedKey={draft.requirePropertyId || null}
                onSelectionChange={(id) => {
                  if (typeof id === "string")
                    update({ requirePropertyId: id, allowed: [] });
                }}
              >
                {properties
                  .filter((property) => property.id !== draft.whenPropertyId)
                  .map((property) => (
                    <PickerItem key={property.id} id={property.id}>
                      {property.name}
                    </PickerItem>
                  ))}
              </Picker>
              {limited && (
                <CheckboxGroup
                  label="To only these options"
                  value={draft.allowed.map(key)}
                  onChange={(ids) =>
                    update({
                      allowed: propertyValues(limited).filter((value) =>
                        ids.includes(key(value)),
                      ),
                    })
                  }
                >
                  {propertyValues(limited).map((value) => (
                    <Checkbox key={key(value)} value={key(value)}>
                      {valueLabel(limited, value)}
                    </Checkbox>
                  ))}
                </CheckboxGroup>
              )}
              <RadioGroup
                label="If a combination breaks the rule"
                value={draft.severity}
                onChange={(value) =>
                  update({
                    severity: value === "advisory" ? "advisory" : "error",
                  })
                }
              >
                <Radio value="error">Block it</Radio>
                <Radio value="advisory">Show advice only</Radio>
              </RadioGroup>
              <TextField
                label="Description"
                value={draft.description}
                onChange={(description) => update({ description })}
              />
              {error && (
                <InlineAlert variant="negative">
                  <Heading>Check this rule</Heading>
                  <Content>{error}</Content>
                </InlineAlert>
              )}
            </div>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={close}>
              Cancel
            </Button>
            <Button
              variant="accent"
              onPress={() => {
                try {
                  onSave(
                    notAllowedRule(
                      properties,
                      draft,
                      rule?.id ?? crypto.randomUUID(),
                    ),
                  );
                  close();
                } catch (failure) {
                  setError(
                    failure instanceof Error
                      ? failure.message
                      : String(failure),
                  );
                }
              }}
            >
              {rule ? "Save" : "Add"}
            </Button>
          </ButtonGroup>
        </>
      )}
    </Dialog>
  );
}
