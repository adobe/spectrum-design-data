// Copyright 2026 Adobe. All rights reserved.
// Editor data -> design-data visual recipe (packages/design-data-spec/spec/
// component-visuals.md). The repository recipe is the base: entries that
// depend on unsupported state/facet combinations and part settings the editor
// does not model yet (icon, placement, derived, sizeScale) pass through
// unchanged. Entries that depend only on options belong to the editor and are
// written back in their original positions, so an unedited import projects to
// the same file.
import type { OptionProperty } from "../option-groups/model";
import { layerEntries } from "./composition";
import type {
  ComponentEditorData,
  ComponentLayer,
  Difference,
  OptionValue,
} from "./editorModel";
import { exceptionsById } from "./differences";
import { VISIBLE_FIELD } from "./resolve";
import type { ComponentRecord, JsonObject, JsonValue } from "./model";
import {
  INTERACTION_PROPERTY_ID,
  INTERACTIVE_CONTEXT_PROPERTY_ID,
  LEGACY_DISABLED_OPTION,
  LEGACY_LOADING_OPTION,
  LEGACY_SELECTED_OPTION,
  selectionFromRecipeWhen,
  whenFromStateSelection,
} from "./interactionAxes";
import {
  allNodes,
  authoredStructureParts,
  childNames,
  type StructureLookup,
  type StructurePartNode,
} from "./structureParts";

/** Difference field for one recipe prop of a part. */
export const RECIPE_FIELD_PREFIX = "prop:";
export const recipeField = (prop: string) => `${RECIPE_FIELD_PREFIX}${prop}`;

const object = (value: unknown): value is JsonObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export const recipeEntries = (value: JsonValue | undefined): JsonObject[] =>
  value === undefined
    ? []
    : (Array.isArray(value) ? value : [value]).filter(object);

/** Part name for each layer id, from the record's part identities. */
export function partNames(record: Pick<ComponentRecord, "identities">) {
  return new Map(
    Object.entries(record.identities.parts).map(([name, id]) => [id, name]),
  );
}

/**
 * The option conditions of an editor-owned entry, keyed by property id, or
 * undefined when the entry depends on unsupported state combinations or values
 * the editor cannot
 * express (lists, unknown options).
 */
export function ownedConditions(
  entry: JsonObject,
  properties: readonly OptionProperty[],
): Record<string, OptionValue> | undefined {
  const when = entry.when;
  if (when === undefined) return {};
  if (
    !object(when) ||
    Object.keys(when).some((key) => key !== "options" && key !== "states")
  )
    return undefined;
  const mapped = selectionFromRecipeWhen(when);
  if (mapped === undefined) return undefined;
  if (when.options === undefined) return mapped;
  if (!object(when.options)) return undefined;
  const conditions: Record<string, OptionValue> = {};
  for (const [name, value] of Object.entries(when.options)) {
    const property = properties.find((candidate) => candidate.name === name);
    if (!property) {
      if (
        name === LEGACY_SELECTED_OPTION ||
        name === LEGACY_DISABLED_OPTION ||
        name === LEGACY_LOADING_OPTION
      )
        continue;
      return undefined;
    }
    if (property.kind === "boolean") {
      if (typeof value !== "boolean") return undefined;
      conditions[property.id] = value;
    } else {
      const option = property.options.find(
        (candidate) => candidate.name === value,
      );
      if (!option) return undefined;
      conditions[property.id] = option.id;
    }
  }
  return { ...conditions, ...mapped };
}

function conditionsFor(
  difference: Difference,
  editor: ComponentEditorData,
): Record<string, OptionValue> | undefined {
  const { target } = difference;
  if (target.kind === "all") return {};
  if (target.kind === "option") return { [target.propertyId]: target.value };
  return exceptionsById(editor).get(target.exceptionId)?.when;
}

export function optionsJson(
  conditions: Record<string, OptionValue>,
  properties: readonly OptionProperty[],
): { options?: JsonObject; states?: string[] } | undefined {
  const options: JsonObject = {};
  const stateAxes: Record<string, OptionValue> = {};
  for (const [propertyId, value] of Object.entries(conditions)) {
    const property = properties.find(
      (candidate) => candidate.id === propertyId,
    );
    if (!property) return undefined;
    if (
      property.id === INTERACTIVE_CONTEXT_PROPERTY_ID ||
      property.id === INTERACTION_PROPERTY_ID
    )
      stateAxes[propertyId] = value;
    else if (property.kind === "boolean") options[property.name] = value;
    else {
      const option = property.options.find(
        (candidate) => candidate.id === value,
      );
      if (!option) return undefined;
      options[property.name] = option.name;
    }
  }
  const mapped = whenFromStateSelection(stateAxes);
  return {
    ...(Object.keys(options).length > 0 && { options }),
    ...(mapped.options && { options: { ...options, ...mapped.options } }),
    ...(mapped.states && { states: mapped.states }),
  };
}

const newPartKind = (layer: ComponentLayer) =>
  layer.kind === "layout"
    ? "box"
    : layer.kind === "text"
      ? "text"
      : layer.kind === "workflowIcon" || layer.kind === "uiIcon"
        ? "icon"
        : "box";

const kebab = (name: string) =>
  name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

/** Keeps the key order of the entry being replaced, so unedited entries match. */
function inOrder(entry: JsonObject, previous: JsonObject): JsonObject {
  const ordered: JsonObject = {};
  for (const key of Object.keys(previous))
    if (key in entry) ordered[key] = entry[key];
  Object.assign(ordered, entry);
  // State options (isSelected, isDisabled) are mapped after plain options;
  // keep the previous order so an unedited entry matches.
  const when = ordered.when;
  if (object(when) && object(previous.when)) {
    const nested = inOrder(when, previous.when);
    if (object(when.options) && object(previous.when.options))
      nested.options = inOrder(when.options, previous.when.options);
    ordered.when = nested;
  }
  return ordered;
}

export interface RecipeProjection {
  recipe: JsonObject;
  issues: string[];
  /** Part name for each layer path, including named Structure elements. */
  layerParts: Map<string, string>;
}

export function projectComponentRecipe(
  record: Pick<ComponentRecord, "identities" | "declaration">,
  editor: ComponentEditorData,
  base?: JsonObject,
  structures?: StructureLookup,
): RecipeProjection {
  const issues: string[] = [];
  const names = partNames(record);
  const recipe: JsonObject = base
    ? structuredClone(base)
    : { component: record.declaration.name, root: "", parts: {} };
  const parts = object(recipe.parts) ? recipe.parts : (recipe.parts = {});
  const entries = layerEntries(editor.layers);
  const layerPart = new Map<string, string>();
  // Named Structure elements, keyed by the Structure layer's path.
  const skeletons = new Map<string, StructurePartNode[]>();
  const nodePaths = new Map<string, StructurePartNode>();
  for (const { path, layer } of entries) {
    const name = names.get(layer.id);
    if (!name) {
      issues.push(
        `${layer.name ?? "A layer"} has no part name, so it is not written to the recipe.`,
      );
      continue;
    }
    if (layer.kind === "structureReference") {
      const structure = structures?.(layer.structureId);
      if (!structure)
        issues.push(
          `${name}: its Structure is unavailable, so its elements are not written.`,
        );
      else {
        const nodes = authoredStructureParts(
          structure,
          layer,
          names,
          structures!,
        );
        skeletons.set(path, nodes);
        for (const node of allNodes(nodes)) {
          const nodePath = `${path}/${node.key}`;
          if ([...layerPart.values()].includes(node.name))
            issues.push(
              `${node.name} is named twice, so only its first layer is written.`,
            );
          else {
            layerPart.set(nodePath, node.name);
            nodePaths.set(nodePath, node);
          }
        }
      }
    }
    layerPart.set(path, name);
  }
  const kept = new Set(layerPart.values());
  const identified = new Set(names.values());
  // A part listed by two parents can only be one layer; the other parent keeps it.
  const parents = new Map<string, number>();
  for (const part of Object.values(parts))
    if (object(part) && Array.isArray(part.children))
      for (const child of part.children)
        if (typeof child === "string")
          parents.set(child, (parents.get(child) ?? 0) + 1);
  // Parts the editor knows but no longer has a layer for were removed.
  for (const name of Object.keys(parts))
    if (identified.has(name) && !kept.has(name)) delete parts[name];
  const writeChildren = (part: JsonObject, mine: string[]) => {
    const before = Array.isArray(part.children) ? part.children : [];
    // Children that live elsewhere in the tree (a part shared by two
    // parents), are not editor layers, or are kept layers no parent places
    // (such as a layer beside a Structure) keep their original positions.
    const queue = [...mine];
    const next = before.flatMap((child) =>
      typeof child === "string" && mine.includes(child)
        ? queue.length
          ? [queue.shift()!]
          : []
        : typeof child === "string" &&
            identified.has(child) &&
            (!kept.has(child) ||
              (placed.has(child) && (parents.get(child) ?? 0) < 2))
          ? []
          : [child],
    );
    part.children = [...next, ...queue];
  };
  const newPart = (kind: string, icon?: StructurePartNode["icon"]) => ({
    kind,
    ...(icon && { icon }),
    props: {},
  });
  const writes: [JsonObject, string[]][] = [];
  for (const { path, layer } of entries) {
    const name = layerPart.get(path);
    if (!name) continue;
    if (!object(parts[name]))
      parts[name] = newPart(
        newPartKind(layer),
        layer.kind === "workflowIcon" || layer.kind === "uiIcon"
          ? {
              set: layer.kind === "uiIcon" ? "ui" : "workflow",
              name: kebab(layer.glyph ?? ""),
            }
          : undefined,
      );
    const part = parts[name] as JsonObject;
    if (layer.kind === "layout")
      writes.push([
        part,
        layer.children.flatMap((child) => {
          const childName = layerPart.get(`${path}/${child.id}`);
          return childName ? [childName] : [];
        }),
      ]);
    const skeleton = skeletons.get(path);
    if (skeleton) writes.push([part, childNames(skeleton)]);
  }
  for (const node of nodePaths.values()) {
    if (!object(parts[node.name]))
      parts[node.name] = newPart(node.kind, node.icon);
    if (node.kind === "box")
      writes.push([parts[node.name] as JsonObject, childNames(node.children)]);
  }
  const placed = new Set(writes.flatMap(([, mine]) => mine));
  for (const [part, mine] of writes) writeChildren(part, mine);
  const top = entries.find(
    ({ path }) => layerPart.has(path) && path.split("/").length === 2,
  );
  if (typeof recipe.root !== "string" || !kept.has(recipe.root)) {
    if (top) recipe.root = layerPart.get(top.path)!;
  }

  // Group the editor's differences by part and prop, keeping their order.
  const grouped = new Map<string, Map<string, JsonObject[]>>();
  for (const difference of editor.differences) {
    const name = layerPart.get(difference.layer);
    if (!name) continue;
    // Visibility is applied per sample (editorSamples, recipeExport).
    if (difference.field === VISIBLE_FIELD) continue;
    if (!difference.field.startsWith(RECIPE_FIELD_PREFIX)) {
      issues.push(
        `${name}: the ${difference.field} change is not written to the recipe yet.`,
      );
      continue;
    }
    const conditions = conditionsFor(difference, editor);
    const when = conditions && optionsJson(conditions, editor.properties);
    if (!when || !object(difference.value)) {
      issues.push(
        `${name}: a change uses an option that no longer exists, so it is not written.`,
      );
      continue;
    }
    const entry: JsonObject = {
      ...(Object.keys(when).length && { when }),
      ...(difference.priority !== undefined && {
        priority: difference.priority,
      }),
      ...difference.value,
    };
    const prop = difference.field.slice(RECIPE_FIELD_PREFIX.length);
    const props = grouped.get(name) ?? new Map<string, JsonObject[]>();
    props.set(prop, [...(props.get(prop) ?? []), entry]);
    grouped.set(name, props);
  }

  for (const name of kept) {
    const part = parts[name] as JsonObject;
    const owned = grouped.get(name) ?? new Map<string, JsonObject[]>();
    if (!object(part.props) && !owned.size) continue;
    const props = object(part.props) ? part.props : (part.props = {});
    for (const prop of new Set([...Object.keys(props), ...owned.keys()])) {
      const queue = [...(owned.get(prop) ?? [])];
      const original = props[prop];
      const next: JsonObject[] = [];
      for (const entry of recipeEntries(original)) {
        if (ownedConditions(entry, editor.properties) === undefined)
          next.push(entry);
        else if (queue.length) next.push(inOrder(queue.shift()!, entry));
      }
      next.push(...queue);
      if (!next.length) delete props[prop];
      else
        props[prop] =
          next.length === 1 && !Array.isArray(original) ? next[0] : next;
    }
  }
  return { recipe, issues, layerParts: layerPart };
}
