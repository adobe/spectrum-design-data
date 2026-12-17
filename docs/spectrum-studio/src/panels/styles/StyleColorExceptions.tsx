// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Text,
} from "@react-spectrum/s2";
import Add from "@react-spectrum/s2/icons/Add";
import Delete from "@react-spectrum/s2/icons/Delete";
import { SideLabelRow } from "../../components/fields/SideLabelRow";
import { TokenComboBox } from "../../components/fields/TokenComboBox";
import type { ModeSet } from "../../features/modes/model";
import type { StyleColor } from "../../features/styles/model";
import {
  describeColorExceptions,
  scaleIndexTerms,
} from "../../features/styles/variants";
import type { TaxonomyDocument } from "../../features/taxonomy/model";

type FamilyValues = NonNullable<
  NonNullable<
    Extract<StyleColor, { kind: "families" }>["indexModes"]
  >["familyValues"]
>;

/**
 * A Style option's color exceptions ("Yellow uses step 400 in Light, 600 in
 * Dark"), shown as rules. Each exception replaces the option's per-mode steps
 * for one color.
 */
export function StyleColorExceptions({
  color,
  optionLabel,
  families,
  modeSets,
  taxonomy,
  isReadOnly,
  onChange,
}: {
  color: StyleColor | undefined;
  optionLabel: string;
  families: readonly { id: string; name: string }[];
  modeSets: readonly ModeSet[];
  taxonomy: TaxonomyDocument;
  isReadOnly: boolean;
  onChange: (color: StyleColor) => void;
}) {
  if (color?.kind !== "families" || color.familyIds.length < 2)
    return <Text>No rules. Rules apply when a Style has several colors.</Text>;
  const indexModes = color.indexModes;
  if (!indexModes)
    return (
      <Text>
        No rules. Give {optionLabel} mode-specific steps to add a color
        exception.
      </Text>
    );
  const modes =
    modeSets.find((axis) => axis.id === indexModes.modeSetId)?.modes ?? [];
  const indices = scaleIndexTerms(taxonomy);
  const name = (id: string) =>
    families.find((family) => family.id === id)?.name ?? "A removed color";
  const write = (familyValues: FamilyValues | undefined) => {
    const next = { ...indexModes };
    if (familyValues && Object.keys(familyValues).length)
      next.familyValues = familyValues;
    else delete next.familyValues;
    onChange({ ...color, indexModes: next });
  };
  const missing = color.familyIds.filter(
    (id) => !indexModes.familyValues?.[id],
  );
  return (
    <div className="structureEditorFields">
      <Text UNSAFE_style={{ opacity: 0.7 }}>For {optionLabel}</Text>
      {describeColorExceptions(color, families, modes).map(
        ({ familyId, text }) => (
          <div
            key={familyId}
            className="structureEditorFields"
            role="group"
            aria-label={text}
          >
            <div className="structureCompactRow">
              <Text>{text}</Text>
              {!isReadOnly && (
                <ActionButton
                  isQuiet
                  size="S"
                  aria-label={`Remove ${name(familyId)} exception`}
                  onPress={() => {
                    const rest = { ...indexModes.familyValues };
                    delete rest[familyId];
                    write(rest);
                  }}
                >
                  <Delete />
                </ActionButton>
              )}
            </div>
            {modes.map((mode) => {
              const step =
                indexModes.familyValues?.[familyId]?.[mode.id] ??
                indexModes.values[mode.id] ??
                color.scaleIndex;
              const label = `${name(familyId)} ${mode.name}`;
              return (
                <SideLabelRow
                  key={mode.id}
                  label={mode.name}
                  size="S"
                  labelWidth="auto"
                >
                  {() => (
                    <TokenComboBox
                      size="S"
                      ariaLabel={label}
                      options={indices.map((term) => ({
                        id: term.id,
                        kind: "preset" as const,
                        name: String(term.value),
                        displayValue: String(term.value),
                      }))}
                      selectedKey={
                        indices.find((term) => term.value === step)?.id ??
                        `unregistered-scale-index:${step}`
                      }
                      isRequired
                      isDisabled={isReadOnly}
                      error={
                        indices.some((term) => term.value === step)
                          ? undefined
                          : `Scale index ${step} is not registered. Choose a registered scale index.`
                      }
                      onChange={(id) => {
                        const term = indices.find((term) => term.id === id);
                        if (!term)
                          throw new Error("Choose a registered scale index.");
                        write({
                          ...indexModes.familyValues,
                          [familyId]: {
                            ...indexModes.familyValues?.[familyId],
                            [mode.id]: term.value,
                          },
                        });
                      }}
                    />
                  )}
                </SideLabelRow>
              );
            })}
          </div>
        ),
      )}
      {!isReadOnly && missing.length > 0 && (
        <MenuTrigger>
          <ActionButton size="S" isQuiet>
            <Add />
            <Text>Add color exception</Text>
          </ActionButton>
          <Menu
            aria-label="Colors with different steps"
            onAction={(id) => {
              if (typeof id === "string")
                write({
                  ...indexModes.familyValues,
                  [id]: { ...indexModes.values },
                });
            }}
          >
            {missing.map((id) => (
              <MenuItem key={id} id={id}>
                {name(id)}
              </MenuItem>
            ))}
          </Menu>
        </MenuTrigger>
      )}
    </div>
  );
}
