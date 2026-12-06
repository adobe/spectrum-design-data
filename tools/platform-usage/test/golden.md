# Platform metrics report

## As of

* Repo commit: [`0123456`](https://github.com/adobe/spectrum-design-data/commit/0123456)
* CLI version: design-data 0.0.0
* Live, non-wireframe foundation records: 4
* ios: foundation pin not recorded; source ref not recorded
* react-spectrum: foundation pin not recorded; source ref not recorded
* web-components: foundation pin foundation\@1.0.0; source ref [swc@`abc123d`](https://github.com/swc/spectrum-design-data/commit/abc123def)
* Skipped (no manifest): android (no manifest)

## Notes

* iOS value differences are inflated by the increased-contrast-wins-by-default bug; do not publish the iOS value-difference numbers.
* "Shipped" is the share of live foundation records a platform applies; "used" is measured only for web-components, from component CSS references.

## Implementation level

| Metric                                               | ios          | react-spectrum | web-components                         |
| ---------------------------------------------------- | ------------ | -------------- | -------------------------------------- |
| Applied token records                                | 2            | 2              | 5                                      |
| Foundation records excluded                          | 4            | 4              | 2                                      |
| **Shipped: share of live foundation**                | **50%** (2)  | **50%** (2)    | **75%** (3)                            |
| **Used** (referenced by component CSS)               | not measured | not measured   | 50% (2 records, 3 names, 1 unresolved) |
| Overridden records                                   | 0            | 0              | 1                                      |
| Platform-only (extension) records                    | 0            | 0              | 1                                      |
| Names with value differing from foundation (4 modes) | 0 (0/0)      | 0 (0/1)        | 1 (1/3)                                |
| Recipe gaps (SPEC-076)                               | not recorded | 5              | 3                                      |
| Wireframe records still applied                      | 0            | 0              | 1                                      |

Wireframe records are intentionally kept at web platform level; to be excluded only in legacy-format outputs.

### Kept legacy names (deprecated-only)

| Platform       | Listed                                        | Deprecated-only | Value-changing | Same-value rename | No replacement | Replacement deprecated | Unresolved |
| -------------- | --------------------------------------------- | --------------- | -------------- | ----------------- | -------------- | ---------------------- | ---------- |
| ios            | not computed (no list in the platform README) |                 |                |                   |                |                        |            |
| react-spectrum | 1                                             | 1               | 0              | 0                 | 1              | 0                      | 0          |
| web-components | 3                                             | 3               | 1              | 1                 | 1              | 0                      | 0          |

### Biggest value differences

**ios**: none

**react-spectrum**: none

**web-components**:

* `a` (light-desktop): "#000000" -> "#000008", delta 8

## Pairwise overlap (live, non-wireframe records)

| A              | B              | Both | Union | Jaccard |
| -------------- | -------------- | ---- | ----- | ------- |
| ios            | react-spectrum | 1    | 3     | 0.33    |
| ios            | web-components | 1    | 4     | 0.25    |
| react-spectrum | web-components | 2    | 3     | 0.67    |

Shared by all: 1. Shared by none: 0.

## Platform level (derived by grouping implementations; there is no platform-level manifest yet)

### mobile

Members: ios. Missing (computed from the members that exist): android. Single member: union equals intersection.

* Union (at least one member): 2 (50% of foundation)
* Intersection (all members): 2 (50% of foundation)
* Kept legacy names (union): not computed
* Recipe gaps (total): 0

| Implementation | Shipped | Share | Unique to this implementation | Beyond group intersection | Overridden in intersection |
| -------------- | ------- | ----- | ----------------------------- | ------------------------- | -------------------------- |
| ios            | 2       | 50%   | 2                             | 0 (0%)                    | 0                          |

### web

Members: react-spectrum, web-components

* Union (at least one member): 3 (75% of foundation)
* Intersection (all members): 2 (50% of foundation)
* Kept legacy names (union): 3
* Recipe gaps (total): 8

| Implementation | Shipped | Share | Unique to this implementation | Beyond group intersection | Overridden in intersection |
| -------------- | ------- | ----- | ----------------------------- | ------------------------- | -------------------------- |
| react-spectrum | 2       | 50%   | 0                             | 0 (0%)                    | 0                          |
| web-components | 3       | 75%   | 1                             | 1 (33.3%)                 | 0                          |

### Foundation split (by platform group)

* Shipped by every group: 1 (25%)
* mobile only: 1 (25%)
* web only: 2 (50%)
* Neither / no group: 0 (0%)
