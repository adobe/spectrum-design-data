// Copyright 2026 Adobe. All rights reserved.
import type { VariantOption } from "../option-groups/model";
import {
  booleanOverrideKey,
  isOverrideKey,
  structureEditor,
  resolveStructureOptions,
  type StructureEditorData,
  type StructureOptionOverrides,
  type StructurePreviewState,
} from "./variants";
import { structureSelection, type Structure } from "./model";
import type { StructureInsertionContext } from "./children";
import { STRUCTURE_TERM_IDS } from "./vocabulary";
import { withLayoutConfiguration } from "./configuration";
import type { EditScope } from "../edit-session/editScope";
export {
  renameVariantOption,
  renameVariantProperty,
  variantNameTermRequest,
} from "../option-groups/naming";

export function reorderLayers(
  order: readonly string[],
  moving: ReadonlySet<string>,
  target: string,
  position: "before" | "after",
) {
  if (!order.includes(target) || moving.has(target))
    throw new Error("Choose another layer as the reorder destination.");
  if (!moving.size || [...moving].some((id) => !order.includes(id)))
    throw new Error("A dragged layer is no longer available.");
  const kept = order.filter((id) => !moving.has(id));
  const index = kept.indexOf(target) + (position === "after" ? 1 : 0);
  return [
    ...kept.slice(0, index),
    ...order.filter((id) => moving.has(id)),
    ...kept.slice(index),
  ];
}

export function planLayerInsertion(
  structure: Structure,
  index: number,
  expected?: StructureInsertionContext,
  preview?: StructurePreviewState,
) {
  const resolved = resolveStructureOptions(structure, preview);
  if (resolved.issues.length) throw new Error(resolved.issues.join(" "));
  const visible = (resolved.structure.elements ?? []).map((child) => child.id);
  if (!Number.isInteger(index) || index < 0 || index > visible.length)
    throw new Error("The insertion location is no longer available.");
  const direction = structureSelection(resolved.structure, "direction");
  const column =
    direction &&
    "value" in direction &&
    direction.value.kind === "term" &&
    direction.value.termId === STRUCTURE_TERM_IDS.vertical;
  if (
    expected &&
    (expected.direction !== (column ? "vertical" : "horizontal") ||
      expected.childIds.length !== visible.length ||
      expected.childIds.some((id, position) => id !== visible[position]))
  )
    throw new Error(
      "The Structure changed while its picker was open. Choose the insertion location again.",
    );
  const shared = (structure.elements ?? []).map((child) => child.id);
  const active = activeVariant(
    structure,
    preview?.activePropertyId ?? null,
    preview?.options ?? {},
    preview?.booleans ?? {},
  );
  const order =
    active.option && !active.isDefault
      ? (structureEditor(structure).overrides[active.option.id]?.order ??
        shared)
      : shared;
  const before = visible[index];
  const after = visible[index - 1];
  return {
    sharedIndex: before
      ? shared.indexOf(before)
      : after
        ? shared.indexOf(after) + 1
        : shared.length,
    optionId: active.option && !active.isDefault ? active.option.id : undefined,
    order,
    optionIndex: before
      ? order.indexOf(before)
      : after
        ? order.indexOf(after) + 1
        : order.length,
  };
}

export function editorAfterLayerInsertion(
  structure: Structure,
  plan: ReturnType<typeof planLayerInsertion>,
  childId: string,
) {
  const editor = structureEditor(structure);
  if (!plan.optionId) return editor;
  const order = [...plan.order];
  order.splice(plan.optionIndex, 0, childId);
  return updateOptionOverrides(editor, plan.optionId, {
    ...editor.overrides[plan.optionId],
    order,
  });
}

export function activeVariant(
  structure: Structure,
  propertyId: string | null,
  selections: Record<string, string>,
  booleans: Record<string, boolean> = {},
) {
  const editor = structureEditor(structure);
  const selected = editor.properties.find((item) => item.id === propertyId);
  if (selected?.kind === "boolean") {
    const value = booleans[selected.id] ?? selected.defaultValue;
    const id = booleanOverrideKey(selected.id, value);
    return {
      property: selected,
      option: { id, name: value ? "On" : "Off" },
      // The default value edits the base unless it already has differences.
      isDefault: value === selected.defaultValue && !editor.overrides[id],
    };
  }
  const property = selected?.kind === "variant" ? selected : undefined;
  const option = property?.options.find(
    (item) => item.id === (selections[property.id] ?? property.defaultOptionId),
  );
  return {
    property,
    option,
    isDefault: !property || option?.id === property.defaultOptionId,
  };
}

export function updateOptionOverrides(
  editor: StructureEditorData,
  optionId: string,
  patch: StructureOptionOverrides,
): StructureEditorData {
  if (!isOverrideKey(editor, optionId))
    throw new Error("Choose a non-default option before saving differences.");
  return { ...editor, overrides: { ...editor.overrides, [optionId]: patch } };
}

/**
 * Applies a change to the option differences an option or nested-layout scope
 * targets. Base edits change authored layers directly, so they are not handled here.
 */
export function withScopedOverrides(
  editor: StructureEditorData,
  scope: Exclude<EditScope, { kind: "base" }>,
  change: (current: StructureOptionOverrides) => StructureOptionOverrides,
): StructureEditorData {
  if (scope.kind === "option")
    return updateOptionOverrides(
      editor,
      scope.optionId,
      change(editor.overrides[scope.optionId] ?? {}),
    );
  const configuration = editor.layouts?.[scope.path];
  return withLayoutConfiguration(editor, scope.path, {
    ...configuration,
    overrides: {
      ...configuration?.overrides,
      [scope.optionId]: change(
        configuration?.overrides?.[scope.optionId] ?? {},
      ),
    },
  });
}

export function duplicateVariantOption(
  editor: StructureEditorData,
  propertyId: string,
  sourceId: string,
  option: VariantOption,
): StructureEditorData {
  const property = editor.properties.find((item) => item.id === propertyId);
  if (
    !property ||
    property.kind !== "variant" ||
    !property.options.some((item) => item.id === sourceId)
  )
    throw new Error("The selected variant option is unavailable.");
  if (
    editor.properties.some(
      (item) =>
        item.id === option.id ||
        (item.kind === "variant" &&
          item.options.some((entry) => entry.id === option.id)),
    )
  )
    throw new Error("The new option needs its own identity.");
  return {
    ...editor,
    ...(editor.layouts && {
      layouts: Object.fromEntries(
        Object.entries(editor.layouts).map(([path, configuration]) => [
          path,
          configuration.overrides?.[sourceId]
            ? {
                ...configuration,
                overrides: {
                  ...configuration.overrides,
                  [option.id]: structuredClone(
                    configuration.overrides[sourceId],
                  ),
                },
              }
            : configuration,
        ]),
      ),
    }),
    properties: editor.properties.map((item) =>
      item.id === property.id
        ? {
            ...property,
            options: [...property.options, structuredClone(option)],
          }
        : item,
    ),
    overrides: {
      ...editor.overrides,
      [option.id]: structuredClone(editor.overrides[sourceId] ?? {}),
    },
  };
}

export function removeVariantOption(
  editor: StructureEditorData,
  propertyId: string,
  optionId: string,
) {
  const property = editor.properties.find((item) => item.id === propertyId);
  if (!property || property.kind !== "variant")
    throw new Error("The variant property is unavailable.");
  if (property.defaultOptionId === optionId)
    throw new Error("The default option cannot be deleted.");
  if (!property.options.some((item) => item.id === optionId))
    throw new Error("The variant option is unavailable.");
  return {
    ...editor,
    properties: editor.properties.map((item) =>
      item.id === propertyId
        ? {
            ...property,
            options: property.options.filter(
              (option) => option.id !== optionId,
            ),
          }
        : item,
    ),
    overrides: Object.fromEntries(
      Object.entries(editor.overrides).filter(([id]) => id !== optionId),
    ),
    ...(editor.layouts && {
      layouts: Object.fromEntries(
        Object.entries(editor.layouts).map(([path, configuration]) => [
          path,
          {
            ...configuration,
            ...(configuration.overrides && {
              overrides: Object.fromEntries(
                Object.entries(configuration.overrides).filter(
                  ([id]) => id !== optionId,
                ),
              ),
            }),
            ...(configuration.semanticIdentities && {
              semanticIdentities: Object.fromEntries(
                Object.entries(configuration.semanticIdentities).filter(
                  ([id]) => id !== optionId,
                ),
              ),
            }),
          },
        ]),
      ),
    }),
  };
}

export function makeVariantOptionDefault(
  editor: StructureEditorData,
  propertyId: string,
  optionId: string,
): StructureEditorData {
  const property = editor.properties.find((item) => item.id === propertyId);
  if (
    !property ||
    property.kind !== "variant" ||
    !property.options.some((option) => option.id === optionId)
  )
    throw new Error("The selected variant option is unavailable.");
  const overrides = [
    editor.overrides[optionId],
    ...Object.values(editor.layouts ?? {}).map(
      (configuration) => configuration.overrides?.[optionId],
    ),
  ];
  if (
    overrides.some(
      (override) =>
        override &&
        Object.values(override).some((value) =>
          Array.isArray(value)
            ? value.length > 0
            : value && Object.keys(value).length > 0,
        ),
    )
  )
    throw new Error(
      "Choose the default before saving differences for this option.",
    );
  return {
    ...editor,
    properties: editor.properties.map((item) =>
      item.id === propertyId
        ? { ...property, defaultOptionId: optionId }
        : item,
    ),
    overrides: Object.fromEntries(
      Object.entries(editor.overrides).filter(([id]) => id !== optionId),
    ),
  };
}

/** A layer shown only while a Boolean property has the `showWhen` value. */
export interface LayerBooleanBinding {
  propertyId: string;
  showWhen: boolean;
}

/** The Boolean whose opposite value hides `layerId`, if any. */
export function layerBooleanBinding(
  editor: StructureEditorData,
  layerId: string,
): LayerBooleanBinding | null {
  for (const property of editor.properties) {
    if (property.kind !== "boolean") continue;
    for (const value of [false, true]) {
      const override = editor.overrides[booleanOverrideKey(property.id, value)];
      if (override?.visibility?.[layerId] === false)
        return { propertyId: property.id, showWhen: !value };
    }
  }
  return null;
}

/**
 * Shows `layerId` only while a Boolean has the `showWhen` value, stored as an
 * ordinary priority-1 Boolean difference that hides it otherwise. `null`
 * removes the Boolean-driven hiding. Other differences are kept.
 */
export function bindLayerToBoolean(
  editor: StructureEditorData,
  layerId: string,
  binding: LayerBooleanBinding | null,
): StructureEditorData {
  if (
    binding &&
    !editor.properties.some(
      (item) => item.kind === "boolean" && item.id === binding.propertyId,
    )
  )
    throw new Error("The boolean property is unavailable.");
  const overrides = { ...editor.overrides };
  for (const property of editor.properties) {
    if (property.kind !== "boolean") continue;
    for (const value of [false, true]) {
      const key = booleanOverrideKey(property.id, value);
      const current = overrides[key];
      if (current?.visibility?.[layerId] !== false) continue;
      const visibility = { ...current.visibility };
      delete visibility[layerId];
      const { visibility: _old, priority, ...rest } = current;
      const next: StructureOptionOverrides = {
        ...rest,
        ...(Object.keys(visibility).length && { visibility }),
      };
      if (Object.keys(next).length)
        overrides[key] = {
          ...next,
          ...(priority !== undefined && { priority }),
        };
      else delete overrides[key];
    }
  }
  const visibility = { ...editor.visibility };
  if (binding) {
    const key = booleanOverrideKey(binding.propertyId, !binding.showWhen);
    const current = overrides[key] ?? {};
    overrides[key] = {
      ...current,
      priority: Math.max(current.priority ?? 0, 1),
      visibility: { ...current.visibility, [layerId]: false },
    };
    // A base hide would win over every Boolean value, so the binding owns it.
    delete visibility[layerId];
  }
  return { ...editor, visibility, overrides };
}

export function removeBooleanProperty(
  editor: StructureEditorData,
  propertyId: string,
) {
  if (
    !editor.properties.some(
      (item) => item.id === propertyId && item.kind === "boolean",
    )
  )
    throw new Error("The boolean property is unavailable.");
  const keys = new Set([
    booleanOverrideKey(propertyId, true),
    booleanOverrideKey(propertyId, false),
  ]);
  const withoutKeys = <T>(entries: { [key: string]: T }) =>
    Object.fromEntries(
      Object.entries(entries).filter(([key]) => !keys.has(key)),
    );
  return {
    ...editor,
    properties: editor.properties.filter((item) => item.id !== propertyId),
    overrides: withoutKeys(editor.overrides),
    ...(editor.layouts && {
      layouts: Object.fromEntries(
        Object.entries(editor.layouts).map(([path, configuration]) => [
          path,
          {
            ...configuration,
            ...(configuration.overrides && {
              overrides: withoutKeys(configuration.overrides),
            }),
          },
        ]),
      ),
    }),
  };
}

export function restoreEditorRemoval(
  current: StructureEditorData,
  before: StructureEditorData,
  after: StructureEditorData,
): StructureEditorData {
  const next = structuredClone(current);
  for (const [path, configuration] of Object.entries(before.layouts ?? {})) {
    const remaining = after.layouts?.[path];
    if (JSON.stringify(configuration) === JSON.stringify(remaining)) continue;
    next.layouts ??= {};
    if (!remaining) {
      if (next.layouts[path])
        throw new Error("A later edit changed this layout configuration.");
      next.layouts[path] = structuredClone(configuration);
      continue;
    }
    const restored = restoreEditorRemoval(
      {
        properties: [],
        visibility: {},
        overrides: {},
        ...next.layouts[path],
      },
      {
        properties: [],
        visibility: {},
        overrides: {},
        ...configuration,
      },
      {
        properties: [],
        visibility: {},
        overrides: {},
        ...remaining,
      },
    );
    next.layouts[path] = {
      ...next.layouts[path],
      ...(configuration.overrides && { overrides: restored.overrides }),
      ...(restored.semanticIdentities && {
        semanticIdentities: restored.semanticIdentities,
      }),
    };
  }
  for (const [index, property] of before.properties.entries()) {
    const remaining = after.properties.find((item) => item.id === property.id);
    if (!remaining) {
      if (next.properties.some((item) => item.id === property.id))
        throw new Error("This property has already been restored.");
      next.properties.splice(index, 0, structuredClone(property));
    } else if (property.kind === "variant" && remaining.kind === "variant") {
      if (
        property.options.every((option) =>
          remaining.options.some((item) => item.id === option.id),
        )
      )
        continue;
      const target = next.properties.find((item) => item.id === property.id);
      if (!target || target.kind !== "variant")
        throw new Error("The variant property was removed after this option.");
      for (const [optionIndex, option] of property.options.entries()) {
        if (remaining.options.some((item) => item.id === option.id)) continue;
        if (target.options.some((item) => item.id === option.id))
          throw new Error("This option has already been restored.");
        target.options.splice(optionIndex, 0, structuredClone(option));
      }
    }
  }
  for (const id of Object.keys(before.overrides)) {
    if (Object.hasOwn(after.overrides, id)) continue;
    if (Object.hasOwn(next.overrides, id))
      throw new Error(
        "A later edit changed this option. Undo cannot overwrite it.",
      );
  }
  for (const [id, override] of Object.entries(before.overrides))
    if (!Object.hasOwn(after.overrides, id)) {
      next.overrides[id] = structuredClone(override);
      if (before.semanticIdentities?.[id]) {
        next.semanticIdentities ??= {};
        next.semanticIdentities[id] = structuredClone(
          before.semanticIdentities[id],
        );
      }
    }
  return next;
}
