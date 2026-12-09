// Copyright 2026 Adobe. All rights reserved.
import actionButton from "../../../../../packages/design-data/components/action-button.json";
import recipe from "../../../../../packages/design-data/visuals/action-button.json";
import workflowIcons from "../../../../../packages/design-data/icons/workflow.json";
import {
  isOptionPropertyShape,
  type OptionProperty,
  type VariantOption,
} from "../option-groups/model";
import type { StructurePreviewState as DesignPropertyPreview } from "../structures/variants";
import type { ComponentRecord } from "./model";

export type ComponentVisualValue =
  | { value: string | number }
  | { $ref: string };
export interface ComponentVisualPart {
  structureId?: string | null;
  styleId?: string | null;
  styleFamilyId?: string | null;
  props: { [property: string]: ComponentVisualValue };
}
export interface ComponentVisualData {
  source: "action-button";
  properties: OptionProperty[];
  parts: { [part: string]: ComponentVisualPart };
  differences: { [target: string]: { [part: string]: ComponentVisualPart } };
}
export const componentVisualRecipe = recipe;
export const componentVisualDeclaration = actionButton;
export const componentPreviewIconNames = Object.keys(workflowIcons.icons);
export const componentVisualTokenId = (id: string) => `studio-preview/${id}`;
export const emptyComponentPreview: DesignPropertyPreview = {
  activePropertyId: null,
  options: {},
  booleans: {},
  indentationLevel: 0,
};

const sourceOptions: Record<
  string,
  {
    [key: string]: unknown;
    type?: string;
    default?: unknown;
    values?: { value: string }[];
  }
> = actionButton.options;

export function componentVisualData(
  component: ComponentRecord,
): ComponentVisualData {
  if (component.visual) return component.visual;
  const properties: OptionProperty[] = Object.entries(sourceOptions).flatMap(
    ([id, option]): OptionProperty[] => {
      if (option.type === "boolean")
        return [
          {
            id,
            name: id,
            kind: "boolean",
            defaultValue:
              (component.declaration.options?.[id]?.default ??
                option.default) === true,
          },
        ];
      if (!option.values) return [];
      const options = [
        ...(!("default" in option)
          ? [{ id: "", name: "Default", classification: {} }]
          : []),
        ...option.values.map(({ value }) => ({
          id: value,
          name: value,
          classification: {},
        })),
      ];
      return [
        {
          id,
          name: id,
          kind: "variant",
          classification: {},
          options,
          defaultOptionId:
            typeof component.declaration.options?.[id]?.default === "string"
              ? String(component.declaration.options[id].default)
              : typeof option.default === "string"
                ? option.default
                : "",
        },
      ];
    },
  );
  return { source: "action-button", properties, parts: {}, differences: {} };
}

export function componentVisualOptions(
  editor: ComponentVisualData,
  preview: DesignPropertyPreview,
) {
  const options: Record<string, string | boolean> = {};
  for (const property of editor.properties) {
    const value =
      property.kind === "boolean"
        ? (preview.booleans[property.id] ?? property.defaultValue)
        : (preview.options[property.id] ?? property.defaultOptionId);
    if (value !== "") options[property.id] = value;
  }
  return options;
}

export function componentVisualTarget(
  editor: ComponentVisualData,
  preview: DesignPropertyPreview,
): string | null {
  const property = editor.properties.find(
    (entry) => entry.id === preview.activePropertyId,
  );
  if (!property) return null;
  if (property.kind === "boolean") {
    const value = preview.booleans[property.id] ?? property.defaultValue;
    return value === property.defaultValue ? null : `${property.id}:${value}`;
  }
  const option = preview.options[property.id] ?? property.defaultOptionId;
  return option === property.defaultOptionId ? null : option;
}

export function componentVisualConditions(
  editor: ComponentVisualData,
): { target: string; options: Record<string, string | boolean> }[] {
  return editor.properties.flatMap(
    (
      property,
    ): { target: string; options: Record<string, string | boolean> }[] =>
      property.kind === "boolean"
        ? [!property.defaultValue].map((value) => ({
            target: `${property.id}:${value}`,
            options: { [property.id]: value },
          }))
        : property.options
            .filter((option) => option.id !== property.defaultOptionId)
            .map((option) => ({
              target: option.id,
              options: { [property.id]: option.id },
            })),
  );
}

export function editComponentVisualPart(
  editor: ComponentVisualData,
  part: string,
  target: string | null,
  patch: Partial<ComponentVisualPart>,
): ComponentVisualData {
  if (!(part in recipe.parts))
    throw new Error("This component layer is unavailable.");
  if (
    target !== null &&
    !componentVisualConditions(editor).some((entry) => entry.target === target)
  )
    throw new Error("This component option is unavailable.");
  const current =
    target === null ? editor.parts : (editor.differences[target] ?? {});
  const next = {
    ...current,
    [part]: {
      ...current[part],
      ...patch,
      props: patch.props ?? current[part]?.props ?? {},
    },
  };
  return target === null
    ? { ...editor, parts: next }
    : { ...editor, differences: { ...editor.differences, [target]: next } };
}

export function componentVisualSources(editor: ComponentVisualData) {
  return [editor.parts, ...Object.values(editor.differences)].flatMap((parts) =>
    Object.values(parts),
  );
}

export function assertComponentVisualProperties(editor: ComponentVisualData) {
  const ids = new Set<string>();
  const optionIds = new Set<string>();
  for (const property of editor.properties) {
    if (!property.id || ids.has(property.id) || !property.name.trim())
      throw new Error(
        "Give each component property a distinct identity and a name.",
      );
    ids.add(property.id);
    if (property.kind === "variant") {
      if (
        !property.options.length ||
        !property.options.some(
          (option) => option.id === property.defaultOptionId,
        )
      )
        throw new Error("Choose an available default option.");
      for (const option of property.options) {
        const key = option.id || `${property.id}/default`;
        if (optionIds.has(key) || !option.name.trim())
          throw new Error(
            "Give each component option a distinct identity and a name.",
          );
        optionIds.add(key);
      }
    }
    const defaultTarget =
      property.kind === "boolean"
        ? `${property.id}:${property.defaultValue}`
        : property.defaultOptionId;
    if (Object.keys(editor.differences[defaultTarget] ?? {}).length)
      throw new Error(
        "Reset this option's component differences before making it the shared default.",
      );
  }
}

export const componentVisualPropertyOperations = {
  removeProperty: removeComponentVisualProperty,
  duplicateVariantOption(
    editor: ComponentVisualData,
    propertyId: string,
    sourceId: string,
    option: VariantOption,
  ) {
    const next = {
      ...editor,
      properties: editor.properties.map((property) =>
        property.id === propertyId && property.kind === "variant"
          ? { ...property, options: [...property.options, option] }
          : property,
      ),
      differences: {
        ...editor.differences,
        [option.id]: structuredClone(editor.differences[sourceId] ?? {}),
      },
    };

    assertComponentVisualProperties(next);
    return next;
  },
  makeVariantOptionDefault(
    editor: ComponentVisualData,
    propertyId: string,
    optionId: string,
  ) {
    if (Object.keys(editor.differences[optionId] ?? {}).length)
      throw new Error(
        "Reset this option's component differences before making it the shared default.",
      );
    return {
      ...editor,
      properties: editor.properties.map((property) =>
        property.id === propertyId && property.kind === "variant"
          ? { ...property, defaultOptionId: optionId }
          : property,
      ),
    };
  },
  removeVariantOption(
    editor: ComponentVisualData,
    propertyId: string,
    optionId: string,
  ) {
    const property = editor.properties.find((entry) => entry.id === propertyId);
    if (property?.kind !== "variant" || property.defaultOptionId === optionId)
      throw new Error("Choose a non-default option to remove.");
    const differences = { ...editor.differences };
    delete differences[optionId];
    return {
      ...editor,
      differences,
      properties: editor.properties.map((entry) =>
        entry === property
          ? {
              ...property,
              options: property.options.filter(
                (option) => option.id !== optionId,
              ),
            }
          : entry,
      ),
    };
  },
  removeBooleanProperty(editor: ComponentVisualData, propertyId: string) {
    return removeComponentVisualProperty(editor, propertyId);
  },
};

function removeComponentVisualProperty(
  editor: ComponentVisualData,
  propertyId: string,
) {
  if (propertyId in sourceOptions)
    throw new Error(
      "Repository properties remain part of the component's rendering contract.",
    );
  const property = editor.properties.find((entry) => entry.id === propertyId);
  const targets = new Set(
    property?.kind === "variant"
      ? property.options.map((option) => option.id)
      : [`${propertyId}:true`, `${propertyId}:false`],
  );
  return {
    ...editor,
    differences: Object.fromEntries(
      Object.entries(editor.differences).filter(([id]) => !targets.has(id)),
    ),
    properties: editor.properties.filter((entry) => entry.id !== propertyId),
  };
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const visualProperty = isOptionPropertyShape;
const visualParts = (value: unknown): boolean =>
  object(value) &&
  Object.entries(value).every(
    ([name, part]) =>
      name.length > 0 &&
      object(part) &&
      Object.keys(part).every((key) =>
        ["structureId", "styleId", "styleFamilyId", "props"].includes(key),
      ) &&
      [part.structureId, part.styleId, part.styleFamilyId].every(
        (id) => id == null || typeof id === "string",
      ) &&
      object(part.props) &&
      Object.values(part.props).every(
        (binding) =>
          object(binding) &&
          Object.keys(binding).length === 1 &&
          (typeof binding.$ref === "string" ||
            typeof binding.value === "string" ||
            (typeof binding.value === "number" &&
              Number.isFinite(binding.value))),
      ),
  );

export function isComponentVisualData(
  value: unknown,
): value is ComponentVisualData {
  return (
    object(value) &&
    Object.keys(value).every((key) =>
      ["source", "properties", "parts", "differences"].includes(key),
    ) &&
    value.source === "action-button" &&
    Array.isArray(value.properties) &&
    value.properties.every(visualProperty) &&
    visualParts(value.parts) &&
    object(value.differences) &&
    Object.values(value.differences).every(visualParts)
  );
}

export function assertComponentVisualSources(
  components: readonly ComponentRecord[],
  structures: readonly { conceptId: string }[],
  styles: readonly { id: string }[],
) {
  for (const component of components) {
    if (!component.visual) continue;
    for (const part of componentVisualSources(component.visual)) {
      if (
        part.structureId &&
        !structures.some((source) => source.conceptId === part.structureId)
      )
        throw new Error(
          `${component.declaration.displayName} uses this Structure. Remove its component binding before deleting or resetting the source.`,
        );
      if (part.styleId && !styles.some((source) => source.id === part.styleId))
        throw new Error(
          `${component.declaration.displayName} uses this Style. Remove its component binding before deleting or resetting the source.`,
        );
    }
  }
}
