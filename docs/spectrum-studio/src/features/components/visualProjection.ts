// Copyright 2026 Adobe. All rights reserved.
import type { CSSProperties } from "react";
import {
  componentVisualData,
  componentVisualOptions,
  componentVisualTarget,
  componentVisualTokenId,
  componentVisualRecipe,
  componentVisualDeclaration,
  type ComponentVisualPart,
} from "./visualModel";
import type { ComponentRecord, JsonObject, JsonValue } from "./model";
import type { StructurePreviewState as DesignPropertyPreview } from "../structures/variants";
import type { PrimitiveReference } from "../tokens/primitiveReferences";
import type { StyleRecipe } from "../styles/model";
import type { StyleRow } from "../styles/generation";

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

const layoutFields: Record<string, string> = {
  width: "width",
  height: "height",
  minWidth: "minWidth",
  minHeight: "minHeight",
  gap: "gap",
  paddingLeft: "paddingInlineStart",
  paddingRight: "paddingInlineEnd",
  paddingTop: "paddingBlockStart",
  paddingBottom: "paddingBlockEnd",
  borderTopLeftRadius: "cornerRadiusStartStart",
  borderTopRightRadius: "cornerRadiusStartEnd",
  borderBottomRightRadius: "cornerRadiusEndEnd",
  borderBottomLeftRadius: "cornerRadiusEndStart",
  flexDirection: "direction",
  alignItems: "align",
  justifyContent: "justify",
};
export interface ComponentProjectionContext {
  references: readonly PrimitiveReference[];
  structure: (
    id: string,
    size: string,
  ) => {
    styles: CSSProperties;
    issues: string[];
  };
  styles: readonly StyleRecipe[];
  styleRows: readonly StyleRow[];
  styleIssues: readonly { recipeId: string; message: string }[];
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

function layoutProps(styles: CSSProperties) {
  const props: JsonObject = {};
  const remove: string[] = [];
  const issues: string[] = [];
  for (const [field, property] of Object.entries(layoutFields)) {
    const value = styles[field as keyof CSSProperties];
    if (typeof value !== "string" && typeof value !== "number") continue;
    if ((field === "width" || field === "height") && value === "max-content") {
      remove.push(property);
      continue;
    }
    if ((field === "width" || field === "height") && value === "100%") {
      issues.push(
        `${field}: Fill needs a containing frame; choose Hug or a fixed size for this preview.`,
      );
      continue;
    }
    props[property] = {
      value:
        value === "flex-start" ? "start" : value === "flex-end" ? "end" : value,
    };
  }
  for (const field of ["maxWidth", "maxHeight"] as const)
    if (styles[field] !== undefined)
      issues.push(
        `${field}: this renderer does not support maximum dimensions. The repository value is retained.`,
      );
  return { props, remove, issues };
}

export function componentStyleIsApplicable(
  style: StyleRecipe,
  part: JsonObject,
) {
  const props = visualObject(part.props);
  if (style.kind === "color")
    return ["color", "fill", "stroke"].some((key) => Object.hasOwn(props, key));
  if (style.kind === "background") return Object.hasOwn(props, "fill");
  if (style.kind === "border") return Object.hasOwn(props, "stroke");
  return part.kind === style.kind;
}

function styleProps(
  id: string,
  part: JsonObject,
  context: ComponentProjectionContext,
  familyId?: string | null,
): { props: JsonObject; issues: string[] } {
  const style = context.styles.find((source) => source.id === id);
  if (!style) return { props: {}, issues: ["The bound Style is unavailable."] };
  if (!componentStyleIsApplicable(style, part))
    return {
      props: {},
      issues: [
        "This Style does not apply to the selected layer. The repository appearance is retained.",
      ],
    };
  const defaults = style.options
    .filter((option) => option.kind === "variant")
    .map((option) => option.defaultOptionId);
  const candidates = context.styleRows.filter(
    (row) =>
      row.recipeId === id &&
      row.optionIds.every((option) => defaults.includes(option)),
  );
  const families = new Set(
    candidates.flatMap((row) => (row.familyId ? [row.familyId] : [])),
  );
  if (!familyId && families.size > 1)
    return {
      props: {},
      issues: ["Choose a color family for this Style binding."],
    };
  const rows = candidates.filter(
    (row) => !row.familyId || !familyId || row.familyId === familyId,
  );
  const props: JsonObject = {};
  const issues: string[] = [];
  const grouped = new Map<
    string,
    { property: string; entry: JsonObject; signatures: Set<string> }
  >();
  for (const row of rows) {
    const property =
      row.property === "color"
        ? style.kind === "border"
          ? "stroke"
          : style.kind === "background"
            ? "fill"
            : Object.hasOwn(visualObject(part.props), "color")
              ? "color"
              : Object.hasOwn(visualObject(part.props), "fill")
                ? "fill"
                : "stroke"
        : row.property === "borderWidth"
          ? "strokeWidth"
          : row.property;
    if (property === "shadow") continue;
    if (property === "fill" && part.kind !== "box") continue;
    const state = row.token.name.state;
    if (
      (row.outputId && typeof state !== "string") ||
      (typeof state === "string" &&
        !componentVisualDeclaration.states.some(
          (entry) => entry.name === state,
        ))
    ) {
      issues.push(
        "A Style rule output has no supported state condition and was not applied.",
      );
      continue;
    }
    if (
      typeof row.value === "number" &&
      row.unit &&
      (row.unit !== "px" || property === "fontWeight")
    ) {
      issues.push(
        `${property}: this Style uses unsupported relative units. The repository value is retained.`,
      );
      continue;
    }
    const entry: JsonObject = {
      value: row.value,
      priority: row.outputId ? 1100 : 1000,
      ...(typeof state === "string" && { when: { states: [state] } }),
    };
    const key = `${property}/${typeof state === "string" ? state : "base"}/${entry.priority}`;
    const signature = JSON.stringify([row.value, row.unit]);
    const group = grouped.get(key);
    if (group) group.signatures.add(signature);
    else
      grouped.set(key, { property, entry, signatures: new Set([signature]) });
  }
  for (const { property, entry, signatures } of grouped.values()) {
    if (signatures.size > 1) {
      issues.push(
        `${property}: this Style produces several values for the same state. Choose an unambiguous Style binding.`,
      );
      continue;
    }
    const previous = props[property];
    props[property] = [...(Array.isArray(previous) ? previous : []), entry];
  }
  return {
    props,
    issues: [
      ...issues,
      ...context.styleIssues
        .filter((issue) => issue.recipeId === id)
        .map((issue) => issue.message),
      ...(!rows.length
        ? ["This Style has no output in the selected mode."]
        : []),
      ...(rows.some((row) => row.property === "shadow")
        ? [
            "Shadow Style bindings are not supported by this component adapter yet.",
          ]
        : []),
    ],
  };
}

export function projectComponentVisualSample(
  component: ComponentRecord,
  preview: DesignPropertyPreview,
  context: ComponentProjectionContext,
): Pick<
  ComponentVisualSample,
  "recipe" | "options" | "size" | "issues" | "sources" | "effects"
> {
  const editor = componentVisualData(component);
  const options = componentVisualOptions(editor, preview);
  const requestedSize = typeof options.size === "string" ? options.size : "m";
  const size =
    requestedSize in componentVisualRecipe.sizeScale ? requestedSize : "m";
  const recipe = visualObject(structuredClone(componentVisualRecipe));
  const parts = visualObject(recipe.parts);
  const issues: string[] = [];
  if (requestedSize !== size)
    issues.push(
      `The repository recipe has no size mapping for "${requestedSize}". This preview uses medium.`,
    );
  if (component.assignments.length)
    issues.push(
      "Previous component assignments are saved but are not used by this preview. Use layer bindings to change its appearance.",
    );
  const sources: Record<string, string[]> = {};
  const effects: Record<string, JsonValue> = {};
  const target = componentVisualTarget(editor, preview);
  const differences = target === null ? {} : (editor.differences[target] ?? {});
  const effectKey = (part: string, field: string, property?: string) => {
    const customized =
      property !== undefined
        ? Object.hasOwn(differences[part]?.props ?? {}, property)
        : Object.hasOwn(differences[part] ?? {}, field);
    return `${customized ? target : "base"}/${part}/${property ?? field}`;
  };
  const apply = (bindings: Record<string, ComponentVisualPart>) => {
    for (const [id, binding] of Object.entries(bindings)) {
      if (!parts[id]) {
        issues.push(
          `The repository recipe no longer contains layer "${id}". Its saved bindings are retained.`,
        );
        continue;
      }
      const part = visualObject(parts[id]);
      const props = visualObject(part.props);
      const projected: JsonObject = {};
      if (binding.structureId) {
        const layout = context.structure(binding.structureId, size);
        const layoutOutput = layoutProps(layout.styles);
        for (const property of layoutOutput.remove) delete props[property];
        Object.assign(projected, layoutOutput.props);
        effects[effectKey(id, "structureId")] = {
          props: layoutOutput.props,
          remove: layoutOutput.remove,
        };
        issues.push(...layout.issues.map((message) => `${id}: ${message}`));
        issues.push(
          ...layoutOutput.issues.map((message) => `${id}: ${message}`),
        );
        sources[id] = [...(sources[id] ?? []), binding.structureId];
      }
      if (binding.styleId) {
        const style = styleProps(
          binding.styleId,
          part,
          context,
          binding.styleFamilyId,
        );
        Object.assign(projected, style.props);
        effects[effectKey(id, "styleId")] = style.props;
        issues.push(...style.issues.map((message) => `${id}: ${message}`));
        sources[id] = [...(sources[id] ?? []), binding.styleId];
      }
      for (const [property, value] of Object.entries(binding.props)) {
        if ("$ref" in value) {
          const reference = context.references.find(
            (entry) => entry.id === value.$ref,
          );
          if (!reference || reference.error) {
            issues.push(
              `${id}.${property}: ${reference?.error ?? "The bound token is unavailable."}`,
            );
            continue;
          }
          if (
            reference.unit === "multiplier" &&
            property !== "fontWeight" &&
            property !== "opacity"
          ) {
            issues.push(
              `${id}.${property}: a relative token cannot be applied as a pixel value. The inherited value is retained.`,
            );
            continue;
          }
          projected[property] = {
            token: { uuid: componentVisualTokenId(reference.id) },
          };
          effects[effectKey(id, "props", property)] = {
            value: reference.value,
          };
          sources[id] = [...(sources[id] ?? []), reference.id];
        } else {
          projected[property] = { value: value.value };
          effects[effectKey(id, "props", property)] = { value: value.value };
        }
        const layoutEffect = effects[effectKey(id, "structureId")];
        if (
          layoutEffect &&
          typeof layoutEffect === "object" &&
          !Array.isArray(layoutEffect)
        ) {
          delete visualObject(layoutEffect.props)[property];
          if (Array.isArray(layoutEffect.remove))
            layoutEffect.remove = layoutEffect.remove.filter(
              (field) => field !== property,
            );
        }
        const styleEffect = effects[effectKey(id, "styleId")];
        if (
          styleEffect &&
          typeof styleEffect === "object" &&
          !Array.isArray(styleEffect)
        )
          delete styleEffect[property];
      }
      for (const [property, value] of Object.entries(projected)) {
        const entries = (Array.isArray(value) ? value : [value]).map(
          (entry): JsonValue => ({
            ...visualObject(entry),
            priority:
              2000 +
              (typeof visualObject(entry).priority === "number"
                ? Number(visualObject(entry).priority)
                : 0),
          }),
        );
        const original = props[property];
        props[property] = [
          ...(original === undefined
            ? []
            : Array.isArray(original)
              ? original
              : [original]),
          ...entries,
        ];
      }
    }
  };
  const effective = { ...editor.parts };
  for (const [id, part] of Object.entries(differences))
    effective[id] = {
      ...effective[id],
      ...part,
      props: { ...effective[id]?.props, ...part.props },
    };
  apply(effective);
  return { recipe, options, size, issues, sources, effects };
}
