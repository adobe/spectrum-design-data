// Copyright 2026 Adobe. All rights reserved.
import {
  Button,
  ButtonGroup,
  Cell,
  Checkbox,
  CheckboxGroup,
  Column,
  Content,
  Dialog,
  DialogTrigger,
  Heading,
  InlineAlert,
  Picker,
  PickerItem,
  Row,
  TableBody,
  TableHeader,
  TableView,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMemo, useState, type ReactNode } from "react";
import type { ConditionalRule } from "../../features/logic/model";
import type { StyleRow } from "../../features/styles/generation";

const fieldsStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 20,
  minWidth: 0,
});
const noteStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});

export interface StyleRuleDraft {
  ruleId: string;
  outputIds: string[];
}
export interface StyleRuleDialogProps {
  /** Conditional rules that apply to this Style and aren't applied yet. */
  rules: readonly ConditionalRule[];
  trigger: ReactNode;
  outputLabel: (
    output: NonNullable<ConditionalRule["outputs"]>[number],
  ) => string;
  preview: (draft: StyleRuleDraft) => { rows: StyleRow[]; issues: string[] };
  onApply: (draft: StyleRuleDraft) => void;
}

/** Adds an interaction rule to a Style after showing the exact tokens it generates. */
export function StyleRuleDialog({
  rules,
  trigger,
  outputLabel,
  preview,
  onApply,
}: StyleRuleDialogProps) {
  const createDraft = (): StyleRuleDraft => {
    const rule = rules[0];
    return {
      ruleId: rule?.id ?? "",
      outputIds: rule?.outputs?.map((output) => output.id) ?? [],
    };
  };
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<StyleRuleDraft>(createDraft);
  const [applyError, setApplyError] = useState("");
  const rule = rules.find((rule) => rule.id === draft.ruleId);
  const result = useMemo(
    () =>
      isOpen && draft.ruleId && draft.outputIds.length
        ? preview(draft)
        : { rows: [], issues: [] },
    [isOpen, draft, preview],
  );
  return (
    <DialogTrigger
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (open) {
          setDraft(createDraft());
          setApplyError("");
        }
        setIsOpen(open);
      }}
    >
      {trigger}
      <Dialog size="L">
        {({ close }) => (
          <>
            <Heading slot="title">Add interaction rule</Heading>
            <Content>
              <div className={fieldsStyles}>
                <Picker
                  label="Interaction rule"
                  selectedKey={draft.ruleId || null}
                  isDisabled={!rules.length}
                  placeholder="No rules available"
                  onSelectionChange={(key) => {
                    const next = rules.find((rule) => rule.id === key);
                    if (!next) return;
                    setDraft({
                      ruleId: next.id,
                      outputIds: next.outputs?.map((output) => output.id) ?? [],
                    });
                    setApplyError("");
                  }}
                >
                  {rules.map((rule) => (
                    <PickerItem key={rule.id} id={rule.id}>
                      {rule.name}
                    </PickerItem>
                  ))}
                </Picker>
                {!rules.length && (
                  <p className={noteStyles}>
                    Every interaction rule that fits this Style is already
                    applied, or none exist yet. Add one in Logic.
                  </p>
                )}
                {rule && (
                  <CheckboxGroup
                    label="States"
                    value={draft.outputIds}
                    onChange={(outputIds) => {
                      setDraft((current) => ({ ...current, outputIds }));
                      setApplyError("");
                    }}
                  >
                    {(rule.outputs ?? []).map((output) => (
                      <Checkbox key={output.id} value={output.id}>
                        {outputLabel(output)}
                      </Checkbox>
                    ))}
                  </CheckboxGroup>
                )}
                {result.rows.length > 0 && (
                  <TableView
                    aria-label="Generated token preview"
                    density="compact"
                    overflowMode="wrap"
                    styles={style({ maxHeight: 320 })}
                  >
                    <TableHeader>
                      <Column isRowHeader>Name</Column>
                      <Column>Value</Column>
                    </TableHeader>
                    <TableBody>
                      {result.rows.map((row) => (
                        <Row key={row.conceptId} id={row.conceptId}>
                          <Cell>{row.name}</Cell>
                          <Cell>
                            {row.token.$ref
                              ? "Alias"
                              : `${row.value}${row.unit}`}
                          </Cell>
                        </Row>
                      ))}
                    </TableBody>
                  </TableView>
                )}
                {rule &&
                  draft.outputIds.length > 0 &&
                  !result.rows.length &&
                  !result.issues.length && (
                    <p className={noteStyles}>
                      These states generate no tokens for this Style yet.
                    </p>
                  )}
                {(applyError || result.issues.length > 0) && (
                  <InlineAlert variant="negative">
                    <Heading>Check this rule</Heading>
                    <Content>{applyError || result.issues.join(" ")}</Content>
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
                isDisabled={!rule || result.issues.length > 0}
                onPress={() => {
                  try {
                    onApply(draft);
                    close();
                  } catch (failure) {
                    setApplyError(
                      failure instanceof Error
                        ? failure.message
                        : String(failure),
                    );
                  }
                }}
              >
                Apply
              </Button>
            </ButtonGroup>
          </>
        )}
      </Dialog>
    </DialogTrigger>
  );
}
