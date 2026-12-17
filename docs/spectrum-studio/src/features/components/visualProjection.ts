// Copyright 2026 Adobe. All rights reserved.
import type { JsonObject, JsonValue } from "./model";
import type { StructurePreviewState as DesignPropertyPreview } from "../structures/variants";

export function visualObject(value: unknown): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("The component renderer returned an invalid object.");
  return value as JsonObject;
}

const nodeFields: Record<string, string> = {
  width: "w",
  height: "h",
  strokeWidth: "stroke_width",
  cornerRadius: "radius",
  fontSize: "font_size",
  fontWeight: "font_weight",
  fontFamily: "font_family",
};
export function componentRenderedValue(
  rendered: { nodes: JsonObject[]; measurements: JsonObject[] } | undefined,
  part: string,
  property: string,
) {
  const nodes = rendered?.nodes.filter((node) => node.part === part) ?? [];
  const measured = rendered?.measurements.find(
    (entry) => entry.part === part && entry.prop === property,
  )?.token;
  const token =
    measured ??
    nodes
      .flatMap((node) => (Array.isArray(node.tokens) ? node.tokens : []))
      .find(
        (entry) =>
          entry !== null &&
          typeof entry === "object" &&
          !Array.isArray(entry) &&
          entry.prop === property,
      );
  if (
    token &&
    typeof token === "object" &&
    !Array.isArray(token) &&
    (typeof token.value === "string" || typeof token.value === "number")
  )
    return String(token.value);
  const value = nodes[0]?.[nodeFields[property] ?? property];
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}

export interface ComponentVisualSample {
  key: string;
  column: string;
  label: string;
  preview: DesignPropertyPreview;
  recipe: JsonObject;
  options: Record<string, string | boolean>;
  states: string[];
  size: string;
  issues: string[];
  sources: Record<string, string[]>;
  effects: Record<string, JsonValue>;
}
