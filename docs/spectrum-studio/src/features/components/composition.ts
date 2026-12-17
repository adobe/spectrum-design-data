// Copyright 2026 Adobe. All rights reserved.
// Layer tree operations for the component editor. Layers are addressed by
// paths of ids (`/a/b`) so a difference keeps pointing at the same layer when
// siblings move.
import type { Structure } from "../structures/model";
import type {
  ComponentEditorData,
  ComponentLayer,
  LayoutLayer,
} from "./editorModel";

export const layerPath = (ids: readonly string[]) => `/${ids.join("/")}`;
const pathIds = (path: string) => path.split("/").filter(Boolean);
const isUnder = (path: string, parent: string) =>
  path === parent || path.startsWith(`${parent}/`);

export function findLayer(
  layers: readonly ComponentLayer[],
  path: string,
): ComponentLayer | undefined {
  let current: readonly ComponentLayer[] = layers;
  let found: ComponentLayer | undefined;
  for (const id of pathIds(path)) {
    found = current.find((layer) => layer.id === id);
    if (!found) return undefined;
    current = found.kind === "layout" ? found.children : [];
  }
  return found;
}

/** Every layer with its path, parents before children. */
export function layerEntries(
  layers: readonly ComponentLayer[],
  parent: string[] = [],
): { path: string; layer: ComponentLayer }[] {
  return layers.flatMap((layer) => {
    const ids = [...parent, layer.id];
    return [
      { path: layerPath(ids), layer },
      ...(layer.kind === "layout" ? layerEntries(layer.children, ids) : []),
    ];
  });
}

/**
 * Blocks deleting or resetting a Structure or combined Style that a saved
 * component still uses, so its layers and Style links never dangle.
 */
export function assertComponentEditorSources(
  components: readonly {
    declaration: { displayName: string };
    editor?: ComponentEditorData;
  }[],
  structures: readonly { conceptId: string }[],
  styles: readonly { id: string }[],
) {
  const structureIds = new Set(structures.map((source) => source.conceptId));
  const styleIds = new Set(styles.map((source) => source.id));
  for (const component of components) {
    if (!component.editor) continue;
    const name = component.declaration.displayName;
    for (const { layer } of layerEntries(component.editor.layers))
      if (
        layer.kind === "structureReference" &&
        !structureIds.has(layer.structureId)
      )
        throw new Error(
          `${name} uses this Structure. Remove its layer before deleting or resetting the source.`,
        );
    for (const link of component.editor.styles ?? [])
      if (!styleIds.has(link.styleId))
        throw new Error(
          `${name} uses this Style. Remove its Style link before deleting or resetting the source.`,
        );
  }
}

function mapChildren(
  layers: ComponentLayer[],
  parentPath: string | null,
  change: (children: ComponentLayer[]) => ComponentLayer[],
): ComponentLayer[] {
  if (!parentPath || parentPath === "/") return change(layers);
  const [head, ...rest] = pathIds(parentPath);
  let matched = false;
  const next = layers.map((layer) => {
    if (layer.id !== head) return layer;
    if (layer.kind !== "layout")
      throw new Error("Only a layout can hold other layers.");
    matched = true;
    return {
      ...layer,
      children: mapChildren(layer.children, layerPath(rest), change),
    } satisfies LayoutLayer;
  });
  if (!matched) throw new Error("This layer is no longer available.");
  return next;
}

export function insertLayer(
  editor: ComponentEditorData,
  parentPath: string | null,
  index: number,
  layer: ComponentLayer,
): ComponentEditorData {
  if (layerEntries(editor.layers).some((entry) => entry.layer.id === layer.id))
    throw new Error("A layer already uses this id.");
  return {
    ...editor,
    layers: mapChildren(editor.layers, parentPath, (children) => {
      const at = Math.max(0, Math.min(index, children.length));
      return [...children.slice(0, at), layer, ...children.slice(at)];
    }),
  };
}

/** Removes the layer and every difference that changes it or its children. */
export function removeLayer(
  editor: ComponentEditorData,
  path: string,
): ComponentEditorData {
  if (!findLayer(editor.layers, path))
    throw new Error("This layer is no longer available.");
  const ids = pathIds(path);
  const id = ids.pop()!;
  return {
    ...editor,
    layers: mapChildren(editor.layers, layerPath(ids), (children) =>
      children.filter((layer) => layer.id !== id),
    ),
    differences: editor.differences.filter(
      (difference) => !isUnder(difference.layer, path),
    ),
  };
}

/** Moves a layer and repoints differences, so its design follows it. */
export function moveLayer(
  editor: ComponentEditorData,
  path: string,
  parentPath: string | null,
  index: number,
): ComponentEditorData {
  const layer = findLayer(editor.layers, path);
  if (!layer) throw new Error("This layer is no longer available.");
  const target = parentPath && parentPath !== "/" ? parentPath : "/";
  if (isUnder(target, path))
    throw new Error("A layer cannot move inside itself.");
  const ids = pathIds(path);
  const id = ids.pop()!;
  const without = mapChildren(editor.layers, layerPath(ids), (children) =>
    children.filter((child) => child.id !== id),
  );
  const nextPath = layerPath([...pathIds(target), id]);
  return {
    ...editor,
    layers: mapChildren(without, target, (children) => {
      const at = Math.max(0, Math.min(index, children.length));
      return [...children.slice(0, at), layer, ...children.slice(at)];
    }),
    differences: editor.differences.map((difference) =>
      isUnder(difference.layer, path)
        ? {
            ...difference,
            layer: nextPath + difference.layer.slice(path.length),
          }
        : difference,
    ),
  };
}

export function renameLayer(
  editor: ComponentEditorData,
  path: string,
  name: string,
): ComponentEditorData {
  const trimmed = name.trim();
  const layer = findLayer(editor.layers, path);
  if (!layer) throw new Error("This layer is no longer available.");
  if (layer.kind === "layout" && !trimmed)
    throw new Error("Enter a name for this layout.");
  const ids = pathIds(path);
  const id = ids.pop()!;
  return {
    ...editor,
    layers: mapChildren(editor.layers, layerPath(ids), (children) =>
      children.map((child) => {
        if (child.id !== id) return child;
        if (child.kind === "layout") return { ...child, name: trimmed };
        const { name: _previous, ...rest } = child;
        void _previous;
        return trimmed ? { ...rest, name: trimmed } : rest;
      }),
    ),
  };
}

/** Problems in the layer tree. Reported, never thrown, so old data still loads. */
export function layerIssues(
  editor: ComponentEditorData,
  structures: readonly Pick<
    Structure,
    "conceptId" | "name" | "parentStructureId"
  >[],
): string[] {
  const issues: string[] = [];
  const entries = layerEntries(editor.layers);
  const seen = new Set<string>();
  const known = new Map(
    structures.map((structure) => [structure.conceptId, structure]),
  );
  for (const { layer } of entries) {
    if (seen.has(layer.id)) issues.push(`Two layers use the id ${layer.id}.`);
    seen.add(layer.id);
    if (layer.kind !== "structureReference") continue;
    const source = known.get(layer.structureId);
    if (!source)
      issues.push(
        `${layer.name ?? "A structure layer"} uses a structure that no longer exists.`,
      );
    else if (source.parentStructureId)
      issues.push(
        `${layer.name ?? source.name} is a layout inside another structure. Only standalone structures can be reused.`,
      );
  }
  const paths = new Set(entries.map((entry) => entry.path));
  const structurePaths = entries
    .filter((entry) => entry.layer.kind === "structureReference")
    .map((entry) => `${entry.path}/`);
  // A Structure element's path is its layer's path plus the element's key.
  for (const difference of editor.differences)
    if (
      !paths.has(difference.layer) &&
      !structurePaths.some((path) => difference.layer.startsWith(path))
    )
      issues.push(`A difference changes a layer that no longer exists.`);
  return issues;
}
