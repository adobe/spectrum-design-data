// Copyright 2026 Adobe. All rights reserved.
// Property edits for the component editor, in the shape DesignProperties
// expects. Removing a property or option also removes everything that names
// it: differences, exceptions, not-allowed rules and structure and Style
// `follow` maps, so no stored reference is left pointing at nothing.
import type { VariantOption } from "../option-groups/model";
import type {
  ComponentEditorData,
  ComponentLayer,
  NotAllowedRule,
  OptionValue,
  Selection,
  StructureSetting,
} from "./editorModel";

type Matches = (propertyId: string, value?: OptionValue) => boolean;

const names = (when: Selection, matches: Matches) =>
  Object.entries(when).some(([id, value]) => matches(id, value));

function mapSettings(
  layers: readonly ComponentLayer[],
  change: (setting: StructureSetting) => StructureSetting | undefined,
): ComponentLayer[] {
  return layers.map((layer) => {
    if (layer.kind === "layout")
      return { ...layer, children: mapSettings(layer.children, change) };
    if (layer.kind !== "structureReference") return layer;
    const settings: Record<string, StructureSetting> = {};
    for (const [id, setting] of Object.entries(layer.settings)) {
      const next = change(setting);
      if (next) settings[id] = next;
    }
    return { ...layer, settings };
  });
}

/** Drops every stored reference to a property, or to one of its values. */
function withoutReferences(
  editor: ComponentEditorData,
  matches: Matches,
  propertyId: string,
  value?: OptionValue,
): ComponentEditorData {
  const exceptions = editor.exceptions.filter(
    (exception) => !names(exception.when, matches),
  );
  const kept = new Set(exceptions.map((exception) => exception.id));
  const notAllowed = editor.notAllowed.flatMap((rule): NotAllowedRule[] => {
    if (names(rule.when, matches)) return [];
    if (!(propertyId in rule.require)) return [rule];
    const values =
      value === undefined
        ? []
        : rule.require[propertyId].filter((item) => item !== value);
    if (!values.length) return [];
    return [{ ...rule, require: { ...rule.require, [propertyId]: values } }];
  });
  const followChange = (setting: StructureSetting) => {
    if (setting.mode !== "follow" || setting.propertyId !== propertyId)
      return setting;
    if (value === undefined) return undefined;
    const map = { ...setting.map };
    delete map[String(value)];
    return { ...setting, map };
  };
  return {
    ...editor,
    layers: mapSettings(editor.layers, followChange),
    ...(editor.styles && {
      styles: editor.styles.map((link) => {
        const settings: typeof link.settings = {};
        for (const [id, setting] of Object.entries(link.settings)) {
          const next = followChange(setting);
          if (next) settings[id] = next as typeof setting;
        }
        return { ...link, settings };
      }),
    }),
    differences: editor.differences.filter(({ target }) =>
      target.kind === "option"
        ? !matches(target.propertyId, target.value)
        : target.kind !== "exception" || kept.has(target.exceptionId),
    ),
    exceptions,
    notAllowed,
  };
}

export function removeProperty(
  editor: ComponentEditorData,
  propertyId: string,
): ComponentEditorData {
  if (!editor.properties.some((item) => item.id === propertyId))
    throw new Error("The property is unavailable.");
  const next = withoutReferences(editor, (id) => id === propertyId, propertyId);
  return {
    ...next,
    properties: editor.properties.filter((item) => item.id !== propertyId),
  };
}

export function removeBooleanProperty(
  editor: ComponentEditorData,
  propertyId: string,
): ComponentEditorData {
  if (
    !editor.properties.some(
      (item) => item.id === propertyId && item.kind === "boolean",
    )
  )
    throw new Error("The boolean property is unavailable.");
  return removeProperty(editor, propertyId);
}

function variant(editor: ComponentEditorData, propertyId: string) {
  const property = editor.properties.find((item) => item.id === propertyId);
  if (!property || property.kind !== "variant")
    throw new Error("The variant property is unavailable.");
  return property;
}

export function removeVariantOption(
  editor: ComponentEditorData,
  propertyId: string,
  optionId: string,
): ComponentEditorData {
  const property = variant(editor, propertyId);
  if (property.defaultOptionId === optionId)
    throw new Error("The default option cannot be deleted.");
  if (!property.options.some((option) => option.id === optionId))
    throw new Error("The variant option is unavailable.");
  const next = withoutReferences(
    editor,
    (id, value) => id === propertyId && value === optionId,
    propertyId,
    optionId,
  );
  return {
    ...next,
    properties: editor.properties.map((item) =>
      item.id === propertyId
        ? {
            ...property,
            options: property.options.filter(
              (option) => option.id !== optionId,
            ),
          }
        : item,
    ),
  };
}

/** Differences target options by id, so a new default changes no drawing. */
export function makeVariantOptionDefault(
  editor: ComponentEditorData,
  propertyId: string,
  optionId: string,
): ComponentEditorData {
  const property = variant(editor, propertyId);
  if (!property.options.some((option) => option.id === optionId))
    throw new Error("The selected variant option is unavailable.");
  return {
    ...editor,
    properties: editor.properties.map((item) =>
      item.id === propertyId
        ? { ...property, defaultOptionId: optionId }
        : item,
    ),
  };
}

/** Adds the option and copies the source option's own differences. */
export function duplicateVariantOption(
  editor: ComponentEditorData,
  propertyId: string,
  sourceId: string,
  option: VariantOption,
  newId: () => string = () => crypto.randomUUID(),
): ComponentEditorData {
  const property = variant(editor, propertyId);
  if (!property.options.some((item) => item.id === sourceId))
    throw new Error("The selected variant option is unavailable.");
  if (property.options.some((item) => item.id === option.id))
    throw new Error("The new option needs its own identity.");
  const copies = editor.differences
    .filter(
      ({ target }) =>
        target.kind === "option" &&
        target.propertyId === propertyId &&
        target.value === sourceId,
    )
    .map((difference) => ({
      ...structuredClone(difference),
      id: newId(),
      target: { kind: "option" as const, propertyId, value: option.id },
    }));
  return {
    ...editor,
    properties: editor.properties.map((item) =>
      item.id === propertyId
        ? { ...property, options: [...property.options, { ...option }] }
        : item,
    ),
    differences: [...editor.differences, ...copies],
  };
}

export const componentPropertyOperations = {
  removeProperty,
  removeBooleanProperty,
  removeVariantOption,
  makeVariantOptionDefault,
  duplicateVariantOption: (
    editor: ComponentEditorData,
    propertyId: string,
    sourceId: string,
    option: VariantOption,
  ) => duplicateVariantOption(editor, propertyId, sourceId, option),
};
