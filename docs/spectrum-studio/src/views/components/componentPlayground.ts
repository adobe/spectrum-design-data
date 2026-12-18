// Copyright 2026 Adobe. All rights reserved.
// Which properties the View mode playground exposes, in order, and where it
// starts.
import {
  defaultSelection,
  propertyValues,
} from "../../features/components/constraints";
import type { Selection } from "../../features/components/editorModel";
import {
  INTERACTION_PROPERTY_ID,
  INTERACTIVE_CONTEXT_PROPERTY_ID,
  interactionForRecipeState,
  isStateAxisProperty,
  LEGACY_DISABLED_OPTION,
  selectionToLegacyOptions,
} from "../../features/components/interactionAxes";
import type { OptionProperty } from "../../features/option-groups/model";

/** What the visitor is doing to the live preview right now. */
export type LiveInteraction = {
  hovered: boolean;
  pressed: boolean;
  /** Focused from the keyboard (`:focus-visible`), not by a click. */
  focused: boolean;
};

export const NO_INTERACTION: LiveInteraction = {
  hovered: false,
  pressed: false,
  focused: false,
};

/** Whether the selection draws the component disabled, so it ignores input. */
export const isDisabledSelection = (selection: Selection) =>
  LEGACY_DISABLED_OPTION in selectionToLegacyOptions(selection);

/**
 * The selection the live preview draws: the visitor's picks with Interaction
 * following the pointer and keyboard (down, then focus, then hover, else the
 * default). A state the component doesn't offer, or a disabled component,
 * keeps the default. Without an Interaction property the selection is kept.
 */
export function liveSelection(
  properties: readonly OptionProperty[],
  selection: Selection,
  live: LiveInteraction,
): Selection {
  const interaction = properties.find(
    (property) => property.id === INTERACTION_PROPERTY_ID,
  );
  if (!interaction) return selection;
  const offered = propertyValues(interaction);
  const preferred = defaultSelection([interaction])[INTERACTION_PROPERTY_ID];
  const fallback = offered.includes(preferred) ? preferred : offered[0];
  const state = isDisabledSelection(selection)
    ? undefined
    : live.pressed
      ? "down"
      : live.focused
        ? "keyboard-focus"
        : live.hovered
          ? "hover"
          : undefined;
  const id = state && interactionForRecipeState(state);
  return {
    ...selection,
    [INTERACTION_PROPERTY_ID]: id && offered.includes(id) ? id : fallback,
  };
}

/**
 * The exposed properties (own, then those included from structures with only
 * their allowed values), then Interactive context and Interaction. Structure
 * options the component fixes or follows are not in `allProperties`, so they
 * never appear.
 */
export function playgroundProperties(
  properties: readonly OptionProperty[],
): OptionProperty[] {
  const states = [INTERACTIVE_CONTEXT_PROPERTY_ID, INTERACTION_PROPERTY_ID]
    .map((id) => properties.find((property) => property.id === id))
    .filter((property): property is OptionProperty => !!property);
  return [
    ...properties.filter((property) => !isStateAxisProperty(property)),
    ...states,
  ];
}

/**
 * Every property starts at its default; the visitor's picks override them. A
 * value the property doesn't offer (a default outside the allowed options)
 * becomes its first offered value, so every selection has a drawing.
 */
export const playgroundSelection = (
  all: readonly OptionProperty[],
  picked: Selection,
): Selection => {
  const chosen: Selection = { ...defaultSelection(all), ...picked };
  for (const property of all) {
    const values = propertyValues(property);
    if (!values.includes(chosen[property.id])) chosen[property.id] = values[0];
  }
  return chosen;
};
