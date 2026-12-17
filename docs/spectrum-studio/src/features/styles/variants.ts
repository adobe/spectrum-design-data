// Copyright 2026 Adobe. All rights reserved.
import type {
  StyleAppearance,
  StyleRecipe,
  StyleColor,
  StyleKind,
} from "./model";
import type { StyleReference } from "./generation";
import { styleColorIndex } from "./generation";
import type {
  OptionProperty,
  VariantOption,
  VariantProperty,
} from "../option-groups/model";
import type { TaxonomyDocument, TaxonomyTerm } from "../taxonomy/model";

/** Registered scale-index terms, smallest first. */
export function scaleIndexTerms(taxonomy: TaxonomyDocument) {
  const category = taxonomy.categories.find(
    (category) => category.key === "scaleIndex",
  );
  return taxonomy.terms
    .filter(
      (term): term is TaxonomyTerm & { value: number } =>
        term.categoryId === category?.id &&
        typeof term.value === "number" &&
        Number.isSafeInteger(term.value),
    )
    .sort((a, b) => a.value - b.value);
}

/**
 * One plain sentence per color exception, for example
 * "Yellow uses step 400 in Light, 600 in Dark". Modes without their own step
 * are left out; removed colors read "A removed color".
 */
export function describeColorExceptions(
  color: StyleColor,
  families: readonly { id: string; name: string }[],
  modes: readonly { id: string; name: string }[],
): { familyId: string; text: string }[] {
  if (color.kind !== "families") return [];
  return Object.entries(color.indexModes?.familyValues ?? {}).map(
    ([familyId, values]) => {
      const name =
        families.find((family) => family.id === familyId)?.name ??
        "A removed color";
      const steps = modes
        .filter((mode) => values[mode.id] !== undefined)
        .map((mode) => `${values[mode.id]} in ${mode.name}`);
      return {
        familyId,
        text: steps.length
          ? `${name} uses step ${steps.join(", ")}`
          : `${name} uses the usual steps`,
      };
    },
  );
}

export interface StylePropertiesEditor {
  properties: OptionProperty[];
  differences: StyleRecipe["differences"];
}

export function stylePropertiesEditor(
  recipe: Pick<StyleRecipe, "options" | "differences">,
): StylePropertiesEditor {
  return { properties: recipe.options, differences: recipe.differences };
}

/** Starting recipe for a new Style, bound to the first matching reference. */
export function defaultStyleRecipe(
  kind: StyleKind,
  references: readonly StyleReference[],
): Omit<StyleRecipe, "id" | "name"> {
  const base = {
    kind,
    classification: {},
    options: [],
    differences: {},
    applications: [],
  };
  if (kind === "shadow") {
    const shadow = references.find(
      (reference) =>
        reference.property === "shadow" &&
        reference.familyId &&
        reference.index !== undefined,
    );
    if (!shadow)
      throw new Error(
        "Publish an Elevation scale before adding a Shadow Style.",
      );
    return {
      ...base,
      appearance: {
        shadow: { elevationId: shadow.familyId, scaleIndex: shadow.index! },
      },
    };
  }
  const color = references.find((reference) => reference.property === "color");
  return {
    ...base,
    appearance: {
      color: {
        kind: "single",
        binding: color ? { $ref: color.id } : { value: "#000000" },
      },
      ...(kind === "text" && {
        fontFamily: { value: "sans-serif" },
        fontWeight: { value: 400 },
      }),
      ...(kind === "border" && { borderWidth: { value: 1 } }),
    },
  };
}

export function switchStyleColor(
  color: StyleColor,
  kind: StyleColor["kind"],
  references: StyleReference[],
  selection: Record<string, string> = {},
): StyleColor {
  if (color.kind === kind) return color;
  if (kind === "families") {
    const selected =
      color.kind === "single"
        ? references.find(
            (reference) =>
              reference.id === color.binding.$ref &&
              reference.property === "color" &&
              reference.index !== undefined,
          )
        : undefined;
    return {
      kind,
      familyIds: selected ? [selected.familyId] : [],
      scaleIndex: selected?.index ?? 100,
    };
  }
  const selected =
    color.kind === "families"
      ? references.find(
          (reference) =>
            reference.property === "color" &&
            reference.familyId === color.familyIds[0] &&
            reference.index === styleColorIndex(color, selection),
        )
      : undefined;
  return { kind, binding: selected ? { $ref: selected.id } : { value: "" } };
}

export function stylePreviewOptions(
  recipe: StyleRecipe,
  selections: Record<string, string>,
) {
  return Object.fromEntries(
    recipe.options.flatMap((property) =>
      property.kind === "variant"
        ? [
            [
              property.id,
              property.options.some(
                (option) => option.id === selections[property.id],
              )
                ? selections[property.id]
                : property.defaultOptionId,
            ],
          ]
        : [],
    ),
  );
}
/**
 * Preview state after clicking a canvas sample: shows the sample's options,
 * state and color family, and makes a property whose option differs from its
 * default the active edit target (keeping the current active property if valid).
 */
export function stylePreviewForSample<
  Preview extends {
    options: Record<string, string>;
    activePropertyId?: string | null;
    familyId?: string;
    outputId?: string;
  },
>(
  recipe: StyleRecipe,
  preview: Preview,
  sample: {
    optionIds: readonly string[];
    outputId?: string;
    familyId?: string;
  },
): Preview {
  const variants = recipe.options.filter(
    (property): property is VariantProperty => property.kind === "variant",
  );
  const options = { ...preview.options };
  variants.forEach((property, index) => {
    const id = sample.optionIds[index];
    if (property.options.some((option) => option.id === id))
      options[property.id] = id;
  });
  const keep = variants.some(
    (property) => property.id === preview.activePropertyId,
  );
  const changed = variants.find(
    (property) => options[property.id] !== property.defaultOptionId,
  );
  return {
    ...preview,
    options,
    activePropertyId: keep
      ? preview.activePropertyId
      : (changed?.id ?? preview.activePropertyId ?? null),
    outputId: sample.outputId,
    ...(sample.familyId !== undefined && { familyId: sample.familyId }),
  };
}

/** The variant option an appearance edit writes to, or undefined for the base appearance. */
export function styleEditTarget(
  recipe: StyleRecipe,
  preview: {
    options: Record<string, string>;
    activePropertyId?: string | null;
  },
): string | undefined {
  const active = recipe.options.find(
    (property): property is VariantProperty =>
      property.kind === "variant" && property.id === preview.activePropertyId,
  );
  if (!active) return;
  const option = stylePreviewOptions(recipe, preview.options)[active.id];
  return option !== active.defaultOptionId || recipe.differences[option]
    ? option
    : undefined;
}

/** Applies an appearance edit to the option the preview shows as active. */
export function applyStyleAppearanceEdit(
  recipe: StyleRecipe,
  preview: {
    options: Record<string, string>;
    activePropertyId?: string | null;
  },
  difference: Partial<StyleAppearance>,
): StyleRecipe {
  const target = styleEditTarget(recipe, preview);
  return target
    ? {
        ...recipe,
        differences: {
          ...recipe.differences,
          [target]: { ...recipe.differences[target], ...difference },
        },
      }
    : { ...recipe, appearance: { ...recipe.appearance, ...difference } };
}

export function removeStyleProperty<
  T extends Pick<StyleRecipe, "options" | "differences">,
>(recipe: T, propertyId: string): T {
  const property = recipe.options.find(
    (property) => property.id === propertyId,
  );
  if (!property) throw new Error("This Style property is no longer available.");
  const removed = new Set(
    property.kind === "variant"
      ? property.options.map((option) => option.id)
      : [],
  );
  return {
    ...recipe,
    options: recipe.options.filter((property) => property.id !== propertyId),
    differences: Object.fromEntries(
      Object.entries(recipe.differences).filter(([id]) => !removed.has(id)),
    ),
  };
}
export function removeStyleOption<
  T extends Pick<StyleRecipe, "options" | "differences">,
>(recipe: T, propertyId: string, optionId: string): T {
  const property = recipe.options.find(
    (property) => property.id === propertyId,
  );
  if (
    !property ||
    property.kind !== "variant" ||
    !property.options.some((option) => option.id === optionId)
  )
    throw new Error("This Style option is no longer available.");
  if (property.options.length <= 1)
    throw new Error("Keep at least one option, or remove the property.");
  const options = property.options.filter((option) => option.id !== optionId);
  return {
    ...recipe,
    options: recipe.options.map((entry) =>
      entry.id === property.id
        ? {
            ...property,
            options,
            defaultOptionId:
              property.defaultOptionId === optionId
                ? options[0].id
                : property.defaultOptionId,
          }
        : entry,
    ),
    differences: Object.fromEntries(
      Object.entries(recipe.differences).filter(([id]) => id !== optionId),
    ),
  };
}

export const stylePropertyOperations = {
  removeProperty(
    editor: StylePropertiesEditor,
    propertyId: string,
  ): StylePropertiesEditor {
    return stylePropertiesEditor(
      removeStyleProperty(
        { options: editor.properties, differences: editor.differences },
        propertyId,
      ),
    );
  },
  duplicateVariantOption(
    editor: StylePropertiesEditor,
    propertyId: string,
    sourceId: string,
    option: VariantOption,
  ): StylePropertiesEditor {
    const property = editor.properties.find((entry) => entry.id === propertyId);
    if (
      !property ||
      property.kind !== "variant" ||
      !property.options.some((entry) => entry.id === sourceId)
    )
      throw new Error("The selected variant option is unavailable.");
    if (
      editor.properties.some(
        (entry) =>
          entry.id === option.id ||
          (entry.kind === "variant" &&
            entry.options.some((item) => item.id === option.id)),
      )
    )
      throw new Error("The new option needs its own identity.");
    return {
      ...editor,
      properties: editor.properties.map((entry) =>
        entry.id === propertyId
          ? {
              ...property,
              options: [...property.options, structuredClone(option)],
            }
          : entry,
      ),
      differences: {
        ...editor.differences,
        ...(editor.differences[sourceId] && {
          [option.id]: structuredClone(editor.differences[sourceId]),
        }),
      },
    };
  },
  makeVariantOptionDefault(
    editor: StylePropertiesEditor,
    propertyId: string,
    optionId: string,
  ): StylePropertiesEditor {
    const property = editor.properties.find((entry) => entry.id === propertyId);
    if (
      !property ||
      property.kind !== "variant" ||
      !property.options.some((entry) => entry.id === optionId)
    )
      throw new Error("The selected variant option is unavailable.");
    if (Object.keys(editor.differences[optionId] ?? {}).length)
      throw new Error(
        "Choose the default before saving differences for this option.",
      );
    return {
      ...editor,
      properties: editor.properties.map((entry) =>
        entry.id === propertyId
          ? { ...property, defaultOptionId: optionId }
          : entry,
      ),
      differences: Object.fromEntries(
        Object.entries(editor.differences).filter(([id]) => id !== optionId),
      ),
    };
  },
  removeVariantOption(
    editor: StylePropertiesEditor,
    propertyId: string,
    optionId: string,
  ): StylePropertiesEditor {
    const property = editor.properties.find((entry) => entry.id === propertyId);
    if (property?.kind === "variant" && property.defaultOptionId === optionId)
      throw new Error("The default option cannot be deleted.");
    return stylePropertiesEditor(
      removeStyleOption(
        { options: editor.properties, differences: editor.differences },
        propertyId,
        optionId,
      ),
    );
  },
  removeBooleanProperty(
    editor: StylePropertiesEditor,
    propertyId: string,
  ): StylePropertiesEditor {
    const property = editor.properties.find((entry) => entry.id === propertyId);
    if (!property || property.kind !== "boolean")
      throw new Error("The boolean property is unavailable.");
    return stylePropertiesEditor(
      removeStyleProperty(
        { options: editor.properties, differences: editor.differences },
        propertyId,
      ),
    );
  },
};
