---
title: Checkbox
description: "Checkboxes allow users to select multiple items from a list of individual items, or to mark one individual item as selected."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/checkbox
source_url: https://opensource.adobe.com/spectrum-design-data/components/checkbox/
tags:
  - component
  - schema
  - inputs
---

Checkboxes allow users to select multiple items from a list of individual items, or to mark one individual item as selected.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| label | string | - | - | No | When the label is not defined, the checkbox appears as a standalone checkbox. |
| isSelected | boolean | - | false | No | - |
| isIndeterminate | boolean | - | false | No | When a checkbox is indeterminate, it overrides the selection state. |
| size | string | s, m, l, xl | m | No | - |
| isEmphasized | boolean | - | false | No | - |
| isDisabled | boolean | - | false | No | - |
| isReadOnly | boolean | - | false | No | Behavior only: the checkbox stays focusable and shows hover and press feedback but does not change value, and exposes aria-readonly. No distinct read-only visual is defined in react-spectrum S2. |
| isRequired | boolean | - | false | No | Whether the checkbox must be selected. |
| isError | boolean | - | false | No | - |
