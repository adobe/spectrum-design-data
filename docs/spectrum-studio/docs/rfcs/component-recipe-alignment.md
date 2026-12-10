<!-- Copyright 2026 Adobe. All rights reserved. -->

# RFC draft: component recipe alignment

Status: local draft, not submitted or accepted upstream. It collects every
change to design-data component data (`packages/design-data/components/`) and
visual recipes (`packages/design-data/visuals/`) that Studio finds while
importing a component. Studio does not edit design-data; these changes are
made on `main` once accepted.

## Why

Studio's Registry is the classification standard: mutually exclusive
categories of terms, each term used for one concept only. Design-data's
component declarations and visual recipes are older and sometimes name a
concept differently, or put it in a different kind of group. When a recipe
and the Registry disagree, Studio follows the Registry and records the
difference here, so the recipes are updated rather than translated forever.

Each entry is added only after the user confirms the change (see the
`component-model` skill, "Importing a design-data component").

## Entry format

| Field | Meaning |
| --- | --- |
| Id | `CRA-###`, never reused |
| Component | design-data component id |
| Source | File and field that changes (component data or visual recipe) |
| Today | How design-data classifies and names it |
| Registry | Registry category and term it aligns to |
| Change on main | What to change, in the recipe or its source data |
| Confirmed | Date the user confirmed the change |

## Entries

### CRA-001 to CRA-004: Interactive context and Interaction are separate categories

The Registry has two mutually exclusive categories that people loosely call
"states". Neither is called "state" in the Registry, and design-data should
not group them under one `states` list:

- **Interactive context** (`interactiveContext`): selected, disabled, loading.
- **Interaction** (`interaction`): default, hover, focus, down, drag.

Design-data's action button today:

- declares selected, disabled and pending as boolean `options`;
- lists interaction terms in `states` (`hover`, `down`, `keyboard-focus`);
- gates them in the visual recipe with facets (`facets.selected`,
  `facets.disabled`) or option conditions.

| Id | Component | Source | Today | Registry | Change on main | Confirmed |
| --- | --- | --- | --- | --- | --- | --- |
| CRA-001 | action-button | `components/action-button.json` `options.isSelected`; `visuals/action-button.json` `facets.selected` | Boolean option `isSelected` | Interactive context: selected | Remove the option; declare `selected` under Interactive context. Recipe conditions read Interactive context. The constraint tying `isEmphasized` to `isSelected: true` points at Interactive context `selected`. | 2026-12-10 |
| CRA-002 | action-button | `options.isDisabled`; recipe `facets.disabled` | Boolean option `isDisabled` | Interactive context: disabled | Remove the option; declare `disabled` under Interactive context. Recipe conditions read Interactive context. | 2026-12-10 |
| CRA-003 | action-button | `options.isPending`; `anatomy[].presentWhen.options.isPending`; recipe conditions | Boolean option `isPending` | Interactive context: loading | Rename "pending" to "loading" everywhere. Remove the option; declare `loading` under Interactive context. Anatomy `presentWhen` and recipe conditions read Interactive context. | 2026-12-10 |
| CRA-004 | action-button | `states` | One `states` list holding `hover`, `down`, `keyboard-focus` | Interaction: default, hover, focus, down | Rename the list to Interaction. Rename `keyboard-focus` to the Registry term `focus`. | 2026-12-10 |

Design-data needs one way to declare each Registry category on a component,
so Interactive context and Interaction stay separate and use only Registry
terms. The exact field names are for design-data to choose; they should
match the Registry category keys.

The same pattern is expected on other components (for example
`isDisabled`). Add one entry per component as each is imported.
