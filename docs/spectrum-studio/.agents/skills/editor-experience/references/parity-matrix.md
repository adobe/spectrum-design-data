<!-- Copyright 2026 Adobe. All rights reserved. -->

# Parity matrix

Fill one row per capability. Use ✅ works, ⚠️ partly, ❌ missing or broken, and
cite the debt id. Regions come from `editorDefinition.ts`; the other rows are the
user's required parity list and the standard's high-risk criteria.

## Template

| Capability | Criterion | Reference editor | New editor | Debt |
| ---------- | --------- | ---------------- | ---------- | ---- |
| …          | …         | …                | …          | …    |

## Structures vs Styles (baseline)

| Capability                               | Criterion  | Structures        | Styles                  | Debt     |
| ---------------------------------------- | ---------- | ----------------- | ----------------------- | -------- |
| List: add, select, delete                | UL-1       | ✅                | ✅                      |          |
| Metadata and "Used in"                   | PC-3       | ✅                | ⚠️ no description       | DEBT-057 |
| Layers                                   | PR-3       | ✅                | ❌                      | DEBT-057 |
| Canvas selection, pan and zoom           | PR-3       | ✅                | ✅ shared hook          |          |
| Variant options                          | PR-3       | ✅                | ✅                      |          |
| Boolean properties                       | PR-3       | ✅                | ❌ needs a decision     | DEBT-057 |
| Appearance fields bound to tokens        | TE-1, TE-5 | ✅                | ✅                      |          |
| Edit target matches preview              | ET-1       | ✅                | ✅                      |          |
| Rule dialog with generated-token preview | RG-2       | ✅                | ✅                      |          |
| Remove a rule application                | RG-5       | ✅                | ✅                      |          |
| Every delete uses `notify.remove`        | UL-1       | ✅                | ✅                      |          |
| Reference guard on every change          | EM-3       | ✅                | ✅                      |          |
| Rename reconciles Registry terms         | UL-5       | ✅                | ✅                      |          |
| Narrow write commands                    | WP-1       | ✅                | ✅                      |          |
| Per-field Changes reset                  | PC-1       | ✅                | ✅ shared Changes panel |          |
| Own Changes topic                        | PC-1       | ✅                | ✅                      |          |
| Issues as InlineAlerts                   | DG-1       | ✅                | ✅                      |          |
| Illustrated empty state                  | DG-3       | ✅                | ✅                      |          |
| Permutations                             | PR-3       | ✅                | ✅ read-only grid       |          |
| Pickers exclude generated semantics      | TE-3       | ✅                | ✅                      |          |
| One bad row never blanks all semantics   | RG-4       | ✅                | ✅                      |          |
| Typing stays responsive                  | PF-1       | ✅ (not profiled) | ✅ (not profiled)       |          |
| Stories                                  | PS-2       | ✅ 9              | ⚠️ 3, not yet run       | DEBT-057 |
| No stray files                           | PR-2       | ✅                | ✅                      |          |
