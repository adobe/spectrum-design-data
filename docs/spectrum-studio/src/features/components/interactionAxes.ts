// Copyright 2026 Adobe. All rights reserved.
import { ORDERED_CATEGORY_IDS } from "../taxonomy/orderedVocabulary";
import type { OptionProperty, VariantProperty } from "../option-groups/model";
import type { JsonObject } from "./model";
import type { Selection } from "./editorModel";

export const LEGACY_SELECTED_OPTION = "isSelected";
export const LEGACY_DISABLED_OPTION = "isDisabled";
export const LEGACY_LOADING_OPTION = "isPending";

export const INTERACTIVE_CONTEXT_PROPERTY_ID = "studio.interactive-context";
export const INTERACTION_PROPERTY_ID = "studio.interaction";
export const INTERACTIVE_CONTEXT_REST_ID = "rest";

const INTERACTIVE_CONTEXT_TERMS = {
  selected: "50becbf0-9cf5-4df6-a656-dd9cb1d66a60",
  disabled: "b22bd8a4-08c2-4186-ba99-cda3b29ad344",
  loading: "f35609ce-cce8-422a-a504-fd4e7a92e792",
} as const;

const INTERACTION_TERMS = {
  default: "7e0af4fe-fa80-4f0a-ab95-448324ee8e9a",
  hover: "47dccbe1-70ac-4879-a770-93f292b48907",
  focus: "83361a0d-207e-43fc-83c9-259346571c22",
  down: "1ef67476-ec27-4587-99b3-85512a392fa7",
  drag: "e5660667-58fe-4c1c-b914-dfdef87116e0",
} as const;

const INTERACTION_TO_RECIPE_STATE: Record<string, string | undefined> = {
  [INTERACTION_TERMS.default]: undefined,
  [INTERACTION_TERMS.hover]: "hover",
  [INTERACTION_TERMS.focus]: "keyboard-focus",
  [INTERACTION_TERMS.down]: "down",
  [INTERACTION_TERMS.drag]: undefined,
};

const RECIPE_STATE_TO_INTERACTION = Object.fromEntries(
  Object.entries(INTERACTION_TO_RECIPE_STATE)
    .filter(([, state]) => typeof state === "string")
    .map(([id, state]) => [state!, id]),
);

/** The Interaction option id for a recipe state such as `hover`. */
export const interactionForRecipeState = (state: string): string | undefined =>
  RECIPE_STATE_TO_INTERACTION[state];

export const INTERACTIVE_CONTEXT_PROPERTY: VariantProperty = {
  id: INTERACTIVE_CONTEXT_PROPERTY_ID,
  kind: "variant",
  name: "Interactive context",
  categoryId: ORDERED_CATEGORY_IDS.interactiveContext,
  classification: {},
  defaultOptionId: INTERACTIVE_CONTEXT_REST_ID,
  options: [
    { id: INTERACTIVE_CONTEXT_REST_ID, name: "Rest", classification: {} },
    {
      id: INTERACTIVE_CONTEXT_TERMS.selected,
      name: "Selected",
      classification: {
        [ORDERED_CATEGORY_IDS.interactiveContext]:
          INTERACTIVE_CONTEXT_TERMS.selected,
      },
    },
    {
      id: INTERACTIVE_CONTEXT_TERMS.disabled,
      name: "Disabled",
      classification: {
        [ORDERED_CATEGORY_IDS.interactiveContext]:
          INTERACTIVE_CONTEXT_TERMS.disabled,
      },
    },
    {
      id: INTERACTIVE_CONTEXT_TERMS.loading,
      name: "Loading",
      classification: {
        [ORDERED_CATEGORY_IDS.interactiveContext]:
          INTERACTIVE_CONTEXT_TERMS.loading,
      },
    },
  ],
};

export const INTERACTION_PROPERTY: VariantProperty = {
  id: INTERACTION_PROPERTY_ID,
  kind: "variant",
  name: "Interaction",
  categoryId: ORDERED_CATEGORY_IDS.interaction,
  classification: {},
  defaultOptionId: INTERACTION_TERMS.default,
  options: [
    {
      id: INTERACTION_TERMS.default,
      name: "Default",
      classification: {
        [ORDERED_CATEGORY_IDS.interaction]: INTERACTION_TERMS.default,
      },
    },
    {
      id: INTERACTION_TERMS.hover,
      name: "Hover",
      classification: {
        [ORDERED_CATEGORY_IDS.interaction]: INTERACTION_TERMS.hover,
      },
    },
    {
      id: INTERACTION_TERMS.focus,
      name: "Focus",
      classification: {
        [ORDERED_CATEGORY_IDS.interaction]: INTERACTION_TERMS.focus,
      },
    },
    {
      id: INTERACTION_TERMS.down,
      name: "Down",
      classification: {
        [ORDERED_CATEGORY_IDS.interaction]: INTERACTION_TERMS.down,
      },
    },
    {
      id: INTERACTION_TERMS.drag,
      name: "Drag",
      classification: {
        [ORDERED_CATEGORY_IDS.interaction]: INTERACTION_TERMS.drag,
      },
    },
  ],
};

export const isStateAxisProperty = (property: OptionProperty) =>
  property.id === INTERACTIVE_CONTEXT_PROPERTY_ID ||
  property.id === INTERACTION_PROPERTY_ID;

export const hasLegacyInteractiveContextOptions = (
  options: Record<string, unknown>,
) =>
  LEGACY_SELECTED_OPTION in options ||
  LEGACY_DISABLED_OPTION in options ||
  LEGACY_LOADING_OPTION in options;

export const selectionToRenderStates = (selection: Selection) => {
  const state =
    INTERACTION_TO_RECIPE_STATE[String(selection[INTERACTION_PROPERTY_ID])];
  return state ? [state] : [];
};

export const selectionToLegacyOptions = (selection: Selection) => {
  const interactive = String(selection[INTERACTIVE_CONTEXT_PROPERTY_ID] ?? "");
  return {
    ...(interactive === INTERACTIVE_CONTEXT_TERMS.selected && {
      [LEGACY_SELECTED_OPTION]: true,
    }),
    ...(interactive === INTERACTIVE_CONTEXT_TERMS.disabled && {
      [LEGACY_DISABLED_OPTION]: true,
    }),
    ...(interactive === INTERACTIVE_CONTEXT_TERMS.loading && {
      [LEGACY_LOADING_OPTION]: true,
    }),
  };
};

/**
 * Converts recipe `when` conditions into state-axis selections, or `undefined`
 * when they cannot be represented by the editor model.
 */
export function selectionFromRecipeWhen(when: JsonObject) {
  const output: Selection = {};
  const options =
    when.options &&
    typeof when.options === "object" &&
    !Array.isArray(when.options)
      ? (when.options as Record<string, unknown>)
      : undefined;
  const states = Array.isArray(when.states) ? when.states : undefined;
  if (options) {
    const active = [
      options[LEGACY_SELECTED_OPTION] === true
        ? INTERACTIVE_CONTEXT_TERMS.selected
        : undefined,
      options[LEGACY_DISABLED_OPTION] === true
        ? INTERACTIVE_CONTEXT_TERMS.disabled
        : undefined,
      options[LEGACY_LOADING_OPTION] === true
        ? INTERACTIVE_CONTEXT_TERMS.loading
        : undefined,
    ].filter(
      (
        value,
      ): value is
        | (typeof INTERACTIVE_CONTEXT_TERMS)["selected"]
        | (typeof INTERACTIVE_CONTEXT_TERMS)["disabled"]
        | (typeof INTERACTIVE_CONTEXT_TERMS)["loading"] => value !== undefined,
    );
    if (active.length > 1) return undefined;
    if (active.length === 1)
      output[INTERACTIVE_CONTEXT_PROPERTY_ID] = active[0];
    if (
      [
        LEGACY_SELECTED_OPTION,
        LEGACY_DISABLED_OPTION,
        LEGACY_LOADING_OPTION,
      ].some((key) => key in options && options[key] !== true)
    )
      return undefined;
  }
  if (states !== undefined) {
    if (states.length > 1) return undefined;
    if (states.length === 1) {
      const mapped = RECIPE_STATE_TO_INTERACTION[String(states[0])];
      if (!mapped) return undefined;
      output[INTERACTION_PROPERTY_ID] = mapped;
    }
  }
  return output;
}

export function whenFromStateSelection(selection: Selection) {
  const options = selectionToLegacyOptions(selection);
  const states = selectionToRenderStates(selection);
  return {
    ...(Object.keys(options).length > 0 && { options }),
    ...(states.length > 0 && { states }),
  };
}
