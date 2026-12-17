// Copyright 2026 Adobe. All rights reserved.
// Editor data -> a saved recipe that carries what the preview draws: the
// projection (recipeProjection.ts) plus Structure and Style values, which the
// preview adds per sample (editorSamples.ts). Each value is resolved for every
// combination of component options through the same per-selection path, then
// written once as a default entry plus `when` entries limited to the options
// the value depends on. All are priority -1, as in the preview, so authored
// entries still win. Style values also come out as relationship rows naming
// the Studio token, so consumers can follow a token instead of a copy.
import type { OptionProperty } from "../option-groups/model";
import { combinations, defaultSelection, isAllowed } from "./constraints";
import type {
  ComponentEditorData,
  OptionValue,
  Selection,
} from "./editorModel";
import {
  GRID_LIMIT,
  recipeSizes,
  sampleOptions,
  sampleSize,
  structureValues,
  type StructureResolver,
} from "./editorSamples";
import { isStateAxisProperty } from "./interactionAxes";
import type { ComponentRecord, JsonObject, JsonValue } from "./model";
import {
  optionsJson,
  partNames,
  projectComponentRecipe,
  RECIPE_FIELD_PREFIX,
} from "./recipeProjection";
import { allProperties, type StructureCatalog } from "./settings";
import type { StructureLookup } from "./structureParts";
import { styleBase, type StyleLinkContext } from "./styleLinks";

/** One Style value on a component part, by Studio token. */
export interface StyleRelationshipRow {
  part: string;
  prop: string;
  /** Absent for the value every other variation falls back to. */
  when?: JsonObject;
  tokenId: string;
  styleName: string;
}

export interface ComponentRecipeExport {
  recipe: JsonObject;
  styleRows: StyleRelationshipRow[];
  issues: string[];
  /** Option combinations resolved: those no "Not allowed" rule blocks. */
  combinations: number;
}

interface Cell<T> {
  selection: Selection;
  value: T | undefined;
}

interface Compressed<T> {
  conditions: Record<string, OptionValue>;
  value: T;
}

const keyOf = (value: unknown) =>
  value === undefined ? "" : JSON.stringify(value);

const project = (selection: Selection, axes: readonly string[]) =>
  Object.fromEntries(axes.map((axis) => [axis, selection[axis]]));

/**
 * The fewest entries that give every cell its value: a default (no
 * conditions) and one entry per combination of the options the value depends
 * on. `gap` is true when some variation has no value but the default does,
 * which an entry cannot say.
 */
export function compressCells<T>(
  cells: readonly Cell<T>[],
  axes: readonly string[],
  fallback: Selection,
): { entries: Compressed<T>[]; gap: boolean } {
  const depends = (candidate: readonly string[]) => {
    const seen = new Map<string, string>();
    for (const cell of cells) {
      const at = JSON.stringify(project(cell.selection, candidate));
      const value = keyOf(cell.value);
      if (seen.has(at) && seen.get(at) !== value) return false;
      seen.set(at, value);
    }
    return true;
  };
  let used = [...axes];
  for (const axis of axes) {
    const without = used.filter((item) => item !== axis);
    if (depends(without)) used = without;
  }
  const home = cells.find((cell) =>
    axes.every((axis) => cell.selection[axis] === fallback[axis]),
  );
  const base = home?.value;
  const entries: Compressed<T>[] =
    base === undefined ? [] : [{ conditions: {}, value: base }];
  const groups = new Map<string, Cell<T>>();
  for (const cell of cells)
    groups.set(JSON.stringify(project(cell.selection, used)), cell);
  let gap = false;
  for (const cell of groups.values()) {
    if (keyOf(cell.value) === keyOf(base)) continue;
    if (cell.value === undefined) gap = true;
    else
      entries.push({
        conditions: project(cell.selection, used),
        value: cell.value,
      });
  }
  return { entries, gap };
}

const fieldPart = (
  path: string,
  layerParts: ReadonlyMap<string, string>,
  names: ReadonlyMap<string, string>,
) => layerParts.get(path) ?? names.get(path.split("/").pop()!);

/** Adds entries before the part's own, keeping Style values first as the preview does. */
function prepend(part: JsonObject, prop: string, entries: JsonObject[]) {
  const props = (part.props ??= {}) as JsonObject;
  const current = props[prop];
  props[prop] = [
    ...entries,
    ...(current === undefined
      ? []
      : Array.isArray(current)
        ? current
        : [current]),
  ];
}

export function exportComponentRecipe(
  record: Pick<ComponentRecord, "identities" | "declaration">,
  editor: ComponentEditorData,
  base: JsonObject | undefined,
  request: {
    catalog?: StructureCatalog;
    styles?: StyleLinkContext;
    structures?: { lookup: StructureLookup; resolve: StructureResolver };
  },
): ComponentRecipeExport {
  const projection = projectComponentRecipe(
    record,
    editor,
    base,
    request.structures?.lookup,
  );
  const { layerParts } = projection;
  const issues = [...projection.issues];
  const recipe = structuredClone(projection.recipe);
  const names = partNames(record);
  const properties: readonly OptionProperty[] = request.catalog
    ? allProperties(editor, request.catalog)
    : editor.properties;
  const componentProperties = properties.filter(
    (property) => !isStateAxisProperty(property),
  );
  const all = combinations(componentProperties);
  const styled = !!request.styles && !!editor.styles?.length;
  if ((!styled && !request.structures) || !all.length)
    return { recipe, styleRows: [], issues, combinations: 0 };
  if (all.length > GRID_LIMIT) {
    issues.push(
      `${all.length} combinations is more than ${GRID_LIMIT}, so Structure and Style values are not written.`,
    );
    return { recipe, styleRows: [], issues, combinations: 0 };
  }
  // A combination a "Not allowed" rule blocks is not a real component, so its
  // values are left free and never force an entry.
  const valid = all.filter(
    (selection) => isAllowed(editor.notAllowed, selection).allowed,
  );
  const sizes = recipeSizes(projection.recipe);
  const structureCells = new Map<string, Cell<JsonValue>[]>();
  const hiddenIn = new Map<string, number>();
  const styleCells = new Map<
    string,
    Cell<{ value: JsonValue; tokenId: string; styleName: string }>[]
  >();
  const seen = new Set<string>();
  const note = (issue: string) => {
    if (!seen.has(issue)) issues.push(issue);
    seen.add(issue);
  };
  const push = <T>(map: Map<string, Cell<T>[]>, key: string, cell: Cell<T>) =>
    map.set(key, [...(map.get(key) ?? []), cell]);
  for (const selection of valid) {
    if (request.structures) {
      const { size } = sampleSize(
        sizes,
        sampleOptions(componentProperties, selection),
      );
      const resolved = structureValues(
        editor,
        layerParts,
        names,
        request.structures,
        request.catalog ?? (() => []),
        selection,
        size,
      );
      resolved.issues.forEach(note);
      for (const part of resolved.hidden)
        hiddenIn.set(part, (hiddenIn.get(part) ?? 0) + 1);
      for (const [part, props] of resolved.values)
        for (const [prop, value] of Object.entries(props))
          push(structureCells, `${part}|${prop}`, { selection, value });
    }
    if (styled) {
      const style = styleBase(editor, selection, request.styles!);
      style.issues.forEach(note);
      for (const [key, entry] of style.fields) {
        const [path, field] = key.split("|");
        const part = fieldPart(path, layerParts, names);
        if (!part) {
          note(
            `${entry.styleName}: a painted layer is not in the recipe yet, so it is not written.`,
          );
          continue;
        }
        const value = (entry.value as JsonObject).value;
        push(styleCells, `${part}|${field.slice(RECIPE_FIELD_PREFIX.length)}`, {
          selection,
          value: { value, tokenId: entry.tokenId, styleName: entry.styleName },
        });
      }
    }
  }
  // A key never seen for a selection has no value there.
  const complete = <T>(cells: Cell<T>[]): Cell<T>[] => {
    const known = new Map(
      cells.map((cell) => [JSON.stringify(cell.selection), cell]),
    );
    return valid.map(
      (selection) =>
        known.get(JSON.stringify(selection)) ?? { selection, value: undefined },
    );
  };
  const axes = componentProperties.map((property) => property.id);
  const fallback = defaultSelection(componentProperties);
  const whenFor = (conditions: Record<string, OptionValue>) => {
    const when = optionsJson(conditions, properties);
    return when && Object.keys(when).length ? (when as JsonObject) : undefined;
  };
  const parts = recipe.parts as Record<string, JsonObject>;
  const written = new Map<string, JsonObject[]>();
  const styleRows: StyleRelationshipRow[] = [];
  for (const [key, cells] of styleCells) {
    const [part, prop] = key.split("|");
    const { entries, gap } = compressCells(complete(cells), axes, fallback);
    if (gap)
      note(
        `${part}: a Style paints ${prop} for only some variations, so the others are not written.`,
      );
    for (const { conditions, value } of entries) {
      const when = whenFor(conditions);
      written.set(key, [
        ...(written.get(key) ?? []),
        { ...(when && { when }), value: value.value, priority: -1 },
      ]);
      styleRows.push({
        part,
        prop,
        ...(when && { when }),
        tokenId: value.tokenId,
        styleName: value.styleName,
      });
    }
  }
  for (const [key, cells] of structureCells) {
    const [part, prop] = key.split("|");
    const { entries, gap } = compressCells(complete(cells), axes, fallback);
    if (gap && !hiddenIn.has(part))
      note(
        `${part}: a Structure sets ${prop} for only some variations, so the others are not written.`,
      );
    for (const { conditions, value } of entries) {
      const when = whenFor(conditions);
      written.set(key, [
        ...(written.get(key) ?? []),
        { ...(when && { when }), value, priority: -1 },
      ]);
    }
  }
  for (const [key, entries] of written) {
    const [part, prop] = key.split("|");
    if (parts[part] && typeof parts[part] === "object")
      prepend(parts[part], prop, entries);
  }
  for (const [part, count] of hiddenIn)
    if (count < valid.length)
      note(
        `${part}: its Structure hides it in some variations, which the recipe cannot say yet.`,
      );
    else
      for (const parent of Object.values(parts))
        if (Array.isArray(parent?.children))
          parent.children = parent.children.filter((child) => child !== part);
  return { recipe, styleRows, issues, combinations: valid.length };
}
