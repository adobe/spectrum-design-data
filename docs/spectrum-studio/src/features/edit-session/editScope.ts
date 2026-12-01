// Copyright 2026 Adobe. All rights reserved.

/**
 * Which part of an object an appearance edit targets. One feature command
 * routes every scope, so panels never rebuild the routing themselves.
 * `path` is a nested layout owned by the root, edited for one root option.
 */
export type EditScope =
  | { kind: "base" }
  | { kind: "option"; optionId: string }
  | { kind: "path"; path: string; optionId: string };

/** The scope for the variant currently shown: the base when it is the default. */
export function variantEditScope(active: {
  option?: { id: string } | null;
  isDefault: boolean;
}): EditScope {
  return active.option && !active.isDefault
    ? { kind: "option", optionId: active.option.id }
    : { kind: "base" };
}
