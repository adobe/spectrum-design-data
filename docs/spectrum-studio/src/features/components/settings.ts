// Copyright 2026 Adobe. All rights reserved.
// Structure settings (D6): for each option of a structure a layer uses, the
// component includes it, fixes it or follows one of its own properties.
// Included options become component properties; they are derived here and
// never stored, so a structure change reaches every component that uses it.
import type { OptionProperty } from "../option-groups/model";
import { generatorSizeKey } from "../logic/generator";
import {
  SIZE_TERM_IDS,
  VARIANT_CATEGORY_IDS,
} from "../taxonomy/variantVocabulary";
import { findLayer, layerEntries } from "./composition";
import type { StructureChild } from "../structures/children";
import { offeredProperties } from "../structures/passAlong";
import type {
  ComponentEditorData,
  OptionValue,
  Selection,
  StructureLayer,
  StructureSetting,
} from "./editorModel";

/** The options a structure offers, or undefined when it no longer exists. */
export type StructureCatalog = (
  structureId: string,
) => readonly OptionProperty[] | undefined;

/**
 * The structure option that picks one of the sizes the structure generates.
 * Its option ids are the size terms, so a component includes, fixes or
 * follows the structure's own sizes instead of declaring its own.
 */
export const STRUCTURE_SIZE_PROPERTY_ID = "size";

interface CatalogStructure {
  conceptId: string;
  parentStructureId?: string;
  elements?: readonly StructureChild[];
  editor?: { properties: readonly OptionProperty[] };
  generation?: { sizeTermIds: readonly string[] };
}

/**
 * Every option a structure offers: its own, then those it passes along from
 * the structures it places (when `catalog` is given), then Size when it
 * lists sizes.
 */
export function structureOptions(
  structure: CatalogStructure,
  catalog?: readonly CatalogStructure[],
): OptionProperty[] {
  const own = catalog
    ? offeredProperties(structure, catalog)
    : [...(structure.editor?.properties ?? [])];
  const sizes = structure.generation?.sizeTermIds ?? [];
  if (!sizes.length) return own;
  const options = sizes.map((termId) => ({
    id: termId,
    name: generatorSizeKey(termId),
    classification: { [VARIANT_CATEGORY_IDS.size]: termId },
  }));
  return [
    ...own,
    {
      id: STRUCTURE_SIZE_PROPERTY_ID,
      kind: "variant",
      name: "size",
      categoryId: VARIANT_CATEGORY_IDS.size,
      classification: {},
      defaultOptionId: sizes.includes(SIZE_TERM_IDS.m)
        ? SIZE_TERM_IDS.m
        : sizes[0],
      options,
    },
  ];
}

/** A catalog over saved structures. */
export function structureCatalog(
  structures: readonly CatalogStructure[],
): StructureCatalog {
  const byId = new Map(
    structures.map((structure) => [
      structure.conceptId,
      structureOptions(structure, structures),
    ]),
  );
  return (structureId) => byId.get(structureId);
}

/**
 * Splits a structure selection into its size key (when it has Size) and the
 * structure's own options, which is what the structure resolver takes.
 */
export function splitStructureSize(selection: Selection): {
  size?: string;
  options: Selection;
} {
  const { [STRUCTURE_SIZE_PROPERTY_ID]: size, ...options } = selection;
  return {
    ...(typeof size === "string" && { size: generatorSizeKey(size) }),
    options,
  };
}

export const includedPropertyId = (layerId: string, propertyId: string) =>
  `${layerId}.${propertyId}`;

const defaultValue = (property: OptionProperty): OptionValue =>
  property.kind === "boolean"
    ? property.defaultValue
    : property.defaultOptionId;
const hasValue = (property: OptionProperty, value: OptionValue) =>
  property.kind === "boolean"
    ? typeof value === "boolean"
    : property.options.some((option) => option.id === value);

const structureLayers = (editor: ComponentEditorData) =>
  layerEntries(editor.layers).flatMap(({ layer }) =>
    layer.kind === "structureReference" ? [layer] : [],
  );

function includedFrom(
  layer: StructureLayer,
  property: OptionProperty,
): OptionProperty | undefined {
  const setting = layer.settings[property.id];
  if (setting?.mode !== "include") return undefined;
  const id = includedPropertyId(layer.id, property.id);
  const name =
    setting.name?.trim() ||
    (layer.name ? `${layer.name} ${property.name}` : property.name);
  if (property.kind === "boolean") return { ...property, id, name };
  const options = setting.optionIds
    ? property.options.filter((option) =>
        setting.optionIds!.includes(option.id),
      )
    : property.options;
  if (!options.length) return undefined;
  const defaultOptionId = options.some(
    (option) => option.id === property.defaultOptionId,
  )
    ? property.defaultOptionId
    : options[0].id;
  return { ...property, id, name, options, defaultOptionId };
}

/** Values a property can take, in order. */
export const settingValues = (property: OptionProperty): OptionValue[] =>
  property.kind === "boolean"
    ? [true, false]
    : property.options.map((option) => option.id);

/**
 * A follow setting for a structure option, pre-filled by matching each
 * component value to the structure value with the same id or name; the rest
 * use the structure default.
 */
export function followSetting(
  source: OptionProperty,
  target: OptionProperty,
): StructureSetting {
  const name = (property: OptionProperty, value: OptionValue) =>
    property.kind === "boolean"
      ? String(value)
      : (property.options.find((option) => option.id === value)?.name ?? "");
  const targets = settingValues(target);
  return {
    mode: "follow",
    propertyId: source.id,
    map: Object.fromEntries(
      settingValues(source).map((value) => [
        String(value),
        targets.find((candidate) => candidate === value) ??
          targets.find(
            (candidate) =>
              name(target, candidate).toLowerCase() ===
              name(source, value).toLowerCase(),
          ) ??
          defaultValue(target),
      ]),
    ),
  };
}

function updateStructureLayer(
  editor: ComponentEditorData,
  path: string,
  change: (layer: StructureLayer) => StructureLayer,
): ComponentEditorData {
  const ids = path.split("/").filter(Boolean);
  const update = (
    layers: ComponentEditorData["layers"],
    depth: number,
  ): ComponentEditorData["layers"] =>
    layers.map((layer) => {
      if (layer.id !== ids[depth]) return layer;
      if (depth < ids.length - 1)
        return layer.kind === "layout"
          ? { ...layer, children: update(layer.children, depth + 1) }
          : layer;
      if (layer.kind !== "structureReference")
        throw new Error("Only a structure layer has structure options.");
      return change(layer);
    });
  if (!findLayer(editor.layers, path))
    throw new Error("This layer is no longer available.");
  return { ...editor, layers: update(editor.layers, 0) };
}

/** Sets (or, with undefined, clears) how a structure layer uses one option. */
export function setStructureSetting(
  editor: ComponentEditorData,
  path: string,
  propertyId: string,
  setting: StructureSetting | undefined,
): ComponentEditorData {
  return updateStructureLayer(editor, path, (layer) => {
    const { [propertyId]: _previous, ...rest } = layer.settings;
    void _previous;
    return {
      ...layer,
      settings: setting ? { ...rest, [propertyId]: setting } : rest,
    };
  });
}

/**
 * Names (or, with undefined, stops drawing) one Structure element as a
 * component part. A part names at most one element, so naming it here
 * releases any other element that used it.
 */
export function setStructurePart(
  editor: ComponentEditorData,
  path: string,
  elementKey: string,
  partId: string | undefined,
): ComponentEditorData {
  return updateStructureLayer(editor, path, (layer) => {
    const parts = Object.fromEntries(
      Object.entries(layer.parts ?? {}).filter(
        ([key, id]) => key !== elementKey && id !== partId,
      ),
    );
    if (partId) parts[elementKey] = partId;
    const { parts: _old, ...rest } = layer;
    void _old;
    return Object.keys(parts).length ? { ...rest, parts } : rest;
  });
}

/** Properties the component gets from structures it includes options of. */
export function includedProperties(
  editor: ComponentEditorData,
  catalog: StructureCatalog,
): OptionProperty[] {
  return structureLayers(editor).flatMap((layer) =>
    (catalog(layer.structureId) ?? []).flatMap((property) => {
      const included = includedFrom(layer, property);
      return included ? [included] : [];
    }),
  );
}

/** The component's own properties followed by included ones. */
export const allProperties = (
  editor: ComponentEditorData,
  catalog: StructureCatalog,
) => [...editor.properties, ...includedProperties(editor, catalog)];

/** The structure options one layer uses for a component selection. */
export function structureSelection(
  layer: StructureLayer,
  catalog: StructureCatalog,
  selection: Selection,
): Selection {
  return Object.fromEntries(
    (catalog(layer.structureId) ?? []).map((property) => {
      const setting = layer.settings[property.id];
      const fallback = defaultValue(property);
      let value: OptionValue | undefined;
      if (setting?.mode === "include")
        value = selection[includedPropertyId(layer.id, property.id)];
      else if (setting?.mode === "fix") value = setting.value;
      else if (setting?.mode === "follow") {
        const source = selection[setting.propertyId];
        value = source === undefined ? undefined : setting.map[String(source)];
      }
      return [
        property.id,
        value !== undefined && hasValue(property, value) ? value : fallback,
      ];
    }),
  );
}

/** Settings that point at options or properties that no longer exist. */
export function settingIssues(
  editor: ComponentEditorData,
  catalog: StructureCatalog,
): string[] {
  const issues: string[] = [];
  const own = new Map(
    editor.properties.map((property) => [property.id, property]),
  );
  for (const layer of structureLayers(editor)) {
    const offered = catalog(layer.structureId);
    if (!offered) continue;
    const label = layer.name ?? "A structure layer";
    const byId = new Map(offered.map((property) => [property.id, property]));
    for (const [propertyId, setting] of Object.entries(layer.settings)) {
      const property = byId.get(propertyId);
      if (!property) {
        issues.push(`${label} sets an option its structure no longer has.`);
        continue;
      }
      if (setting.mode === "include" && !includedFrom(layer, property))
        issues.push(`${label} includes none of the ${property.name} options.`);
      if (setting.mode === "fix" && !hasValue(property, setting.value))
        issues.push(
          `${label} fixes ${property.name} to a value it no longer has.`,
        );
      if (setting.mode === "follow") {
        const source = own.get(setting.propertyId);
        if (!source)
          issues.push(`${label} follows a property that no longer exists.`);
        else if (
          Object.values(setting.map).some((value) => !hasValue(property, value))
        )
          issues.push(
            `${label} maps ${property.name} to a value it no longer has.`,
          );
      }
    }
  }
  return issues;
}
