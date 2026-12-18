// Copyright 2026 Adobe. All rights reserved.
// Component editor data -> renderer samples. The recipe is projected once
// (projectComponentRecipe); each sample only picks options, so the renderer
// resolves every difference through the same recipe the editor saves.
import type { OptionProperty } from "../option-groups/model";
import {
  combinations,
  defaultSelection,
  isAllowed,
  propertyValues,
} from "./constraints";
import type {
  ComponentEditorData,
  OptionValue,
  Selection,
} from "./editorModel";
import { importComponent } from "./importer";
import type { ComponentRecord, JsonObject, JsonValue } from "./model";
import {
  partNames,
  projectComponentRecipe,
  RECIPE_FIELD_PREFIX,
} from "./recipeProjection";
import { styleBase, type StyleLinkContext } from "./styleLinks";
import {
  allProperties,
  settingIssues,
  splitStructureSize,
  STRUCTURE_SIZE_PROPERTY_ID,
  structureSelection,
  type StructureCatalog,
} from "./settings";
import { visibility } from "./resolve";
import { layerEntries } from "./composition";
import type { ResolvedComposition } from "../structures/composition";
import {
  allNodes,
  authoredStructureParts,
  followed,
  prependEntries,
  replaceSameAs,
  resolvedStructureParts,
  sameAsValue,
  structureRecipeProps,
  valueEntries,
  type StructureLookup,
} from "./structureParts";
import type { ComponentVisualSample } from "./visualProjection";
import {
  isStateAxisProperty,
  selectionToLegacyOptions,
  selectionToRenderStates,
} from "./interactionAxes";

export type ComponentEditorView = "design" | "grid" | "playground";
/** The Grid draws at most this many combinations. */
export const GRID_LIMIT = 512;
/**
 * The View mode playground draws every combination, states included, up front
 * when there are at most this many; above it, only the requested selection.
 */
export const PLAYGROUND_LIMIT = 2048;

/** A selection's sample key, independent of the order its ids were added in. */
export const selectionKey = (selection: Selection): string =>
  JSON.stringify(
    Object.keys(selection)
      .filter((id) => selection[id] !== undefined)
      .sort()
      .map((id) => [id, selection[id]]),
  );

/** How many combinations the playground would draw for these properties. */
export const combinationCount = (properties: readonly OptionProperty[]) =>
  properties.reduce(
    (count, property) => count * Math.max(1, propertyValues(property).length),
    1,
  );

export interface EditorSample extends ComponentVisualSample {
  selection: Selection;
  /** Blocked by a "Not allowed" rule; the Grid dims it. */
  blocked: boolean;
}

export interface EditorSamples {
  samples: EditorSample[];
  issues: string[];
}

type SourceRecord = Pick<
  ComponentRecord,
  "identities" | "declaration" | "optionOrder" | "editor"
>;

/** The record's saved editor data, or data imported from its design-data recipe. */
export function componentEditorData(record: SourceRecord, recipe?: JsonObject) {
  if (record.editor)
    return { editor: record.editor, issues: [] as string[], imported: false };
  if (!recipe)
    return {
      editor: {
        layers: [],
        properties: [],
        differences: [],
        exceptions: [],
        notAllowed: [],
      },
      issues: [] as string[],
      imported: false,
    } satisfies {
      editor: ComponentEditorData;
      issues: string[];
      imported: boolean;
    };
  // Fixed ids keep the preview stable between renders of unsaved imports.
  let next = 0;
  const imported = importComponent(record, recipe, () => `imported-${++next}`);
  return { ...imported, imported: true };
}

const valueName = (property: OptionProperty, value: OptionValue) =>
  property.kind === "boolean"
    ? value
    : (property.options.find((option) => option.id === value)?.name ??
      String(value));

/**
 * The recipe with Style values for one selection. Each Style value is the
 * lowest-priority entry of its prop, so every authored entry still wins.
 */
function withStyles(
  recipe: JsonObject,
  layerParts: ReadonlyMap<string, string>,
  names: ReadonlyMap<string, string>,
  fields: ReturnType<typeof styleBase>["fields"],
): { recipe: JsonObject; issues: string[] } {
  if (!fields.size) return { recipe, issues: [] };
  const next = structuredClone(recipe);
  const parts = next.parts as Record<string, JsonObject>;
  const issues: string[] = [];
  for (const [key, entry] of fields) {
    const [path, field] = key.split("|");
    const name = layerParts.get(path) ?? names.get(path.split("/").pop()!);
    const part = name ? parts[name] : undefined;
    if (!part || typeof part !== "object") {
      issues.push(
        `${entry.styleName}: a painted layer is not in the recipe yet, so it is not drawn.`,
      );
      continue;
    }
    prependEntries(part, {
      [field.slice(RECIPE_FIELD_PREFIX.length)]: entry.value as JsonObject,
    });
  }
  return { recipe: next, issues };
}

/** Resolves one Structure for a sample: its own option ids -> values. */
export type StructureResolver = (
  structureId: string,
  size: string,
  selection: Selection,
) =>
  | { status: "ready"; value: ResolvedComposition }
  | { status: "error"; error: string };

/** Resolved Structure values for one selection, by part name. */
export interface StructureValues {
  /** Recipe prop values per part, in the order they are applied. */
  values: Map<string, Record<string, JsonValue>>;
  /** Parts a Structure hides for this selection. */
  hidden: Set<string>;
  issues: string[];
}

/** Each Structure layer's resolved values and hidden elements for one selection. */
export function structureValues(
  editor: ComponentEditorData,
  layerParts: ReadonlyMap<string, string>,
  names: ReadonlyMap<string, string>,
  structures: { lookup: StructureLookup; resolve: StructureResolver },
  catalog: StructureCatalog,
  selection: Selection,
  size: string,
): StructureValues {
  const out: StructureValues = {
    values: new Map(),
    hidden: new Set(),
    issues: [],
  };
  const { issues } = out;
  // An earlier layer's value wins, as it did when each was prepended in turn.
  const add = (part: string, props: Record<string, JsonValue>) =>
    out.values.set(part, { ...props, ...out.values.get(part) });
  const layers = layerEntries(editor.layers).flatMap(({ path, layer }) =>
    layer.kind === "structureReference" && layerParts.has(path)
      ? [{ path, layer }]
      : [],
  );
  const shown = visibility(editor, selection);
  issues.push(...shown.issues);
  for (const path of shown.hiddenLayers) {
    const part = layerParts.get(path);
    if (part) out.hidden.add(part);
  }
  for (const { path, layer } of layers) {
    const name = layerParts.get(path)!;
    const picked = splitStructureSize(
      structureSelection(layer, catalog, selection),
    );
    // A layer that leaves Size alone draws the sample's size.
    const ownSize = layer.settings[STRUCTURE_SIZE_PROPERTY_ID]
      ? picked.size
      : undefined;
    const result = structures.resolve(
      layer.structureId,
      ownSize ?? size,
      picked.options,
    );
    if (result.status === "error") {
      issues.push(`${name}: ${result.error}`);
      continue;
    }
    const resolved = result.value;
    issues.push(...resolved.issues);
    const nodes = resolvedStructureParts(resolved, layer, names, () =>
      issues.push(
        `${name}: a shown Structure element has no part name, so it is not drawn.`,
      ),
    );
    const authored = structures.lookup(layer.structureId);
    const visible = new Set(allNodes(nodes).map((node) => node.name));
    const skeleton = authored
      ? allNodes(
          authoredStructureParts(authored, layer, names, structures.lookup),
        )
      : [];
    const hidden = skeleton
      .map((node) => node.name)
      .filter((part) => !visible.has(part));
    for (const part of hidden) out.hidden.add(part);
    add(name, structureRecipeProps(resolved.resolved.styles, "box"));
    for (const node of allNodes(nodes))
      if (node.styles)
        add(node.name, structureRecipeProps(node.styles, node.kind));
  }
  return out;
}

/**
 * The recipe with each Structure layer's resolved values for one selection.
 * Like Style values, they are the lowest-priority entries, so authored
 * entries win. Elements the Structure hides for this selection are dropped.
 */
function withStructures(
  recipe: JsonObject,
  resolved: StructureValues,
): { recipe: JsonObject; issues: string[] } {
  if (!resolved.values.size && !resolved.hidden.size)
    return { recipe, issues: resolved.issues };
  const next = structuredClone(recipe);
  const parts = next.parts as Record<string, JsonObject>;
  for (const part of Object.values(parts))
    if (Array.isArray(part?.children))
      part.children = part.children.filter(
        (child) => typeof child !== "string" || !resolved.hidden.has(child),
      );
  for (const [name, props] of resolved.values)
    if (parts[name]) prependEntries(parts[name], valueEntries(props));
  return { recipe: next, issues: resolved.issues };
}

/** Size keys of the recipe's size scale. */
export const recipeSizes = (recipe: JsonObject) =>
  recipe.sizeScale &&
  typeof recipe.sizeScale === "object" &&
  !Array.isArray(recipe.sizeScale)
    ? Object.keys(recipe.sizeScale)
    : [];

/** Renderer options for a selection: option names, then legacy state options. */
export function sampleOptions(
  properties: readonly OptionProperty[],
  selection: Selection,
) {
  const options: Record<string, string | boolean> = {};
  for (const property of properties)
    if (property.id in selection)
      options[property.name] = valueName(property, selection[property.id]);
  Object.assign(options, selectionToLegacyOptions(selection));
  return options;
}

/** The size a sample draws: its size option when the recipe has it, else medium. */
export function sampleSize(
  sizes: readonly string[],
  options: Record<string, string | boolean>,
) {
  const requested = typeof options.size === "string" ? options.size : "m";
  const size = !sizes.length || sizes.includes(requested) ? requested : "m";
  return { size, requested };
}

export const valueLabel = (property: OptionProperty, value: OptionValue) =>
  property.kind === "boolean"
    ? value
      ? "On"
      : "Off"
    : String(valueName(property, value));

export const selectionLabel = (
  properties: readonly OptionProperty[],
  selection: Selection,
) =>
  properties
    .filter((property) => property.id in selection)
    .map(
      (property) =>
        `${property.name}: ${valueLabel(property, selection[property.id])}`,
    )
    .join(", ");

export function componentEditorSamples(
  record: Pick<ComponentRecord, "identities" | "declaration">,
  editor: ComponentEditorData,
  base: JsonObject | undefined,
  request: {
    view: ComponentEditorView;
    selection?: Selection;
    catalog?: StructureCatalog;
    /** Combined Styles the editor's links resolve against. */
    styles?: StyleLinkContext;
    /** Resolves Structure layers; without it they draw only their saved recipe entries. */
    structures?: { lookup: StructureLookup; resolve: StructureResolver };
  },
): EditorSamples {
  const { recipe, issues, layerParts } = projectComponentRecipe(
    record,
    editor,
    base,
    request.structures?.lookup,
  );
  const names = partNames(record);
  const styled = !!request.styles && !!editor.styles?.length;
  // Options a structure layer includes are component properties too (D6).
  const properties = request.catalog
    ? allProperties(editor, request.catalog)
    : editor.properties;
  if (request.catalog) issues.push(...settingIssues(editor, request.catalog));
  const componentProperties = properties.filter(
    (property) => !isStateAxisProperty(property),
  );
  const shown = { ...defaultSelection(properties), ...request.selection };
  const sizes = recipeSizes(recipe);
  const sample = (
    key: string,
    column: string,
    label: string,
    selection: Selection,
  ): EditorSample => {
    const options = sampleOptions(componentProperties, selection);
    const { size, requested } = sampleSize(sizes, options);
    const allowed = isAllowed(editor.notAllowed, selection);
    const style = styled
      ? styleBase(editor, selection, request.styles!)
      : undefined;
    const values = request.structures
      ? structureValues(
          editor,
          layerParts,
          names,
          request.structures,
          request.catalog ?? (() => []),
          selection,
          size,
        )
      : undefined;
    const structured = values
      ? withStructures(recipe, values)
      : { recipe, issues: [] };
    const linkIssues: string[] = [];
    const linked = replaceSameAs(structured.recipe, (item) => {
      const value = values && sameAsValue(item.link, layerParts, values.values);
      if (value !== undefined) return [followed(item.entry, value)];
      linkIssues.push(
        `${item.part}: its ${item.prop} follows a part with no Structure value here, so that value is not drawn.`,
      );
      return [];
    });
    const drawn = style
      ? withStyles(linked, layerParts, names, style.fields)
      : { recipe: linked, issues: [] };
    return {
      key,
      column,
      label,
      selection,
      blocked: !allowed.allowed,
      preview: {
        activePropertyId: null,
        indentationLevel: 0,
        options: Object.fromEntries(
          Object.entries(selection).filter(
            ([, value]) => typeof value === "string",
          ),
        ) as Record<string, string>,
        booleans: Object.fromEntries(
          Object.entries(selection).filter(
            ([, value]) => typeof value === "boolean",
          ),
        ) as Record<string, boolean>,
      },
      recipe: drawn.recipe,
      options,
      states: selectionToRenderStates(selection),
      size,
      issues: [
        ...(style?.issues ?? []),
        ...structured.issues,
        ...linkIssues,
        ...drawn.issues,
        ...(size !== requested
          ? [`The recipe has no size "${requested}"; this preview uses medium.`]
          : []),
        ...[...allowed.blockedBy, ...allowed.advisory].map(
          (rule) => rule.description ?? "A not-allowed rule applies.",
        ),
      ],
      sources: {},
      effects: {},
    };
  };
  if (request.view === "design") {
    const samples = [sample("main", "", "Design", shown)];
    for (const property of componentProperties)
      for (const value of propertyValues(property))
        samples.push(
          sample(
            `${property.id}=${String(value)}`,
            property.name,
            valueLabel(property, value),
            { ...shown, [property.id]: value },
          ),
        );
    return { samples, issues };
  }
  if (request.view === "playground") {
    const draw = (selection: Selection) =>
      sample(
        selectionKey(selection),
        "",
        selectionLabel(properties, selection),
        selection,
      );
    return {
      samples:
        combinationCount(properties) <= PLAYGROUND_LIMIT
          ? combinations(
              properties.filter((property) => propertyValues(property).length),
            ).map(draw)
          : [draw(shown)],
      issues,
    };
  }
  const all = combinations(componentProperties);
  if (all.length > GRID_LIMIT)
    issues.push(
      `The Grid shows the first ${GRID_LIMIT} of ${all.length} combinations.`,
    );
  return {
    samples: all
      .slice(0, GRID_LIMIT)
      .map((selection) =>
        sample(
          JSON.stringify(selection),
          "",
          selectionLabel(properties, selection),
          selection,
        ),
      ),
    issues,
  };
}
