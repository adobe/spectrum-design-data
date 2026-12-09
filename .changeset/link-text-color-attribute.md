---
"@adobe/spectrum-design-data": patch
---

Migrate the 10 link text color records to property `color` with attribute `content`.

| Record | Variant / option | Old | New |
| --- | --- | --- | --- |
| 8c3ab299, 23a4b93f, f832683f, b49a4e0c | default; hover, down, keyboard-focus | `content-color` | `color` + `content` |
| 640cbe74, 08fbc0f3, 44523a87, 6d62c862 | secondary; hover, down, keyboard-focus | `content-color` | `color` + `content` |
| 930a3dc6, 0d29a9e4 | staticColor white, black | `color` | `color` + `content` |

The link recipe selectors follow the attribute. Static white and black still win over the
secondary variant. No rendering changes and no legacy output changes.
