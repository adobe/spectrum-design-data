---
title: Combo box
description: "Combo boxes combine a text entry with a picker menu, allowing users to filter longer lists to only the selections matching a query."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/combo-box
source_url: https://opensource.adobe.com/spectrum-design-data/components/combo-box/
tags:
  - component
  - schema
  - inputs
---

Combo boxes combine a text entry with a picker menu, allowing users to filter longer lists to only the selections matching a query.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| label | string | - | - | No | - |
| labelPosition | string | top, side, in line | top | No | - |
| value | string | - | - | No | - |
| width | number | - | - | No | - |
| size | string | s, m, l, xl | m | No | - |
| isRequired | boolean | - | false | No | - |
| necessityIndicator | string | text, icon | icon | No | - |
| hasAutocomplete | boolean | - | false | No | - |
| menuTrigger | string | input, focus, manual | input | No | - |
| isError | boolean | - | false | No | - |
| isDisabled | boolean | - | false | No | - |
| isPopulated | boolean | - | true | No | Whether the field holds a value. An unpopulated field shows the placeholder text. Defaults to true so a field drawn with a value keeps the value color. |
| isReadOnly | boolean | - | false | No | - |
| description | string | - | - | No | - |
| errorMessage | string | - | - | No | - |
| items | array | - | - | No | The options listed in the menu, as a flat list. |
