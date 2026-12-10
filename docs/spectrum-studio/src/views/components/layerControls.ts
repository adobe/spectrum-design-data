// Copyright 2026 Adobe. All rights reserved.
// Adapts one layer's recipe fields to the shared AppearanceControls, so the
// component editor edits layout with the same controls as Structures. Every
// edit is a difference for the chosen target; nothing shared is changed.
// `justify` places content across (left to right) and `align` down, as the
// component-visuals spec reads them for rows, stacks and grids.
import type { TokenComboBoxOption } from "../../components/fields/TokenComboBox";
import type {
  AppearanceField,
  AppearanceSlot,
} from "../../panels/design/AppearanceControls";
import {
  fieldLabel,
  fieldReader,
  fieldValues,
  plainValue,
  resetField,
  setFieldValue,
  valueText,
} from "../../features/components/editorFields";
import type {
  ComponentEditorData,
  ComponentLayer,
  DifferenceTarget,
  Selection,
} from "../../features/components/editorModel";
import type { JsonValue } from "../../features/components/model";
import { recipeField } from "../../features/components/recipeProjection";
import type { StructureNumberLiteral } from "../../features/structures/model";
import { STRUCTURE_TERM_IDS as terms } from "../../features/structures/vocabulary";

/** The recipe prop each shared control edits. */
export const SLOT_PROPS = {
  direction: "direction",
  horizontal: "justify",
  vertical: "align",
  width: "width",
  height: "height",
  minWidth: "minWidth",
  minHeight: "minHeight",
  gap: "gap",
  paddingTop: "paddingBlockStart",
  paddingRight: "paddingInlineEnd",
  paddingBottom: "paddingBlockEnd",
  paddingLeft: "paddingInlineStart",
  radiusTopLeft: "cornerRadiusStartStart",
  radiusTopRight: "cornerRadiusStartEnd",
  radiusBottomRight: "cornerRadiusEndEnd",
  radiusBottomLeft: "cornerRadiusEndStart",
  fontSize: "fontSize",
  lineHeight: "lineHeight",
} as const satisfies Partial<Record<AppearanceSlot, string>>;
export type LayerSlot = keyof typeof SLOT_PROPS;

const RADIUS = [
  "radiusTopLeft",
  "radiusTopRight",
  "radiusBottomRight",
  "radiusBottomLeft",
] as const;
const PADDING = [
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
] as const;
const BOX_SLOTS: readonly LayerSlot[] = [
  "direction",
  "horizontal",
  "vertical",
  "width",
  "height",
  "minWidth",
  "minHeight",
  "gap",
  ...PADDING,
  ...RADIUS,
];
const KIND_SLOTS: Record<string, readonly LayerSlot[]> = {
  layout: BOX_SLOTS,
  text: ["fontSize", "lineHeight"],
  visual: ["width", "height", "minWidth", "minHeight"],
};

/** Recipe keywords and the shared control's term ids. */
const KEYWORDS: Partial<Record<LayerSlot, Record<string, string>>> = {
  direction: { row: terms.horizontal, column: terms.vertical },
  horizontal: { start: terms.left, center: terms.center, end: terms.right },
  vertical: { start: terms.top, center: terms.middle, end: terms.bottom },
};

/** Every recipe field the shared controls cover, including the shared radius. */
export const CONTROLLED_FIELDS = new Set([
  ...Object.values(SLOT_PROPS).map(recipeField),
  recipeField("cornerRadius"),
]);

const slotFields = (slot: LayerSlot) =>
  slot.startsWith("radius")
    ? [recipeField(SLOT_PROPS[slot]), recipeField("cornerRadius")]
    : [recipeField(SLOT_PROPS[slot])];

const option = (value: JsonValue): TokenComboBoxOption => ({
  id: JSON.stringify(value),
  kind: plainValue(value) === undefined ? "token" : "preset",
  name: valueText(value),
  displayValue: valueText(value),
});

/** Which shared controls a layer shows: its kind's slots and any it already sets. */
export function layerSlots(
  editor: ComponentEditorData,
  path: string,
  layer: ComponentLayer,
): LayerSlot[] {
  const kind = layer.kind === "structureReference" ? "" : layer.kind;
  const used = new Set(
    editor.differences
      .filter((item) => item.layer === path)
      .map((item) => item.field),
  );
  const chosen = new Set(
    (Object.keys(SLOT_PROPS) as LayerSlot[]).filter(
      (slot) =>
        KIND_SLOTS[kind]?.includes(slot) ||
        slotFields(slot).some((field) => used.has(field)),
    ),
  );
  // The shared padding and corner controls edit all four sides together.
  for (const group of [PADDING, RADIUS])
    if (group.some((slot) => chosen.has(slot)))
      group.forEach((slot) => chosen.add(slot));
  return (Object.keys(SLOT_PROPS) as LayerSlot[]).filter((slot) =>
    chosen.has(slot),
  );
}

/** The shared controls' fields for one layer, target and previewed combination. */
export function layerControlFields(
  editor: ComponentEditorData,
  path: string,
  slots: readonly LayerSlot[],
  target: DifferenceTarget,
  selection: Selection,
): Partial<Record<AppearanceSlot, AppearanceField>> {
  const read = fieldReader(editor, path, target, selection);
  return Object.fromEntries(
    slots.map((slot) => {
      const [field, fallback] = slotFields(slot);
      const value =
        read(field).value ?? (fallback ? read(fallback).value : undefined);
      const keywords = KEYWORDS[slot];
      if (keywords) {
        const keyword = value === undefined ? undefined : plainValue(value);
        return [
          slot,
          {
            label: fieldLabel(field),
            options: [],
            selectedKey: keywords[String(keyword)] ?? null,
          },
        ];
      }
      const options = fieldValues(editor, path, slotFields(slot)).map(option);
      if (
        value !== undefined &&
        !options.some((item) => item.id === JSON.stringify(value))
      )
        options.push(option(value));
      const number = value === undefined ? undefined : plainValue(value);
      return [
        slot,
        {
          label: fieldLabel(field),
          options,
          selectedKey: value === undefined ? null : JSON.stringify(value),
          customValue: {
            displayValue: typeof number === "number" ? `${number}` : "",
            unit: "px",
          },
        },
      ];
    }),
  );
}

const slotValue = (
  slot: LayerSlot,
  change: string | StructureNumberLiteral,
): JsonValue => {
  if (typeof change !== "string") return { value: change.value };
  const keywords = KEYWORDS[slot];
  if (keywords) {
    const keyword = Object.keys(keywords).find(
      (key) => keywords[key] === change,
    );
    if (!keyword) throw new Error("Choose one of the listed options.");
    return { value: keyword };
  }
  return JSON.parse(change) as JsonValue;
};

/** Applies shared-control changes as differences for exactly this target. */
export function applyLayerControlChanges(
  editor: ComponentEditorData,
  path: string,
  target: DifferenceTarget,
  changes: Partial<
    Record<AppearanceSlot, string | null | StructureNumberLiteral>
  >,
  newId: () => string,
): ComponentEditorData {
  const set = (
    current: ComponentEditorData,
    field: string,
    value: JsonValue | null,
  ) =>
    value === null
      ? resetField(current, { layer: path, field, target })
      : setFieldValue(current, { layer: path, field, target, value }, newId);
  const entries = (
    Object.entries(changes) as [
      LayerSlot,
      string | null | StructureNumberLiteral,
    ][]
  ).filter(([slot]) => slot in SLOT_PROPS);
  const radius = entries.filter(([slot]) =>
    (RADIUS as readonly string[]).includes(slot),
  );
  let next = editor;
  // All four corners at once is one corner radius, so the corners follow it.
  if (radius.length === RADIUS.length) {
    const values = radius.map(([slot, change]) =>
      change === null ? null : JSON.stringify(slotValue(slot, change)),
    );
    if (values.every((value) => value === values[0])) {
      next = set(
        next,
        recipeField("cornerRadius"),
        values[0] === null ? null : (JSON.parse(values[0]) as JsonValue),
      );
      for (const slot of RADIUS)
        next = set(next, recipeField(SLOT_PROPS[slot]), null);
      return entries
        .filter(([slot]) => !(RADIUS as readonly string[]).includes(slot))
        .reduce(
          (current, [slot, change]) =>
            set(
              current,
              recipeField(SLOT_PROPS[slot]),
              change === null ? null : slotValue(slot, change),
            ),
          next,
        );
    }
  }
  return entries.reduce(
    (current, [slot, change]) =>
      set(
        current,
        recipeField(SLOT_PROPS[slot]),
        change === null ? null : slotValue(slot, change),
      ),
    next,
  );
}

/** Controlled fields the chosen target changes itself, for a single reset. */
export function ownControlledFields(
  editor: ComponentEditorData,
  path: string,
  target: DifferenceTarget,
) {
  const key = JSON.stringify(target);
  return [
    ...new Set(
      editor.differences
        .filter(
          (item) =>
            item.layer === path &&
            CONTROLLED_FIELDS.has(item.field) &&
            JSON.stringify(item.target) === key,
        )
        .map((item) => item.field),
    ),
  ];
}
