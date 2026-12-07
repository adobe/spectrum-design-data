<!-- Copyright 2026 Adobe. All rights reserved. -->

# Anatomy layout-group audit (December 2026)

**Status:** Report only. No anatomy, recipe, relationship or sheet data changes in this PR.\
**Base:** `origin/main` at [`38bd86b`](https://github.com/adobe/spectrum-design-data/commit/38bd86bb4).\
**Owner of the decisions:** the anatomy review (owner: Garth; Design confirms later).

## Why

The anatomy format now says a part is warranted when a design source names it and it owns a value (a style, size, gap, alignment bound by a record or a recipe), is a slot, or is a region an option toggles. A layout group the design names and a recipe lays out is a part when it meets one of those tests ([Anatomy format: What is a part](../../packages/design-data-spec/spec/anatomy-format.md#what-is-a-part)). Before that rule, review notes dropped "a grouping with no style of its own" (checkbox and switch `control` is the example). This audit looks for groupings that were dropped under the old rule and would be kept under the new one.

## Scope and a correction

* The roadmap count of 18 reviewed components is stale. On `origin/main` 92 component files carry `anatomyReview`: 89 with `status: reviewed` and 3 with `status: draft` (`floating-action-button`, `form-item`, `tray`; not owner-reviewed, scanned but marked draft).
* Method (mechanical, data only, Figma not called). For every one of the 92 components, from `packages/design-data`:
  1. Parts and slots from `components/<name>.json`.
  2. Relationship records (`relationships/<name>.json`) whose `part` or `between.from`/`between.to` is not a declared part (axis edges `top`, `start-edge` and the like are ignored).
  3. Recipes (`visuals/<name>.json`, 75 of 92 exist) whose part keys, `part` references or token `anatomy` references are not declared parts.
  4. Layout tokens (`tokens/*.json`, live records only) whose `name.anatomy` is not a declared part.
  5. `anatomyReview.notes` sentences that mention groups, wrappers, rows, removed or dropped parts.
* Because the recipe engine draws only declared parts, a recipe can never lay out an unnamed group. The recipe check therefore found only token references (`workflow-icon`, `list-item`, `field`), not groups. The real evidence of a dropped group is a relationship endpoint or a review note that names a word that is not a part.

## Result

| Verdict                                | Count | Components                                                                                                                                                                         |
| -------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Confirmed precedent, already applied   | 1     | `accordion` (`actions`)                                                                                                                                                            |
| Candidate group, owner decision needed | 7     | `checkbox`, `switch`, `select-box`, `in-line-alert`, `list-view`, `stack-item`, `tag-group`                                                                                        |
| Flagged by the scan, not warranted     | 13    | `action-group`, `avatar-group`, `breadcrumbs`, `button-group`, `color-loupe`, `meter`, `progress-bar`, `segmented-control`, `swatch-group`, `swatch`, `table`, `tabs`, `tree-view` |
| No evidence of a dropped group         | 71    | every other component, including the 3 drafts                                                                                                                                      |

No scanned component has a decisively warranted missing group. The 7 candidates are borderline: each rests on a name a relationship record uses (a Figma frame word), and none has a recipe or record that binds a value to the group itself.

### First instance: accordion `actions`

Already in the accordion anatomy on `origin/main`. `components/accordion.json` declares `actions` inside `header` (`contains: disclosure-icon, title, actions`), and the `actions` slot names it as its part (`accepts: action-button, switch`, `max: 2`). The review notes say `direct-actions` was renamed `actions` (registry term) and kept "because the recipe lays it out as a row" (row with its own gap). Nothing is left to change; this is the reference case for the other rows below.

Other groups the review already added under the same logic, for comparison: `steplist` `row`, `tabs` `row`, `standard-panel` `header-area`, `slider` `control` (owns the target height by size), `help-text` row (the container itself).

## Candidates

### 1. `checkbox` and `switch`: `control`

* Evidence: notes say "control removed (a grouping with no style of its own); its size moved to box" (checkbox) and "to track" (switch). 8 relationship records each use `control` as an endpoint (`top`→`control`, `control`→`label`, e.g. `relationships/checkbox.json`, 4 sizes each). The recipe binds the gap on `container` with `between: {from: control, to: label}` (`visuals/checkbox.json`).
* The format names this exact case as excluded: a `control` that only wraps `box` and `checkmark` ([What is not anatomy](../../packages/design-data-spec/spec/anatomy-format.md)). Contrast `slider`, where `control` is kept because it owns a height.
* Verdict: NOT warranted under the new rule. The records name an endpoint, the gap is owned by `container`, and the size is owned by `box`/`track`.
* Open point: the endpoint word `control` is not a part. Follow-on data if the owner wants it resolved: re-point `from: control` to `box` (checkbox) and `track` (switch) in 16 relationship records and the two recipes. No anatomy change.

### 2. `select-box` and `in-line-alert`: `content`

* Evidence: `select-box` notes cite the Figma "Content frame, Text frame". Three relationship records use `start-edge`/`end-edge`/`top-edge` → `content` (horizontal orientation); `in-line-alert` has four (edge → `content`, notes: "Figma Heading and Content"). `content` is a registry term. In both recipes the container holds the text parts directly and owns the gap (`in-line-alert` container is a column of `title` and `description`).
* Verdict: borderline. The edge padding is a container value measured to a frame, and no value is bound to the frame itself.
* If the owner wants it: add `content` (registry term) inside `container`, holding `label`/`description` (`select-box`) or `title`/`description`/`link`/`button` (`in-line-alert`); move the edge-to-content padding scope from `container` to `content` only if Design confirms the frame carries the padding; update both recipes to nest the children under `content`. Needs a spec-sheet block check for both.

### 3. `list-view` and `stack-item`: `text` and `item`

* Evidence: `list-view` relationships use `text` (7 records, "content items to text", edge → text) and `workflow-icon`; `stack-item` has an `item`→`item` `space-between` record. Both components declare `label` and `description` as separate parts with `container` as a row.
* Verdict: NOT warranted by data. `text` is the registry word for label plus description; no recipe bound a value to a group of the two. `item`→`item` is the gap between repeated rows (`row`/items host), not a group.
* If Design confirms a Figma "Text" frame: a `text` part (registry term) in `stack-item` holding `label` and `description`, with the `list-view` and `tree-view` records re-scoped.

### 4. `tag-group`: actions container

* Evidence: notes record an open design question: Figma Top-label variants put the action button inside the Tag wrapper next to the tags; React Spectrum renders it in its own actions container. `action-button` is a sibling of the `tags` host and is shown by the `actionLabel` option.
* Verdict: borderline, unresolved by the source. It would be warranted only if a recipe or record gives the group its own gap or alignment (none found).
* If Design confirms: add `actions` (registry term) as a part inside `container` holding `action-button`, as in `accordion`.

## Flagged by the scan, not warranted

| Component                                                                | Unresolved word                               | Evidence and reason                                                                                                                                               |
| ------------------------------------------------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `action-group`, `button-group`, `avatar-group`, `swatch-group`, `swatch` | `action-button`, `button`, `avatar`, `swatch` | Records name the child component. The host part is `action-buttons`, `buttons`, `avatars`, `swatches`: a naming mismatch with the host part, not a missing group. |
| `breadcrumbs`                                                            | `text`, `top-text`, `bottom-text`             | Spacing between two text lines of `breadcrumb-title`; a derived pair, no group.                                                                                   |
| `meter`, `progress-bar`                                                  | `text`                                        | The Figma Header frame is already the `header` part.                                                                                                              |
| `table`                                                                  | `visual`, `text`                              | "Visual" is a category (icon, avatar, thumbnail), not a frame.                                                                                                    |
| `color-loupe`                                                            | `color-handle`                                | A nested component, not a group.                                                                                                                                  |
| `segmented-control`, `tabs`, `tree-view`                                 | `workflow-icon`                               | Token references to the icon, not groups.                                                                                                                         |

Also checked and excluded by the rule: the layout-only `Component wrapper` frames of `checkbox-group` and `radio-group` (options host exists), the wrapper frames of `illustrated-message`, `date-field` and `time-field` literal separators, and the `color-slider` stacking note (an engine limit on stacks in a non-root box, not a group).

## Decision table for the owner

| #  | Question                                          | Options                                                                                                                | Recommend |
| -- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------- |
| Q1 | `control` in checkbox and switch                  | a: keep excluded, leave endpoints as is; b: keep excluded, re-point 16 records to `box`/`track`; c: add `control` part | b         |
| Q2 | `content` in select-box and in-line-alert         | a: no part; b: add `content` part; c: ask Design whether the frame carries the padding first                           | c         |
| Q3 | `text` in stack-item (and list-view, tree-view)   | a: no part; b: add `text` part; c: ask Design                                                                          | a         |
| Q4 | `actions` in tag-group                            | a: leave sibling `action-button`; b: add `actions` group; c: wait for Design (open design question)                    | c         |
| Q5 | Endpoint words that are not parts (21 components) | a: leave (Figma vocabulary); b: add a validator rule that endpoints resolve to parts or edges                          | a         |

## Gates

* `design-data validate` and the moon `design-data:validate` task are unaffected: this PR adds one markdown file and touches no data.
* The file is outside `docs/site/src`, so the docs-site build does not pick it up. No changeset: no published package changes.
