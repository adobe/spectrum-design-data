---
title: Number field
description: "Number fields allow users to enter a numeric value, with optional increment and decrement buttons."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/number-field
source_url: https://opensource.adobe.com/spectrum-design-data/components/number-field/
tags:
  - component
  - schema
  - inputs
---

Number fields allow users to enter a numeric value, with optional increment and decrement buttons.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| label | string | - | - | No | - |
| size | string | s, m, l, xl | m | No | - |
| labelPosition | string | top, side | top | No | - |
| hideLabel | boolean | - | false | No | - |
| isDisabled | boolean | - | false | No | - |
| isError | boolean | - | false | No | - |
| isRequired | boolean | - | false | No | - |
| necessityIndicator | string | text, icon | icon | No | - |
| hideStepper | boolean | - | false | No | If true, hides in-field increment and decrement buttons (stepper). |
| value | string | - | - | No | Number shown in the field, from minValue to maxValue. A string so the recipe can draw it as text. |
| helpText | string | - | - | No | - |
| errorMessage | string | - | - | No | Message shown when the value is invalid. |
| minValue | number | - | - | No | - |
| maxValue | number | - | - | No | - |
| step | number | - | 1 | No | - |
