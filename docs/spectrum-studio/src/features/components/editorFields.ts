// Copyright 2026 Adobe. All rights reserved.
// What the Settings panel shows for one layer: every recipe field the layer
// has, its value for the previewed combination, which target it comes from,
// and whether the chosen target has its own change. Editing and resetting
// add or remove the difference for exactly that target; nothing is copied.
import type { OptionProperty } from "../option-groups/model";
import type {
  ComponentEditorData,
  Difference,
  DifferenceTarget,
  Selection,
} from "./editorModel";
import { exceptionsById, targetSelection } from "./differences";
import { RECIPE_FIELD_PREFIX } from "./recipeProjection";
import { fieldKey, resolveDifferences, VISIBLE_FIELD } from "./resolve";
import type { JsonValue } from "./model";
import { valueLabel } from "./editorSamples";
import { sameAs } from "./structureParts";
import type { StyleBaseValue } from "./styleLinks";

const LAYOUT_FIELDS =
  /^(direction|align|justify|wrap|gap|padding|margin|width|height|min|max|inset|position)/i;

export interface FieldRow {
  field: string;
  label: string;
  group: "layout" | "appearance";
  /** The value for the previewed combination, as text. */
  text: string;
  /** Where the value comes from, such as "All variations" or "size: S". */
  source: string;
  /** The chosen target has its own change for this field. */
  own: boolean;
  /** A plain number or text, which the panel can edit directly. */
  editable: string | number | undefined;
}

const sameTarget = (left: DifferenceTarget, right: DifferenceTarget) =>
  JSON.stringify(left) === JSON.stringify(right);

export function targetLabel(
  editor: ComponentEditorData,
  target: DifferenceTarget,
) {
  if (target.kind === "all") return "All variations";
  if (target.kind === "exception")
    return (
      editor.exceptions.find((item) => item.id === target.exceptionId)?.name ??
      "A removed exception"
    );
  const property = editor.properties.find(
    (item) => item.id === target.propertyId,
  );
  return property
    ? `${property.name}: ${valueLabel(property, target.value)}`
    : "A removed option";
}

/** Every place a change can apply: all variations, each option value, each exception. */
export function editorTargets(
  properties: readonly OptionProperty[],
  editor: ComponentEditorData,
): DifferenceTarget[] {
  return [
    { kind: "all" },
    ...properties.flatMap((property) =>
      (property.kind === "boolean"
        ? [true, false]
        : property.options.map((option) => option.id)
      ).map(
        (value): DifferenceTarget => ({
          kind: "option",
          propertyId: property.id,
          value,
        }),
      ),
    ),
    ...editor.exceptions.map(
      (item): DifferenceTarget => ({ kind: "exception", exceptionId: item.id }),
    ),
  ];
}

// Recipe prop names shown in the project's vocabulary (Styles use these words).
const FIELD_LABELS: Record<string, string> = {
  fill: "Background color",
  stroke: "Border color",
  strokeWidth: "Border width",
  strokeOpacity: "Border opacity",
  color: "Content color",
  typeStyle: "Text style",
  cornerRadius: "Corner radius",
};

export function fieldLabel(field: string) {
  const name = field.startsWith(RECIPE_FIELD_PREFIX)
    ? field.slice(RECIPE_FIELD_PREFIX.length)
    : field;
  if (FIELD_LABELS[name]) return FIELD_LABELS[name];
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_:]/g, " ")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const plainValue = (value: JsonValue) => {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === "value") {
      const inner = value.value;
      if (typeof inner === "number" || typeof inner === "string") return inner;
    }
  }
  return undefined;
};

export function valueText(value: JsonValue): string {
  const direct = plainValue(value);
  if (direct !== undefined) return String(direct);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const link = value.relationship;
    if (link && typeof link === "object" && !Array.isArray(link)) {
      const between =
        link.between &&
        typeof link.between === "object" &&
        !Array.isArray(link.between)
          ? ` (${String(link.between.from)} to ${String(link.between.to)})`
          : "";
      return `${String(link.property)}${between}`;
    }
    if (typeof value.token === "string") return value.token;
    const follows = sameAs(value);
    if (follows) return `Same as linked part's ${follows.prop}`;
  }
  return JSON.stringify(value);
}

/**
 * Reads fields of one layer: the chosen target's own value, or else the value
 * the previewed combination resolves to, and the target it comes from.
 */
export function fieldReader(
  editor: ComponentEditorData,
  layer: string,
  target: DifferenceTarget,
  selection: Selection,
  base: ReadonlyMap<string, StyleBaseValue> = new Map(),
) {
  const resolved = resolveDifferences(
    editor,
    selection,
    new Map([...base].map(([key, entry]) => [key, entry.value])),
  ).fields;
  const byId = new Map(editor.differences.map((item) => [item.id, item]));
  return (field: string) => {
    const key = fieldKey(layer, field);
    const winner = resolved.get(key);
    const from = winner?.differenceId
      ? byId.get(winner.differenceId)
      : undefined;
    const own = editor.differences.find(
      (item) =>
        item.layer === layer &&
        item.field === field &&
        sameTarget(item.target, target),
    );
    const style = base.get(key);
    return {
      value: own?.value ?? winner?.value,
      own: !!own,
      source: own
        ? targetLabel(editor, target)
        : from
          ? targetLabel(editor, from.target)
          : style
            ? style.styleName
            : "Not set",
    };
  };
}

/** Distinct values this layer's field has anywhere, in first-use order. */
export function fieldValues(
  editor: ComponentEditorData,
  layer: string,
  fields: readonly string[],
): JsonValue[] {
  const seen = new Map<string, JsonValue>();
  for (const item of editor.differences)
    if (item.layer === layer && fields.includes(item.field))
      seen.set(JSON.stringify(item.value), item.value);
  return [...seen.values()];
}

export function layerFieldRows(
  editor: ComponentEditorData,
  layer: string,
  target: DifferenceTarget,
  selection: Selection,
  base: ReadonlyMap<string, StyleBaseValue> = new Map(),
): FieldRow[] {
  const read = fieldReader(editor, layer, target, selection, base);
  const prefix = fieldKey(layer, "");
  const fields = [
    ...new Set([
      ...editor.differences
        .filter((item) => item.layer === layer)
        .map((item) => item.field),
      ...[...base.keys()]
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length)),
    ]),
  ].filter((field) => field.startsWith(RECIPE_FIELD_PREFIX));
  return fields
    .map((field) => {
      const { value: shown, own, source } = read(field);
      return {
        field,
        label: fieldLabel(field),
        group: LAYOUT_FIELDS.test(field.slice(RECIPE_FIELD_PREFIX.length))
          ? ("layout" as const)
          : ("appearance" as const),
        text: shown === undefined ? "Not set" : valueText(shown),
        source,
        own,
        editable: shown === undefined ? undefined : plainValue(shown),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Sets the field for exactly this target, replacing that target's change. */
export function setFieldValue(
  editor: ComponentEditorData,
  change: {
    layer: string;
    field: string;
    target: DifferenceTarget;
    value: JsonValue;
  },
  newId: () => string,
): ComponentEditorData {
  const index = editor.differences.findIndex((item) =>
    matchesChange(item, change),
  );
  const next: Difference = {
    id: index >= 0 ? editor.differences[index].id : newId(),
    target: change.target,
    layer: change.layer,
    field: change.field,
    value: change.value,
    ...(index >= 0 &&
      editor.differences[index].priority !== undefined && {
        priority: editor.differences[index].priority,
      }),
  };
  const differences = editor.differences.filter(
    (item, position) => position === index || !matchesChange(item, change),
  );
  return {
    ...editor,
    differences:
      index >= 0
        ? differences.map((item) => (item.id === next.id ? next : item))
        : [...differences, next],
  };
}

/** Removes this target's change, so the next most specific value shows. */
export function resetField(
  editor: ComponentEditorData,
  change: { layer: string; field: string; target: DifferenceTarget },
): ComponentEditorData {
  return {
    ...editor,
    differences: editor.differences.filter(
      (item) => !matchesChange(item, change),
    ),
  };
}

/**
 * Whether a layer or Structure element shows for every variation of the
 * target (not only the previewed one), and which target decides it. Layers
 * show unless a `visible` change hides them.
 */
export function layerVisibility(
  editor: ComponentEditorData,
  layer: string,
  target: DifferenceTarget,
) {
  const selection = targetSelection(target, exceptionsById(editor)) ?? {};
  const { value, own, source } = fieldReader(
    editor,
    layer,
    target,
    selection,
  )(VISIBLE_FIELD);
  return {
    shown: value !== false,
    own,
    source: value === undefined ? "Shown by default" : source,
  };
}

/**
 * Shows or hides a layer for the target. Choosing what the target would
 * inherit anyway removes its change instead of storing a copy.
 */
export function setLayerVisible(
  editor: ComponentEditorData,
  change: { layer: string; target: DifferenceTarget; shown: boolean },
  newId: () => string,
): ComponentEditorData {
  const key = {
    layer: change.layer,
    field: VISIBLE_FIELD,
    target: change.target,
  };
  const without = resetField(editor, key);
  return layerVisibility(without, change.layer, change.target).shown ===
    change.shown
    ? without
    : setFieldValue(editor, { ...key, value: change.shown }, newId);
}

const matchesChange = (
  item: Difference,
  change: { layer: string; field: string; target: DifferenceTarget },
) =>
  item.layer === change.layer &&
  item.field === change.field &&
  sameTarget(item.target, change.target);

const PREVIEW_ID = /^imported-\d+$/;

/**
 * An unsaved import uses short fixed ids so its preview stays stable; saved
 * data needs real ids. Swaps them on the first save and returns the mapping,
 * so a chosen exception target follows its exception.
 */
export function withStoredIds(
  editor: ComponentEditorData,
  newId: () => string,
) {
  const ids = new Map<string, string>();
  const swap = (id: string) => {
    if (!PREVIEW_ID.test(id)) return id;
    if (!ids.has(id)) ids.set(id, newId());
    return ids.get(id)!;
  };
  const exceptions = editor.exceptions.map((item) => ({
    ...item,
    id: swap(item.id),
  }));
  const differences = editor.differences.map((item) => ({
    ...item,
    id: swap(item.id),
    target:
      item.target.kind === "exception"
        ? { ...item.target, exceptionId: swap(item.target.exceptionId) }
        : item.target,
  }));
  const notAllowed = editor.notAllowed.map((item) => ({
    ...item,
    id: swap(item.id),
  }));
  return { editor: { ...editor, exceptions, differences, notAllowed }, ids };
}

/** Labels for the exceptions and option changes a combination picks up. */
export const exceptionNames = (
  editor: ComponentEditorData,
  selection: Selection,
) => {
  const byId = exceptionsById(editor);
  return [...byId.values()]
    .filter((item) =>
      Object.entries(item.when).every(([id, value]) => selection[id] === value),
    )
    .map((item) => item.name);
};
