<!-- Copyright 2026 Adobe. All rights reserved. -->

# Component model standard

Each criterion is checkable. Cite its id in tests (`// C3`) and PRs.

## Model

| Id | Criterion | Decision |
|---|---|---|
| C1 | Editing with an option selected changes that option in every combination. | E6 |
| C2 | Every value shows where it came from and what it overrode. | D2 |
| C3 | Exceptions are named, have a reason, are counted, and are flagged when unreachable or overlapping. | D4 |
| C4 | Structures store no color or decoration. | D1 |
| C5 | Rules match meanings and states by Registry term, never by label. | — |
| C6 | Structure options are exposed (with mapping), fixed, or follow a condition. | — |
| C7 | Conflicts resolve by specificity, then priority, matching the design-data spec. | D2 |
| C8 | Switching preview options never changes saved defaults. | — |
| C9 | Booleans can drive any difference, not only visibility. | D6 |
| C10 | Slots have a kind; exposed slots can limit their contents; open slots generate no data and appear only in the spec. | — |

## Editor

| Id | Criterion | Decision |
|---|---|---|
| C11 | Picking options in the preview sets the editing target. | E6 |
| C12 | The right panel edits only the selected layer. | — |
| C13 | Pan and zoom never re-render the component. | — |
| C14 | Every blocked Grid cell names the rule that blocks it. | — |
| C15 | Every editor region uses the shared component listed in the reuse map. | — |

Decision ids refer to `docs/component-model.md`. A dash means the criterion
follows from the model as a whole.

## How to prove a criterion

- **Model criteria:** a unit test that changes an upstream input and checks
  the affected outcome, an unchanged unrelated outcome, and agreement between
  `resolve` and `projection`.
- **Editor criteria:** a Storybook play test, or a static check for C15
  (`editor-contract-static`).
- Screenshots alone do not prove a criterion.
