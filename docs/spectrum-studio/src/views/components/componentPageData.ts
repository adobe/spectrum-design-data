// Copyright 2026 Adobe. All rights reserved.
// Facts the View mode component page reads from a component's data: where an
// exposed property comes from, which parts it changes, and value labels.
import { layerEntries } from "../../features/components/composition";
import type {
  ComponentEditorData,
  OptionValue,
} from "../../features/components/editorModel";
import type {
  ComponentRecord,
  JsonObject,
} from "../../features/components/model";
import { partNames } from "../../features/components/recipeProjection";
import { includedPropertyId } from "../../features/components/settings";
import type { OptionProperty } from "../../features/option-groups/model";

/**
 * The name of the structure each included property comes from, keyed by
 * property id. Own properties have no entry. Only exposed properties are ever
 * looked up, so fixed or followed structure options never appear.
 */
export function propertySources(
  editor: ComponentEditorData,
  properties: readonly OptionProperty[],
  structureNames: ReadonlyMap<string, string>,
): Map<string, string> {
  const sources = new Map<string, string>();
  for (const { layer } of layerEntries(editor.layers)) {
    if (layer.kind !== "structureReference") continue;
    const prefix = includedPropertyId(layer.id, "");
    const source = structureNames.get(layer.structureId) ?? "Structure";
    for (const property of properties)
      if (property.id.startsWith(prefix)) sources.set(property.id, source);
  }
  return sources;
}

/**
 * Anatomy part names each property changes, keyed by property id, from the
 * component's authored option differences.
 */
export function partsChangedBy(
  component: Pick<ComponentRecord, "identities">,
  editor: ComponentEditorData,
): Map<string, Set<string>> {
  const names = partNames(component);
  const elements = new Map<string, string>();
  for (const { path, layer } of layerEntries(editor.layers))
    if (layer.kind === "structureReference")
      for (const [key, partId] of Object.entries(layer.parts ?? {}))
        elements.set(`${path}/${key}`, partId);
  const partOf = (layer: string) => {
    const element = elements.get(layer);
    if (element) return names.get(element);
    const id = layer
      .split("/")
      .reverse()
      .find((segment) => names.has(segment));
    return id ? names.get(id) : undefined;
  };
  const changed = new Map<string, Set<string>>();
  for (const difference of editor.differences) {
    if (difference.target.kind !== "option") continue;
    const part = partOf(difference.layer);
    if (!part) continue;
    const parts = changed.get(difference.target.propertyId) ?? new Set();
    parts.add(part);
    changed.set(difference.target.propertyId, parts);
  }
  return changed;
}

/** A property's values in order, with display labels. */
export const propertyChoices = (
  property: OptionProperty,
): { value: OptionValue; label: string }[] =>
  property.kind === "boolean"
    ? [
        { value: false, label: "false" },
        { value: true, label: "true" },
      ]
    : property.options.map((option) => ({
        value: option.id,
        label: option.name,
      }));

/** The default value of a property. */
export const propertyDefault = (property: OptionProperty): OptionValue =>
  property.kind === "boolean"
    ? property.defaultValue
    : property.defaultOptionId;

export interface PartBox {
  part: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where each anatomy part sits in a drawing, from the drawn nodes. Largest
 * first, so smaller parts laid on top stay hoverable.
 */
export const partBoxes = (nodes: readonly JsonObject[]): PartBox[] =>
  nodes
    .flatMap(({ part, x, y, w, h }) =>
      typeof part === "string" &&
      [x, y, w, h].every((n) => typeof n === "number")
        ? [{ part, x: Number(x), y: Number(y), w: Number(w), h: Number(h) }]
        : [],
    )
    .sort((a, b) => b.w * b.h - a.w * a.h);
