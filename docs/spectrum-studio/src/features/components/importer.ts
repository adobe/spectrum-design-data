// Copyright 2026 Adobe. All rights reserved.
// Design-data component (declaration + visual recipe) -> component editor
// data. Only what the editor can edit is imported: the layer tree, option
// properties, and recipe entries that depend on options alone. Everything
// else stays in the recipe and passes through projectComponentRecipe.
import type { OptionProperty } from "../option-groups/model";
import {
  createElement,
  isStructureElement,
  UI_GLYPHS,
  type ElementKind,
} from "../structures/elements";
import { layerPath } from "./composition";
import type {
  ComponentEditorData,
  ComponentException,
  ComponentLayer,
  Difference,
  OptionValue,
} from "./editorModel";
import type { ComponentRecord, JsonObject } from "./model";
import {
  hasLegacyInteractiveContextOptions,
  INTERACTION_PROPERTY,
  INTERACTIVE_CONTEXT_PROPERTY,
  LEGACY_DISABLED_OPTION,
  LEGACY_LOADING_OPTION,
  LEGACY_SELECTED_OPTION,
} from "./interactionAxes";
import {
  ownedConditions,
  recipeEntries,
  recipeField,
} from "./recipeProjection";

export interface ComponentImport {
  editor: ComponentEditorData;
  issues: string[];
}

const object = (value: unknown): value is JsonObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const pascal = (name: string) =>
  name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

function importProperties(
  record: Pick<ComponentRecord, "declaration" | "identities" | "optionOrder">,
  issues: string[],
): OptionProperty[] {
  const options = record.declaration.options ?? {};
  const names = new Map(
    Object.entries(record.identities.options).map(([name, id]) => [id, name]),
  );
  const properties = record.optionOrder.flatMap((id): OptionProperty[] => {
    const name = names.get(id);
    const option = name ? options[name] : undefined;
    if (!name || !option) return [];
    if (
      name === LEGACY_SELECTED_OPTION ||
      name === LEGACY_DISABLED_OPTION ||
      name === LEGACY_LOADING_OPTION
    )
      return [];
    if (option.type === "boolean")
      return [
        { id, kind: "boolean", name, defaultValue: option.default === true },
      ];
    if (!option.values?.length) return [];
    if (typeof option.default !== "string") {
      issues.push(`${name} has no default option, so it is not editable yet.`);
      return [];
    }
    return [
      {
        id,
        kind: "variant",
        name,
        classification: {},
        defaultOptionId: option.default,
        options: option.values.map(({ value }) => ({
          id: String(value),
          name: String(value),
          classification: {},
        })),
      },
    ];
  });
  if (hasLegacyInteractiveContextOptions(options))
    properties.push(structuredClone(INTERACTIVE_CONTEXT_PROPERTY));
  if ((record.declaration.states?.length ?? 0) > 0)
    properties.push(structuredClone(INTERACTION_PROPERTY));
  return properties;
}

function elementFor(
  id: string,
  part: JsonObject,
  name: string,
  issues: string[],
) {
  const icon = object(part.icon) ? part.icon : undefined;
  const kind: ElementKind =
    part.kind === "text"
      ? "text"
      : part.kind === "icon"
        ? icon?.set === "ui"
          ? "uiIcon"
          : "workflowIcon"
        : "visual";
  const element = createElement(kind, id);
  if (
    (kind === "workflowIcon" || kind === "uiIcon") &&
    typeof icon?.name === "string"
  ) {
    const glyph = pascal(icon.name);
    const candidate = { ...element, glyph };
    if (
      isStructureElement(candidate) &&
      (kind === "workflowIcon" || UI_GLYPHS.some((item) => item === glyph))
    )
      return candidate;
    issues.push(
      `${name}: the ${icon.name} icon is shown as ${element.glyph} in the editor.`,
    );
  }
  return element;
}

export function importComponent(
  record: Pick<ComponentRecord, "declaration" | "identities" | "optionOrder">,
  recipe: JsonObject,
  newId: () => string = () => crypto.randomUUID(),
): ComponentImport {
  const issues: string[] = [];
  const properties = importProperties(record, issues);
  const parts = object(recipe.parts) ? recipe.parts : {};
  const ids = record.identities.parts;
  const placed = new Set<string>();

  const build = (name: string, parent?: string): ComponentLayer | undefined => {
    const part = parts[name];
    const id = ids[name];
    if (!object(part)) return undefined;
    if (placed.has(name)) {
      if (parent)
        issues.push(
          `${name} is also used inside ${parent}; the editor shows it in one place only.`,
        );
      return undefined;
    }
    if (!id) {
      issues.push(
        `${name} is not in the component's anatomy, so it is not editable.`,
      );
      return undefined;
    }
    placed.add(name);
    const children = Array.isArray(part.children) ? part.children : undefined;
    if (part.kind === "box" && children) {
      const props = object(part.props) ? part.props : {};
      const direction = object(props.direction)
        ? props.direction.value
        : undefined;
      return {
        id,
        kind: "layout",
        name,
        direction: direction === "column" ? "vertical" : "horizontal",
        children: children.flatMap((child) =>
          typeof child === "string" ? (build(child, name) ?? []) : [],
        ),
      };
    }
    return elementFor(id, part, name, issues);
  };
  const layers = [
    ...(typeof recipe.root === "string" ? [build(recipe.root)] : []),
    ...Object.keys(parts).map((name) => build(name)),
  ].filter((layer): layer is ComponentLayer => !!layer);

  const paths = new Map<string, string>();
  const walk = (items: ComponentLayer[], parent: string[]) => {
    for (const layer of items) {
      paths.set(layer.id, layerPath([...parent, layer.id]));
      if (layer.kind === "layout") walk(layer.children, [...parent, layer.id]);
    }
  };
  walk(layers, []);

  const exceptions: ComponentException[] = [];
  const exceptionFor = (when: Record<string, OptionValue>) => {
    const key = JSON.stringify(Object.entries(when).sort());
    const found = exceptions.find(
      (item) => JSON.stringify(Object.entries(item.when).sort()) === key,
    );
    if (found) return found.id;
    const name = Object.entries(when)
      .map(([propertyId, value]) => {
        const property = properties.find((item) => item.id === propertyId)!;
        return property.kind === "boolean"
          ? `${property.name} ${value ? "on" : "off"}`
          : `${property.name} ${value}`;
      })
      .join(", ");
    const exception = {
      id: newId(),
      name,
      reason: "Imported from design-data.",
      when,
    };
    exceptions.push(exception);
    return exception.id;
  };

  const differences: Difference[] = [];
  for (const [name, part] of Object.entries(parts)) {
    const layer = paths.get(ids[name] ?? "");
    if (!layer || !object(part) || !object(part.props)) continue;
    for (const [prop, value] of Object.entries(part.props)) {
      for (const entry of recipeEntries(value)) {
        const when = ownedConditions(entry, properties);
        if (!when) continue;
        const { priority } = entry;
        const rest = Object.fromEntries(
          Object.entries(entry).filter(
            ([key]) => key !== "when" && key !== "priority",
          ),
        );
        const keys = Object.keys(when);
        differences.push({
          id: newId(),
          target:
            keys.length === 0
              ? { kind: "all" }
              : keys.length === 1
                ? { kind: "option", propertyId: keys[0], value: when[keys[0]] }
                : { kind: "exception", exceptionId: exceptionFor(when) },
          layer,
          field: recipeField(prop),
          value: rest,
          ...(typeof priority === "number" && { priority }),
        });
      }
    }
  }
  return {
    editor: { layers, properties, differences, exceptions, notAllowed: [] },
    issues,
  };
}
