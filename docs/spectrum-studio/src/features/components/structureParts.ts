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

/** Resolved Structure values as recipe entries. */
export const valueEntries = (values: Record<string, JsonValue>) =>
  Object.fromEntries(
    Object.entries(values).map(([prop, value]) => [prop, { value }]),
  ) as Record<string, JsonObject>;
