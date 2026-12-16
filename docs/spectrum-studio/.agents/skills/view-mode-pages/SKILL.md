---
name: view-mode-pages
description: Checklist for building or changing a read-only View mode page in spectrum-studio (Foundations, Registry and any page that branches on editModeAtom). Covers the shared ViewModePage shell, reuse of existing S2 and Studio components, data-generated content, term capitalization, read-only dialogs, stories and tests. Read before planning or implementing any View mode page or section.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# View mode pages

Most Studio visitors can't edit. View mode shows them the system as a
documentation page, generated from the data. Edit mode is the systems
designer's workspace and stays as it is.

## Pieces to reuse

| Need | Reuse |
| --- | --- |
| Page layout, sections, "On this page" | `ViewModePage` and `ViewModeSection` in `src/views/view-mode/ViewModePage.tsx` (subsections nest in "On this page"; `embedded` when the page sits inside another page's body) |
| Section tracking, jumps | `currentSection.ts`, `anchors.ts` (`sectionAnchor`, `jumpTo`), `onCurrentChange` |
| Names, copy, details | `Term`, `CopyNameButton`, `ViewDetailsButton`, `DetailsLink`, `TokenLink` in `src/views/view-mode/parts.tsx` |
| Tables | S2 `TableView`, as in `FoundationTokenTable`: `isQuiet`, `overflowMode="wrap"`, `selectionMode="none"`, dynamic columns |
| Search, filters | S2 `SearchField`; `DialogTrigger` + `ActionButton` + `Popover` with S2 `CheckboxGroup`s; S2 `TagGroup` chips with `onRemove` and "Clear all" (see `TaxonomyViewPage`) |
| Deprecation | `DeprecatedBadge`, with "Use X instead" from `lifecycle.replacedBy` |
| Previews with structure | The `view-mode-guides` skill |

## Checklist

Every View mode page must pass all of these:

1. The page branches on `editModeAtom`. Edit mode renders and behaves exactly
   as before.
2. It uses the shared page shell, its section headings and "On this page". No
   second page layout.
3. Tables use S2 `TableView` in the `FoundationTokenTable` pattern.
4. It reuses the existing tabs, pickers and controls. No parallel versions.
5. All content comes from data: headings, descriptions, counts, examples. No
   hand-written text that only fits today's data. Sections with nothing to show
   are left out.
6. Names shown as names use `Term` (capitalized by CSS). Exact token names stay
   exactly as written (`TokenNameTag`).
7. Details open in the existing dialogs, in their read-only form. Trim
   edit-only fields there rather than building a new dialog.
8. View state (search, filters, selections) is temporary, has its own atom
   separate from Edit mode, and is never saved to design data.
9. Any custom part is listed in the plan with the reason no existing component
   fits, before it is built.
10. It has Storybook stories (default, filtered, empty or no results, and any
    data-shaped variation such as a missing column) and focused tests for the
    derived data it shows.

## Layout notes

- A pinned toolbar is CSS only (`position: sticky` inside its section). If the
  page needs one, let `ViewModePage` scroll itself (the parents must pass
  `flex: 1; min-height: 0` down) and set `--view-mode-sticky-offset` so jumped-to
  headings land below it.
- Group related sections by scale or item: "How X works" then "X", for each,
  rather than all explanations first.
