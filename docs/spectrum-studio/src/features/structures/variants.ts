// Copyright 2026 Adobe. All rights reserved.
import {
  mergeClassifications,
  hasVariantTokenNaming,
  type OptionProperty,
} from "../option-groups/model";
import {
  assignStructure,
  structureSelection,
  structureGeneration,
  type Structure,
  type StructureSelection,
  type StructureSlot,
  type StructureRuleApplication,
} from "./model";
import { isLeaf } from "./children";
import { isGeneratingBinding } from "./generation";
import { elementLabel, type StructureElement } from "./elements";
import type { VariantSemanticIdentities } from "./semanticIdentity";
import { pickWinner, type Contender } from "../option-groups/precedence";

/** Legacy shape, read only to migrate into Boolean differences. */
export interface VisibilityBinding {
  propertyId: string;
  inverted: boolean;
}
export interface StructureOptionOverrides {
  /** Higher priority wins when differences overlap (D4). Defaults to 0. */
  priority?: number;
  slots?: Partial<Record<StructureSlot, StructureSelection | null>>;
  sizes?: Partial<Record<StructureSlot, string>>;
  order?: string[];
  visibility?: { [childId: string]: boolean };
  elements?: { [childId: string]: StructureElement };
}
export interface StructureLayoutConfiguration {
  semanticIdentities?: VariantSemanticIdentities;
  visibility?: { [childId: string]: boolean };
  overrides?: { [optionId: string]: StructureOptionOverrides };
}
/** One fact a local rule checks; every condition of a rule must hold. */
export type StructureRuleCondition =
  | { kind: "option"; propertyId: string; optionId: string }
  | { kind: "boolean"; propertyId: string; value: boolean }
  | { kind: "element"; childId: string; visible: boolean };
/**
 * A rule owned by one Structure (plan step 2c). "use-option" picks a variant
 * option when its conditions hold, unless that property was chosen
 * explicitly (component settings beat Structure rules). "not-allowed"
 * reports the combination. Outputs pick options only, never visibility.
 */
export interface StructureLocalRule {
  id: string;
  kind: "use-option" | "not-allowed";
  when: StructureRuleCondition[];
  use?: { propertyId: string; optionId: string };
  reason: string;
}
export interface StructureEditorData {
  rules?: StructureLocalRule[];
  layouts?: { [instancePath: string]: StructureLayoutConfiguration };
  sizes?: Partial<Record<StructureSlot, string>>;
  semanticIdentities?: VariantSemanticIdentities;
  properties: OptionProperty[];
  visibility: { [childId: string]: boolean };
  /** Keyed by variant option id, or by `booleanOverrideKey` for a Boolean value. */
  overrides: { [optionId: string]: StructureOptionOverrides };
}

/** Override key for a Boolean property's value, e.g. `abc=true`. */
export const booleanOverrideKey = (propertyId: string, value: boolean) =>
  `${propertyId}=${value}`;

/** Splits a Boolean override key; null for a variant option id. */
export function parseBooleanOverrideKey(
  key: string,
): { propertyId: string; value: boolean } | null {
  const match = /^(.+)=(true|false)$/.exec(key);
  return match ? { propertyId: match[1], value: match[2] === "true" } : null;
}

/**
 * Whether `key` can hold differences: a non-default variant option, or a value
 * of an existing Boolean property.
 */
export function isOverrideKey(editor: StructureEditorData, key: string) {
  const boolean = parseBooleanOverrideKey(key);
  if (boolean)
    return editor.properties.some(
      (item) => item.kind === "boolean" && item.id === boolean.propertyId,
    );
  return editor.properties.some(
    (item) =>
      item.kind === "variant" &&
      item.defaultOptionId !== key &&
      item.options.some((option) => option.id === key),
  );
}

/**
 * Moves legacy Boolean-to-layer bindings into ordinary Boolean differences
 * (DEBT-071). Each binding hides its layer when the Boolean has its hiding
 * value, at priority 1 so it beats variant changes. That keeps the old
 * "shown only when every rule allows it" result exactly.
 */
export function migrateVisibilityBindings<
  T extends {
    visibilityBindings?: { [childId: string]: VisibilityBinding };
    overrides?: { [optionId: string]: StructureOptionOverrides };
  },
>(editor: T): Omit<T, "visibilityBindings"> {
  const { visibilityBindings, ...rest } = editor;
  if (!visibilityBindings || !Object.keys(visibilityBindings).length)
    return rest;
  const overrides: { [optionId: string]: StructureOptionOverrides } = {
    ...rest.overrides,
  };
  for (const [childId, binding] of Object.entries(visibilityBindings)) {
    const key = booleanOverrideKey(binding.propertyId, binding.inverted);
    const current = overrides[key] ?? {};
    overrides[key] = {
      ...current,
      priority: Math.max(current.priority ?? 0, 1),
      visibility: { ...current.visibility, [childId]: false },
    };
  }
  return { ...rest, overrides } as Omit<T, "visibilityBindings">;
}
/** Migrates legacy bindings in an editor and each of its nested layouts. */
export function migrateEditorVisibilityBindings(
  editor: StructureEditorData,
): StructureEditorData {
  const migrated = migrateVisibilityBindings(
    editor as StructureEditorData & {
      visibilityBindings?: { [childId: string]: VisibilityBinding };
    },
  ) as StructureEditorData;
  if (!migrated.layouts) return migrated;
  return {
    ...migrated,
    layouts: Object.fromEntries(
      Object.entries(migrated.layouts).map(([path, layout]) => [
        path,
        migrateVisibilityBindings(
          layout as StructureLayoutConfiguration & {
            visibilityBindings?: { [childId: string]: VisibilityBinding };
          },
        ) as StructureLayoutConfiguration,
      ]),
    ),
  };
}
export interface StructurePreviewState {
  activePropertyId: string | null;
  options: Record<string, string>;
  booleans: Record<string, boolean>;
  indentationLevel: 0 | 1 | 2;
}
export const EMPTY_STRUCTURE_PREVIEW: StructurePreviewState = {
  activePropertyId: null,
  options: {},
  booleans: {},
  indentationLevel: 0,
};
export const emptyStructureEditor = (): StructureEditorData => ({
  properties: [],
  visibility: {},
  overrides: {},
});
export const structureEditor = (structure: Structure): StructureEditorData =>
  structure.editor ?? emptyStructureEditor();

export function structureVariantIssues(structure: Structure): string[] {
  const editor = structureEditor(structure);
  const issues: string[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  const children = new Set((structure.elements ?? []).map((child) => child.id));
  const options = new Set<string>();
  const checkSizes = (sizes: StructureOptionOverrides["sizes"]) => {
    for (const [key, termId] of Object.entries(sizes ?? {})) {
      const selection = structureSelection(structure, key as StructureSlot);
      if (
        !selection ||
        !("$ref" in selection) ||
        !structureGeneration(structure).sizeTermIds.includes(termId)
      )
        issues.push(
          "A binding size selection needs an available generated token and Size option.",
        );
    }
  };
  checkSizes(editor.sizes);
  for (const property of editor.properties) {
    if (ids.has(property.id))
      issues.push("Property identities must be unique.");
    ids.add(property.id);
    if (!property.name.trim()) issues.push("Give every property a name.");
    const name = property.name.trim().toLowerCase();
    if (names.has(name)) issues.push("Give every property a distinct name.");
    names.add(name);
    if (property.kind === "variant") {
      const optionNames = new Set<string>();
      const classifications = new Set<string>();
      if (
        !property.options.some(
          (option) => option.id === property.defaultOptionId,
        )
      )
        issues.push(`${property.name}: its default option is unavailable.`);
      for (const option of property.options) {
        const name = option.name.trim().toLowerCase();
        if (!name) issues.push("Give every option a name.");
        if (optionNames.has(name))
          issues.push(`${property.name}: give every option a distinct name.`);
        optionNames.add(name);
        const classification = JSON.stringify(
          Object.entries(option.classification).sort(([left], [right]) =>
            left.localeCompare(right),
          ),
        );
        if (
          Object.keys(option.classification).length &&
          classifications.has(classification)
        )
          issues.push(
            `${property.name}: choose distinct Registry assignments for each option.`,
          );
        classifications.add(classification);
        issues.push(
          ...mergeClassifications(
            property.classification,
            option.classification,
          ).issues,
        );
        if (ids.has(option.id))
          issues.push("Option identities must be unique.");
        ids.add(option.id);
        options.add(option.id);
      }
      if (editor.overrides[property.defaultOptionId])
        issues.push(
          `${property.name}: edit the shared structure instead of overriding its default option.`,
        );
    }
  }
  for (const childId of Object.keys(editor.visibility)) {
    if (!children.has(childId))
      issues.push("Visibility targets a removed layer.");
  }
  for (const [id, override] of Object.entries(editor.overrides)) {
    checkSizes(override.sizes);
    const boolean = parseBooleanOverrideKey(id);
    if (
      boolean
        ? !editor.properties.some(
            (property) =>
              property.id === boolean.propertyId && property.kind === "boolean",
          )
        : !options.has(id)
    )
      issues.push("Differences reference an unavailable option.");
    if (
      override.order &&
      (override.order.length !== children.size ||
        new Set(override.order).size !== children.size ||
        override.order.some((childId) => !children.has(childId)))
    )
      issues.push("An option's layer order does not match the shared layers.");
    for (const childId of Object.keys(override.visibility ?? {}))
      if (!children.has(childId))
        issues.push("An option's visibility targets a removed layer.");
    for (const [childId, element] of Object.entries(override.elements ?? {})) {
      const child = structure.elements?.find((item) => item.id === childId);
      if (
        !child ||
        !isLeaf(child) ||
        child.kind !== element.kind ||
        element.id !== childId
      )
        issues.push("An option cannot replace a layer's identity or type.");
    }
  }
  issues.push(...structureRuleIssues(structure));
  return issues;
}

/** Every fact a rule on this Structure can check, with a plain label. */
export function structureRuleFacts(structure: Structure) {
  const editor = structureEditor(structure);
  const facts: { condition: StructureRuleCondition; label: string }[] = [];
  for (const property of editor.properties)
    if (property.kind === "boolean")
      for (const value of [true, false])
        facts.push({
          condition: { kind: "boolean", propertyId: property.id, value },
          label: `${property.name} is ${value ? "on" : "off"}`,
        });
    else
      for (const option of property.options)
        facts.push({
          condition: {
            kind: "option",
            propertyId: property.id,
            optionId: option.id,
          },
          label: `${property.name} is ${option.name}`,
        });
  for (const child of structure.elements ?? [])
    if (isLeaf(child))
      for (const visible of [true, false])
        facts.push({
          condition: { kind: "element", childId: child.id, visible },
          label: `${elementLabel(child)} is ${visible ? "shown" : "hidden"}`,
        });
  return facts;
}

const sameCondition = (
  left: StructureRuleCondition,
  right: StructureRuleCondition,
) => JSON.stringify(left) === JSON.stringify(right);

/** One plain sentence for a rule, e.g. "When Label is hidden, use Padding: Uniform". */
export function describeStructureRule(
  structure: Structure,
  rule: StructureLocalRule,
) {
  const facts = structureRuleFacts(structure);
  const when = rule.when
    .map(
      (condition) =>
        facts.find((fact) => sameCondition(fact.condition, condition))?.label ??
        "something removed",
    )
    .join(" and ");
  if (rule.kind === "not-allowed") return `Not allowed: ${when}`;
  const property = structureEditor(structure).properties.find(
    (item) => item.id === rule.use?.propertyId,
  );
  const option =
    property?.kind === "variant"
      ? property.options.find((item) => item.id === rule.use?.optionId)
      : undefined;
  return `When ${when}, use ${property?.name ?? "a removed property"}: ${option?.name ?? "a removed option"}`;
}

/** Reports rules whose references no longer exist. */
export function structureRuleIssues(structure: Structure): string[] {
  const editor = structureEditor(structure);
  const issues: string[] = [];
  const children = new Set((structure.elements ?? []).map((child) => child.id));
  const variant = (propertyId: string, optionId: string) =>
    editor.properties.some(
      (property) =>
        property.kind === "variant" &&
        property.id === propertyId &&
        property.options.some((option) => option.id === optionId),
    );
  for (const rule of editor.rules ?? []) {
    if (!rule.reason.trim()) issues.push("Give every rule a reason.");
    if (!rule.when.length) issues.push("Give every rule a condition.");
    for (const condition of rule.when) {
      const known =
        condition.kind === "element"
          ? children.has(condition.childId)
          : condition.kind === "option"
            ? variant(condition.propertyId, condition.optionId)
            : editor.properties.some(
                (property) =>
                  property.kind === "boolean" &&
                  property.id === condition.propertyId,
              );
      if (!known)
        issues.push(`Rule "${rule.reason}" checks something removed.`);
    }
    if (
      rule.kind === "use-option" &&
      (!rule.use || !variant(rule.use.propertyId, rule.use.optionId))
    )
      issues.push(`Rule "${rule.reason}" picks an unavailable option.`);
  }
  return issues;
}

export function normalizeStructureEditorAfterReset(
  editor: Partial<StructureEditorData>,
): StructureEditorData | undefined {
  const overrides = Object.fromEntries(
    Object.entries(editor.overrides ?? {}).flatMap(([id, override]) => {
      const fields: StructureOptionOverrides = {
        ...(override.sizes &&
          Object.keys(override.sizes).length && { sizes: override.sizes }),
        ...(override.slots &&
          Object.keys(override.slots).length && { slots: override.slots }),
        ...(override.visibility &&
          Object.keys(override.visibility).length && {
            visibility: override.visibility,
          }),
        ...(override.elements &&
          Object.keys(override.elements).length && {
            elements: override.elements,
          }),
        ...(override.order && { order: override.order }),
      };
      return Object.keys(fields).length
        ? [
            [
              id,
              override.priority
                ? { priority: override.priority, ...fields }
                : fields,
            ],
          ]
        : [];
    }),
  );
  const { visibilityBindings: _legacy, ...current } = editor as Partial<
    StructureEditorData & { visibilityBindings: unknown }
  >;
  const normalized: StructureEditorData = {
    ...current,
    properties: editor.properties ?? [],
    visibility: editor.visibility ?? {},
    overrides,
  };
  return normalized.properties.length ||
    normalized.rules?.length ||
    Object.keys(normalized.visibility).length ||
    Object.keys(normalized.layouts ?? {}).length ||
    Object.keys(normalized.sizes ?? {}).length ||
    Object.keys(overrides).length
    ? normalized
    : undefined;
}

type ResolvedStructureOptions = {
  structure: Structure;
  issues: string[];
  visibility: Record<string, boolean>;
  order: string[];
  sizes: Partial<Record<StructureSlot, string>>;
  previewOnlySlots: StructureSlot[];
  /** Ids of local rules that picked an option or blocked the combination. */
  appliedRules: string[];
};

const ruleHolds = (
  rule: StructureLocalRule,
  editor: StructureEditorData,
  preview: StructurePreviewState,
  visibility: Record<string, boolean>,
) =>
  rule.when.every((condition) => {
    const property = editor.properties.find(
      (item) => "propertyId" in condition && item.id === condition.propertyId,
    );
    if (condition.kind === "element")
      return (visibility[condition.childId] !== false) === condition.visible;
    if (condition.kind === "boolean")
      return (
        property?.kind === "boolean" &&
        (preview.booleans[property.id] ?? property.defaultValue) ===
          condition.value
      );
    return (
      property?.kind === "variant" &&
      (preview.options[property.id] ?? property.defaultOptionId) ===
        condition.optionId
    );
  });

/**
 * Resolves the chosen options, then applies the Structure's local rules:
 * visibility is settled first, then rules may pick a layout option.
 */
export function resolveStructureOptions(
  structure: Structure,
  preview: StructurePreviewState = EMPTY_STRUCTURE_PREVIEW,
): ResolvedStructureOptions {
  const editor = structureEditor(structure);
  const rules = editor.rules ?? [];
  const first = resolveChosenOptions(structure, preview);
  if (!rules.length) return first;
  const options = { ...preview.options };
  const picked: string[] = [];
  const ruleIssues: string[] = [];
  for (const rule of rules) {
    if (rule.kind !== "use-option" || !rule.use) continue;
    if (preview.options[rule.use.propertyId] !== undefined) continue;
    if (!ruleHolds(rule, editor, preview, first.visibility)) continue;
    if (
      options[rule.use.propertyId] !== undefined &&
      options[rule.use.propertyId] !== rule.use.optionId
    ) {
      ruleIssues.push(
        `Two rules pick different options for the same property; "${rule.reason}" is ignored.`,
      );
      continue;
    }
    options[rule.use.propertyId] = rule.use.optionId;
    picked.push(rule.id);
  }
  const chosen = { ...preview, options };
  const result = picked.length
    ? resolveChosenOptions(structure, chosen)
    : first;
  const blocked: string[] = [];
  for (const rule of rules) {
    if (
      rule.kind === "not-allowed" &&
      ruleHolds(rule, editor, chosen, result.visibility)
    ) {
      ruleIssues.push(`Not allowed: ${rule.reason}`);
      blocked.push(rule.id);
    }
    if (
      picked.includes(rule.id) &&
      !ruleHolds(rule, editor, preview, result.visibility)
    )
      ruleIssues.push(
        `Rule "${rule.reason}" picks an option that changes what it checks.`,
      );
  }
  return {
    ...result,
    issues: [...result.issues, ...ruleIssues],
    appliedRules: [...picked, ...blocked],
  };
}

function resolveChosenOptions(
  structure: Structure,
  preview: StructurePreviewState,
): ResolvedStructureOptions {
  const editor = structureEditor(structure);
  const issues = structureVariantIssues(structure);
  const writes = new Map<
    string,
    { contender: Contender<unknown>; apply: () => void }[]
  >();
  const slots: StructureOptionOverrides["slots"] = {};
  const suppressed = new Set<StructureSlot>();
  const sizes = { ...editor.sizes };
  const previewOnlySlots = new Set<StructureSlot>();
  let order = (structure.elements ?? []).map((child) => child.id);
  const visibility = { ...editor.visibility };
  const elements = new Map(
    (structure.elements ?? []).map((child) => [child.id, child]),
  );
  let order_ = 0;
  // Overlapping differences resolve through the shared precedence (D2, D4):
  // higher priority, then the later property. Equal ties are reported.
  const write = (
    key: string,
    value: unknown,
    owner: string,
    priority: number,
    apply: () => void,
  ) => {
    const list = writes.get(key) ?? [];
    list.push({
      contender: { id: owner, value, priority, rank: 1, order: order_++ },
      apply,
    });
    writes.set(key, list);
  };
  editor.properties.forEach((property) => {
    let key: string;
    let owner: string;
    let namesTokens = false;
    if (property.kind === "boolean") {
      const value = preview.booleans[property.id] ?? property.defaultValue;
      key = booleanOverrideKey(property.id, value);
      owner = `${property.name}: ${value ? "On" : "Off"}`;
    } else {
      const id = preview.options[property.id] ?? property.defaultOptionId;
      const option = property.options.find((item) => item.id === id);
      if (!option) {
        issues.push(`${property.name}: the selected option is unavailable.`);
        return;
      }
      if (id === property.defaultOptionId) return;
      key = id;
      owner = `${property.name}: ${option.name}`;
      namesTokens = hasVariantTokenNaming(property, option);
    }
    const override = editor.overrides[key];
    if (!override) return;
    const priority = override.priority ?? 0;
    for (const [key, value] of Object.entries(override.slots ?? {})) {
      const slot = key as StructureSlot;
      if (!namesTokens) previewOnlySlots.add(slot);
      if (value === null) suppressed.add(slot);
      else
        write(slot, value, owner, priority, () => {
          slots[slot] = value;
        });
    }
    for (const [key, value] of Object.entries(override.sizes ?? {}))
      write(`${key} size`, value, owner, priority, () => {
        sizes[key as StructureSlot] = value;
      });
    if (override.order)
      write("layer order", override.order, owner, priority, () => {
        order = override.order!;
      });
    for (const [childId, visible] of Object.entries(override.visibility ?? {}))
      write(`${childId} visibility`, visible, owner, priority, () => {
        visibility[childId] = visible;
      });
    for (const [childId, element] of Object.entries(override.elements ?? {})) {
      const base = structure.elements?.find(
        (element) => element.id === childId,
      );
      if (!base || !isLeaf(base)) continue;
      for (const key of ["bindings", "glyph", "orientation", "name"] as const) {
        if (JSON.stringify(base[key]) !== JSON.stringify(element[key]))
          write(`${childId} ${key}`, element[key], owner, priority, () => {
            const current = elements.get(childId);
            if (current && isLeaf(current))
              elements.set(childId, { ...current, [key]: element[key] });
          });
      }
    }
  });
  for (const [key, list] of writes) {
    const { winner, tie } = pickWinner(list.map((entry) => entry.contender));
    list.find((entry) => entry.contender === winner)!.apply();
    if (tie)
      issues.push(
        `${tie.id} and ${winner.id} both change ${key}. ${winner.id} is used; give one a higher priority to choose on purpose.`,
      );
  }
  for (const slot of suppressed) slots[slot] = null;
  const resolved = assignStructure(structure, slots);
  const visibleElements = order.flatMap((id) => {
    const element = elements.get(id);
    return element && visibility[id] !== false ? [element] : [];
  });
  const sourceIds = new Set([
    ...structure.properties
      .filter(isGeneratingBinding)
      .map((binding) => binding.id),
    ...(structure.elements ?? []).flatMap((element) =>
      isLeaf(element) ? element.bindings.map((binding) => binding.id) : [],
    ),
  ]);
  const activeIds = new Set([
    ...resolved.properties
      .filter(isGeneratingBinding)
      .map((binding) => binding.id),
    ...visibleElements.flatMap((element) =>
      isLeaf(element) ? element.bindings.map((binding) => binding.id) : [],
    ),
  ]);
  const activeTargets = (
    targets: StructureRuleApplication["targets"],
  ): StructureRuleApplication["targets"] =>
    targets.kind === "all"
      ? targets
      : {
          ...targets,
          // Prune option-hidden targets, not already-broken authored references.
          bindingIds: targets.bindingIds.filter(
            (id) => !sourceIds.has(id) || activeIds.has(id),
          ),
        };
  return {
    structure: {
      ...resolved,
      editor: undefined,
      elements: visibleElements,
      ...(resolved.generation && {
        generation: {
          ...resolved.generation,
          applications: resolved.generation.applications.map((application) => {
            const targets = activeTargets(application.targets);
            return {
              ...application,
              targets,
              ...(application.previewTargets
                ? { previewTargets: activeTargets(application.previewTargets) }
                : application.targets.kind === "custom" &&
                    application.targets.bindingIds.length > 0 &&
                    targets.kind === "custom" &&
                    targets.bindingIds.length === 0
                  ? {
                      previewTargets: {
                        kind: "custom" as const,
                        bindingIds: [],
                      },
                    }
                  : {}),
            };
          }),
        },
      }),
    },
    issues,
    visibility,
    order,
    sizes,
    previewOnlySlots: [...previewOnlySlots],
    appliedRules: [],
  };
}

export function optionSlotChanges(
  structure: Structure,
  previous: StructureOptionOverrides,
  changes: NonNullable<StructureOptionOverrides["slots"]>,
): StructureOptionOverrides {
  const slots = { ...previous.slots };
  for (const [key, value] of Object.entries(changes)) {
    const slot = key as StructureSlot;
    if (
      JSON.stringify(value) ===
      JSON.stringify(structureSelection(structure, slot))
    )
      delete slots[slot];
    else slots[slot] = value;
  }
  return { ...previous, slots };
}

export function reconcileVariantLayers(structure: Structure): Structure {
  if (!structure.editor) return structure;
  const ids = (structure.elements ?? []).map((child) => child.id);
  const retained = <T>(records: Record<string, T> = {}) =>
    Object.fromEntries(
      Object.entries(records).filter(([id]) => ids.includes(id)),
    );
  return {
    ...structure,
    editor: {
      ...structure.editor,
      visibility: retained(structure.editor.visibility),
      overrides: Object.fromEntries(
        Object.entries(structure.editor.overrides).map(([id, override]) => [
          id,
          {
            ...override,
            ...(override.order && {
              order: [
                ...override.order.filter((child) => ids.includes(child)),
                ...ids.filter((child) => !override.order!.includes(child)),
              ],
            }),
            ...(override.visibility && {
              visibility: retained(override.visibility),
            }),
            ...(override.elements && { elements: retained(override.elements) }),
          },
        ]),
      ),
    },
  };
}
