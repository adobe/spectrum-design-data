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
import type { ComponentRecord, JsonObject } from "./model";
import {
  partNames,
  projectComponentRecipe,
  RECIPE_FIELD_PREFIX,
} from "./recipeProjection";
import { styleBase, type StyleLinkContext } from "./styleLinks";
import {
  allProperties,
  settingIssues,
  type StructureCatalog,
} from "./settings";
import type { ComponentVisualSample } from "./visualProjection";
import {
  isStateAxisProperty,
  selectionToLegacyOptions,
  selectionToRenderStates,
} from "./interactionAxes";

export type ComponentEditorView = "design" | "grid";
/** The Grid draws at most this many combinations. */
export const GRID_LIMIT = 512;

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
  names: ReadonlyMap<string, string>,
  fields: ReturnType<typeof styleBase>["fields"],
): { recipe: JsonObject; issues: string[] } {
  if (!fields.size) return { recipe, issues: [] };
  const next = structuredClone(recipe);
  const parts = next.parts as Record<string, JsonObject>;
  const issues: string[] = [];
  for (const [key, entry] of fields) {
    const [path, field] = key.split("|");
    const name = names.get(path.split("/").pop()!);
    const part = name ? parts[name] : undefined;
    if (!part || typeof part !== "object") {
      issues.push(
        `${entry.styleName}: a painted layer is not in the recipe yet, so it is not drawn.`,
      );
      continue;
    }
    const prop = field.slice(RECIPE_FIELD_PREFIX.length);
    const props = (part.props ??= {}) as JsonObject;
    const current = props[prop];
    props[prop] = [
      { ...(entry.value as JsonObject), priority: -1 },
      ...(current === undefined
        ? []
        : Array.isArray(current)
          ? current
          : [current]),
    ];
  }
  return { recipe: next, issues };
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
  },
): EditorSamples {
  const { recipe, issues } = projectComponentRecipe(record, editor, base);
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
  const sizes =
    recipe.sizeScale &&
    typeof recipe.sizeScale === "object" &&
    !Array.isArray(recipe.sizeScale)
      ? Object.keys(recipe.sizeScale)
      : [];
  const sample = (
    key: string,
    column: string,
    label: string,
    selection: Selection,
  ): EditorSample => {
    const options: Record<string, string | boolean> = {};
    for (const property of componentProperties)
      if (property.id in selection)
        options[property.name] = valueName(property, selection[property.id]);
    Object.assign(options, selectionToLegacyOptions(selection));
    const requested = typeof options.size === "string" ? options.size : "m";
    const size = !sizes.length || sizes.includes(requested) ? requested : "m";
    const allowed = isAllowed(editor.notAllowed, selection);
    const style = styled
      ? styleBase(editor, selection, request.styles!)
      : undefined;
    const drawn = style
      ? withStyles(recipe, names, style.fields)
      : { recipe, issues: [] };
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
