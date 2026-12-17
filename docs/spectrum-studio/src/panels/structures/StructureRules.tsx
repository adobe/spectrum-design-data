// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Button,
  PickerItem,
  Text,
  TextField,
} from "@react-spectrum/s2";
import Delete from "@react-spectrum/s2/icons/Delete";
import { useState } from "react";
import { Picker } from "../../components/fields/Picker";
import type { Structure } from "../../features/structures/model";
import {
  describeStructureRule,
  structureEditor,
  structureRuleFacts,
  type StructureEditorData,
  type StructureLocalRule,
} from "../../features/structures/variants";

type Draft = {
  kind: StructureLocalRule["kind"];
  when: number[];
  use?: string;
  reason: string;
};
const EMPTY: Draft = { kind: "use-option", when: [], reason: "" };

/** The Structure's own rules: one plain sentence and reason per rule. */
export function StructureRules({
  structure,
  isReadOnly,
  onChange,
  report,
}: {
  structure: Structure;
  isReadOnly: boolean;
  onChange: (editor: StructureEditorData) => void;
  report: (error: unknown) => void;
}) {
  const editor = structureEditor(structure);
  const rules = editor.rules ?? [];
  const facts = structureRuleFacts(structure);
  const choices = editor.properties.flatMap((property) =>
    property.kind === "variant"
      ? property.options.map((option) => ({
          key: `${property.id}\u0000${option.id}`,
          label: `${property.name}: ${option.name}`,
          use: { propertyId: property.id, optionId: option.id },
        }))
      : [],
  );
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const write = (next: StructureLocalRule[]) => {
    try {
      onChange({ ...editor, rules: next.length ? next : undefined });
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  };
  const use = choices.find((choice) => choice.key === draft.use)?.use;
  const ready =
    draft.when.length > 0 &&
    draft.reason.trim().length > 0 &&
    (draft.kind === "not-allowed" || !!use);
  return (
    <div className="structureEditorFields">
      {!rules.length && <Text>No rules yet.</Text>}
      {rules.map((rule) => (
        <div className="structureCompactRow" key={rule.id}>
          <div>
            <Text>{describeStructureRule(structure, rule)}</Text>
            <br />
            <Text UNSAFE_style={{ opacity: 0.7 }}>Why: {rule.reason}</Text>
          </div>
          {!isReadOnly && (
            <ActionButton
              size="S"
              isQuiet
              aria-label={`Remove rule: ${rule.reason}`}
              onPress={() => write(rules.filter((item) => item !== rule))}
            >
              <Delete />
            </ActionButton>
          )}
        </div>
      ))}
      {!isReadOnly && (
        <>
          <Picker
            size="S"
            label="New rule"
            selectedKey={draft.kind}
            onSelectionChange={(key) =>
              setDraft({
                ...draft,
                kind: key as StructureLocalRule["kind"],
              })
            }
          >
            <PickerItem id="use-option">Use an option when…</PickerItem>
            <PickerItem id="not-allowed">Not allowed</PickerItem>
          </Picker>
          {draft.when.map((index) => (
            <div className="structureCompactRow" key={index}>
              <Text>{facts[index].label}</Text>
              <ActionButton
                size="S"
                isQuiet
                aria-label={`Remove condition: ${facts[index].label}`}
                onPress={() =>
                  setDraft({
                    ...draft,
                    when: draft.when.filter((item) => item !== index),
                  })
                }
              >
                <Delete />
              </ActionButton>
            </div>
          ))}
          <Picker
            size="S"
            label={draft.when.length ? "And when" : "When"}
            selectedKey={null}
            onSelectionChange={(key) =>
              key !== null &&
              setDraft({ ...draft, when: [...draft.when, Number(key)] })
            }
          >
            {facts.flatMap((fact, index) =>
              draft.when.includes(index)
                ? []
                : [
                    <PickerItem id={String(index)} key={index}>
                      {fact.label}
                    </PickerItem>,
                  ],
            )}
          </Picker>
          {draft.kind === "use-option" && (
            <Picker
              size="S"
              label="Use"
              selectedKey={draft.use ?? null}
              onSelectionChange={(key) =>
                setDraft({
                  ...draft,
                  use: key === null ? undefined : String(key),
                })
              }
            >
              {choices.map((choice) => (
                <PickerItem id={choice.key} key={choice.key}>
                  {choice.label}
                </PickerItem>
              ))}
            </Picker>
          )}
          <TextField
            size="S"
            label="Reason"
            value={draft.reason}
            onChange={(reason) => setDraft({ ...draft, reason })}
          />
          <Button
            size="S"
            variant="secondary"
            isDisabled={!ready}
            onPress={() => {
              const rule: StructureLocalRule = {
                id: crypto.randomUUID(),
                kind: draft.kind,
                when: draft.when.map((index) => facts[index].condition),
                ...(draft.kind === "use-option" && use && { use }),
                reason: draft.reason.trim(),
              };
              if (write([...rules, rule])) setDraft(EMPTY);
            }}
          >
            Add rule
          </Button>
        </>
      )}
    </div>
  );
}
