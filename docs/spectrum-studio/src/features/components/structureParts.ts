// Copyright 2026 Adobe. All rights reserved.
// Structure layer -> recipe parts. A Structure layer names the elements it
// draws through `parts` (Structure child path -> component part id). The same
// walk serves the saved skeleton (authored elements) and each sample (the
// resolved, visible elements), so the two cannot disagree about part names.
import type { CSSProperties } from "react";
import { isLeaf, type StructureChild } from "../structures/children";
import { elementLabel } from "../structures/elements";
import type {
  ResolvedChild,
  ResolvedComposition,
} from "../structures/composition";
import type { Structure } from "../structures/model";
import type { StructureLayer } from "./editorModel";
import type { JsonObject, JsonValue } from "./model";

export type StructureLookup = (id: string) => Structure | undefined;

export interface StructurePartNode {
  /** Child ids from the Structure root, joined by "/". */
  key: string;
  name: string;
  kind: "box" | "text" | "icon";
  icon?: { set: "ui" | "workflow"; name: string };
  children: StructurePartNode[];
  /** Resolved values, present only for a resolved walk. */
  styles?: CSSProperties;
}

interface Item {
  child: StructureChild;
  nested: () => Item[];
  styles?: CSSProperties;
}

const kebab = (name: string) =>
  name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

function walk(
  items: Item[],
  prefix: string,
  layer: Pick<StructureLayer, "parts">,
  names: ReadonlyMap<string, string>,
  unnamed: (key: string) => void,
): StructurePartNode[] {
  return items.flatMap(({ child, nested, styles }) => {
    const key = prefix ? `${prefix}/${child.id}` : child.id;
    const partId = layer.parts?.[key];
    const name = partId ? names.get(partId) : undefined;
    if (!isLeaf(child)) {
      const children = walk(nested(), key, layer, names, unnamed);
      // An unnamed nested Structure adds no box; its parts join the parent.
      return name
        ? [{ key, name, kind: "box" as const, children, styles }]
        : children;
    }
    if (!name) {
      unnamed(key);
      return [];
    }
    const icon = child.kind === "workflowIcon" || child.kind === "uiIcon";
    return [
      {
        key,
        name,
        kind: child.kind === "text" ? "text" : icon ? "icon" : "box",
        ...(icon && {
          icon: {
            set: child.kind === "uiIcon" ? "ui" : "workflow",
            name: kebab(child.glyph ?? ""),
          },
        }),
        children: [],
        styles,
      },
    ];
  });
}

/** Every part a Structure layer names, from the Structure's authored elements. */
export function authoredStructureParts(
  structure: Structure,
  layer: Pick<StructureLayer, "parts">,
  names: ReadonlyMap<string, string>,
  lookup: StructureLookup,
): StructurePartNode[] {
  const items = (source: Structure | undefined): Item[] =>
    (source?.elements ?? []).map((child) => ({
      child,
      nested: () => (isLeaf(child) ? [] : items(lookup(child.structureId))),
    }));
  return walk(items(structure), "", layer, names, () => {});
}

/** The visible parts of one resolved Structure, with their values. */
export function resolvedStructureParts(
  composition: ResolvedComposition,
  layer: Pick<StructureLayer, "parts">,
  names: ReadonlyMap<string, string>,
  unnamed: (key: string) => void = () => {},
): StructurePartNode[] {
  const items = (children: ResolvedChild[]): Item[] =>
    children.map((child) =>
      "composition" in child
        ? {
            child: child.instance,
            nested: () => items(child.composition.children),
            styles: child.composition.resolved.styles,
          }
        : { child: child.element, nested: () => [], styles: child.styles },
    );
  return walk(items(composition.children), "", layer, names, unnamed);
}

/** Direct child part names, in order. */
export const childNames = (nodes: readonly StructurePartNode[]) =>
  nodes.map((node) => node.name);

export interface StructureElementEntry {
  /** Child ids from the Structure root, joined by "/". */
  key: string;
  /** Element and nested Structure names from the root, for display. */
  label: string;
}

/** Every element and nested Structure a layer can name as a part, in order. */
export function structureElementEntries(
  structure: Structure,
  lookup: StructureLookup,
): StructureElementEntry[] {
  const visit = (
    source: Structure | undefined,
    prefix: string,
    trail: string,
  ): StructureElementEntry[] =>
    (source?.elements ?? []).flatMap((child) => {
      const key = prefix ? `${prefix}/${child.id}` : child.id;
      if (isLeaf(child)) {
        const name = elementLabel(child);
        return [{ key, label: trail ? `${trail} › ${name}` : name }];
      }
      const nested = lookup(child.structureId);
      const name = nested?.name ?? "Missing structure";
      const label = trail ? `${trail} › ${name}` : name;
      return [{ key, label }, ...visit(nested, key, label)];
    });
  return visit(structure, "", "");
}

/** Every node of a walk, depth first. */
export const allNodes = (
  nodes: readonly StructurePartNode[],
): StructurePartNode[] =>
  nodes.flatMap((node) => [node, ...allNodes(node.children)]);

const ALIGN: Record<string, string> = {
  "flex-start": "start",
  center: "center",
  "flex-end": "end",
};
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/**
 * Recipe prop values (component-visuals.md) for resolved Structure values.
 * Values the recipe cannot express (hug, fill, unequal corners) are left out,
 * so the recipe's own entries apply.
 */
export function structureRecipeProps(
  styles: CSSProperties,
  kind: StructurePartNode["kind"],
): Record<string, JsonValue> {
  const props: Record<string, JsonValue> = {};
  const set = (prop: string, value: JsonValue | undefined) => {
    if (value !== undefined) props[prop] = value;
  };
  if (kind === "box") {
    if (styles.flexDirection === "row" || styles.flexDirection === "column")
      set("direction", styles.flexDirection);
    set("justify", ALIGN[String(styles.justifyContent)]);
    set("align", ALIGN[String(styles.alignItems)]);
    set("gap", number(styles.gap));
    set("paddingInlineStart", number(styles.paddingLeft));
    set("paddingInlineEnd", number(styles.paddingRight));
    set("paddingBlockStart", number(styles.paddingTop));
    set("paddingBlockEnd", number(styles.paddingBottom));
    set("minWidth", number(styles.minWidth));
    set("minHeight", number(styles.minHeight));
    const corners = [
      styles.borderTopLeftRadius,
      styles.borderTopRightRadius,
      styles.borderBottomRightRadius,
      styles.borderBottomLeftRadius,
    ].map(number);
    if (corners[0] !== undefined && corners.every((c) => c === corners[0]))
      set("cornerRadius", corners[0]);
  }
  if (kind === "text") {
    set("fontSize", number(styles.fontSize));
    set(
      "fontWeight",
      number(
        typeof styles.fontWeight === "string"
          ? Number(styles.fontWeight)
          : styles.fontWeight,
      ),
    );
    // A multiplier or a "<n>px" line box, as the recipe's lineHeight takes.
    const lineHeight = styles.lineHeight;
    if (typeof lineHeight === "string" && /^\d+(\.\d+)?px$/.test(lineHeight))
      set("lineHeight", lineHeight);
    else set("lineHeight", number(lineHeight));
  }
  set("width", number(styles.width));
  set("height", number(styles.height));
  return props;
}

/** Adds one lowest-priority entry per prop, so authored entries still win. */
export function prependEntries(
  part: JsonObject,
  entries: Record<string, JsonObject>,
) {
  const props = (part.props ??= {}) as JsonObject;
  for (const [prop, entry] of Object.entries(entries)) {
    const current = props[prop];
    props[prop] = [
      { ...entry, priority: -1 },
      ...(current === undefined
        ? []
        : Array.isArray(current)
          ? current
          : [current]),
    ];
  }
}

/**
 * A value that follows another layer's resolved Structure value, such as a
 * progress circle the size of the icon: `{"sameAs": {"layer", "prop"}}`. The
 * layer is a path of layer ids, so renaming a part does not break it.
 */
export interface SameAs {
  layer: string;
  prop: string;
}

export function sameAs(entry: JsonValue | undefined): SameAs | undefined {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
  const link = entry.sameAs;
  if (!link || typeof link !== "object" || Array.isArray(link)) return;
  return typeof link.layer === "string" && typeof link.prop === "string"
    ? { layer: link.layer, prop: link.prop }
    : undefined;
}

/** Every `sameAs` entry of a recipe, with where it sits. */
export function sameAsEntries(recipe: JsonObject) {
  const found: {
    part: string;
    prop: string;
    index: number;
    entry: JsonObject;
    link: SameAs;
  }[] = [];
  const parts = recipe.parts as Record<string, JsonObject> | undefined;
  for (const [part, value] of Object.entries(parts ?? {})) {
    const props = value?.props as JsonObject | undefined;
    for (const [prop, current] of Object.entries(props ?? {})) {
      const list = Array.isArray(current) ? current : [current];
      list.forEach((entry, index) => {
        const link = sameAs(entry);
        if (link)
          found.push({ part, prop, index, entry: entry as JsonObject, link });
      });
    }
  }
  return found;
}

/** The value a `sameAs` entry follows for one selection, if it has one. */
export const sameAsValue = (
  link: SameAs,
  layerParts: ReadonlyMap<string, string>,
  values: ReadonlyMap<string, Record<string, JsonValue>>,
) => {
  const part = layerParts.get(link.layer);
  return part === undefined ? undefined : values.get(part)?.[link.prop];
};

/**
 * Replaces each part's `sameAs` entries. `replace` returns the entries to put
 * in its place; an empty list drops it.
 */
export function replaceSameAs(
  recipe: JsonObject,
  replace: (found: ReturnType<typeof sameAsEntries>[number]) => JsonObject[],
): JsonObject {
  const found = sameAsEntries(recipe);
  if (!found.length) return recipe;
  const next = structuredClone(recipe);
  const parts = next.parts as Record<string, JsonObject>;
  // Last first, so earlier indexes stay valid.
  for (const item of found.reverse()) {
    const props = parts[item.part].props as JsonObject;
    const current = props[item.prop];
    const list = Array.isArray(current) ? [...current] : [current];
    list.splice(item.index, 1, ...replace(item));
    if (!list.length) delete props[item.prop];
    else props[item.prop] = list;
  }
  return next;
}

/** An entry's own fields (`when`, `priority`) with `sameAs` swapped for a value. */
export function followed(entry: JsonObject, value: JsonValue): JsonObject {
  const rest = { ...entry };
  delete rest.sameAs;
  return { ...rest, value };
}

/** Resolved Structure values as recipe entries. */
export const valueEntries = (values: Record<string, JsonValue>) =>
  Object.fromEntries(
    Object.entries(values).map(([prop, value]) => [prop, { value }]),
  ) as Record<string, JsonObject>;
