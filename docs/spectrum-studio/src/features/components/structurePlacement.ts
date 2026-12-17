// Copyright 2026 Adobe. All rights reserved.
// Moves a component from its own layout onto a shared Structure: the layout
// layer becomes a Structure layer that keeps its id, the children the
// Structure draws become its parts, and every other child moves out beside it.
// Authored differences follow their layers, so nothing is copied.
import type { ComponentEditorData } from "./editorModel";

/**
 * `parts` maps Structure element keys (see `StructureLayer.parts`) to the ids
 * of the layout's child layers that those elements draw.
 */
export function placeOnStructure(
  editor: ComponentEditorData,
  layoutId: string,
  structureId: string,
  parts: Record<string, string>,
): ComponentEditorData {
  const index = editor.layers.findIndex((layer) => layer.id === layoutId);
  const layout = editor.layers[index];
  if (layout?.kind !== "layout")
    throw new Error("Only a top-level layout layer can use a Structure.");
  const drawn = new Set(Object.values(parts));
  const outside = layout.children.filter((child) => !drawn.has(child.id));
  const path = `/${layoutId}`;
  const moved = new Map<string, string>([
    ...Object.entries(parts).map(
      ([key, id]) => [`${path}/${id}`, `${path}/${key}`] as const,
    ),
    ...outside.map((child) => [`${path}/${child.id}`, `/${child.id}`] as const),
  ]);
  const remap = (layer: string) => {
    for (const [from, to] of moved)
      if (layer === from || layer.startsWith(`${from}/`))
        return `${to}${layer.slice(from.length)}`;
    return layer;
  };
  return {
    ...editor,
    layers: [
      ...editor.layers.slice(0, index),
      {
        id: layoutId,
        kind: "structureReference",
        structureId,
        settings: {},
        parts,
      },
      ...outside,
      ...editor.layers.slice(index + 1),
    ],
    differences: editor.differences.map((item) => ({
      ...item,
      layer: remap(item.layer),
    })),
  };
}
