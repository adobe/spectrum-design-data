// Copyright 2026 Adobe. All rights reserved.
// Pass-along (structure-in-structure D6): a Structure that places another
// Structure can include that Structure's options as its own, or fix their
// values. Included options are derived here and never stored, so a change
// to the placed Structure reaches every Structure and component above it.
import type { OptionProperty } from "../option-groups/model";
import {
  isLeaf,
  type StructureChild,
  type StructureInstance,
  type StructureReferenceSetting,
} from "./children";
import {
  EMPTY_STRUCTURE_PREVIEW,
  type StructurePreviewState,
} from "./variants";

/** Encodes a setting as one Picker key: default, include or fix:<value>. */
export function referenceSettingKey(
  setting: StructureReferenceSetting | undefined,
) {
  if (!setting) return "default";
  if (setting.mode === "include") return "include";
  return `fix:${String(setting.value)}`;
}

/** Decodes a Picker key; "default" (or anything unknown) clears the setting. */
export function referenceSettingFromKey(
  key: string,
  property: OptionProperty,
): StructureReferenceSetting | undefined {
  if (key === "include") return { mode: "include" };
  if (!key.startsWith("fix:")) return undefined;
  const value = key.slice(4);
  if (property.kind === "boolean")
    return { mode: "fix", value: value === "true" };
  return { mode: "fix", value };
}

interface PassAlongStructure {
  conceptId: string;
  parentStructureId?: string;
  elements?: readonly StructureChild[];
  editor?: { properties: readonly OptionProperty[] };
}

/** Id of an option a Structure passes along from the reference `childId`. */
export const passedAlongId = (childId: string, propertyId: string) =>
  `${childId}.${propertyId}`;

/** References a Structure places directly or through its owned layouts. */
function placedReferences(
  structure: PassAlongStructure,
  byId: ReadonlyMap<string, PassAlongStructure>,
): StructureInstance[] {
  const found: StructureInstance[] = [];
  const visit = (source: PassAlongStructure, seen: Set<string>) => {
    if (seen.has(source.conceptId)) return;
    seen.add(source.conceptId);
    for (const child of source.elements ?? []) {
      if (isLeaf(child)) continue;
      const target = byId.get(child.structureId);
      if (target?.parentStructureId === source.conceptId) visit(target, seen);
      else found.push(child);
    }
  };
  visit(structure, new Set());
  return found;
}

function included(
  reference: StructureInstance,
  property: OptionProperty,
): OptionProperty | undefined {
  const setting = reference.settings?.[property.id];
  if (setting?.mode !== "include") return undefined;
  const id = passedAlongId(reference.id, property.id);
  const name = setting.name?.trim() || property.name;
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

/**
 * Every option a Structure offers: its own, then the options it passes along
 * from the Structures it places. Size is not included.
 */
export function offeredProperties(
  structure: PassAlongStructure,
  catalog: readonly PassAlongStructure[],
): OptionProperty[] {
  const byId = new Map(catalog.map((item) => [item.conceptId, item]));
  const visit = (
    source: PassAlongStructure,
    active: ReadonlySet<string>,
  ): OptionProperty[] => {
    const own = [...(source.editor?.properties ?? [])];
    if (active.has(source.conceptId)) return own;
    const next = new Set([...active, source.conceptId]);
    return [
      ...own,
      ...placedReferences(source, byId).flatMap((reference) => {
        const target = byId.get(reference.structureId);
        if (!target || !reference.settings) return [];
        return visit(target, next).flatMap(
          (property) => included(reference, property) ?? [],
        );
      }),
    ];
  };
  return visit(structure, new Set());
}

/**
 * The preview a placed Structure resolves with: included options read the
 * placing Structure's value, fixed options use the stored value, and anything
 * else (or an invalid value) keeps the placed Structure's default.
 */
export function placedPreview(
  reference: StructureInstance,
  target: PassAlongStructure,
  catalog: readonly PassAlongStructure[],
  parent: StructurePreviewState,
): StructurePreviewState | undefined {
  const settings = Object.entries(reference.settings ?? {});
  if (!settings.length) return undefined;
  const offered = new Map(
    offeredProperties(target, catalog).map((property) => [
      property.id,
      property,
    ]),
  );
  const options: Record<string, string> = {};
  const booleans: Record<string, boolean> = {};
  for (const [propertyId, setting] of settings) {
    const property = offered.get(propertyId);
    if (!property) continue;
    const key = passedAlongId(reference.id, propertyId);
    if (property.kind === "boolean") {
      const value =
        setting.mode === "fix" ? setting.value : parent.booleans[key];
      if (typeof value === "boolean") booleans[propertyId] = value;
      continue;
    }
    const allowed =
      setting.mode === "include" && setting.optionIds
        ? setting.optionIds
        : property.options.map((option) => option.id);
    const passed = included(reference, property);
    const value =
      setting.mode === "fix"
        ? setting.value
        : (parent.options[key] ??
          (passed?.kind === "variant" ? passed.defaultOptionId : undefined));
    if (
      typeof value === "string" &&
      allowed.includes(value) &&
      property.options.some((option) => option.id === value)
    )
      options[propertyId] = value;
  }
  return { ...EMPTY_STRUCTURE_PREVIEW, options, booleans };
}
