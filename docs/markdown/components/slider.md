---
title: Slider
description: "Sliders allow users to quickly select a value within a range. They should be used when the upper and lower bounds to the range are invariable."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/slider
source_url: https://opensource.adobe.com/spectrum-design-data/components/slider/
tags:
  - component
  - schema
  - inputs
---

Sliders allow users to quickly select a value within a range. They should be used when the upper and lower bounds to the range are invariable.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| label | string | - | - | No | - |
| labelPosition | string | top, side | top | No | - |
| value | number | - | - | No | from minValue to maxValue |
| minValue | number | - | 0 | No | - |
| maxValue | number | - | 100 | No | - |
| isRange | boolean | - | false | No | If true, the slider will allow selection of a range of values by displaying two handles. |
| step | number | - | 1 | No | - |
| orientation | string | horizontal, vertical | horizontal | No | - |
| valueFormat | string | - | - | No | This will vary depending on implementation. |
| width | number | - | - | No | - |
| hasFill | boolean | - | false | No | - |
| fillStart | number | - | 0 | No | Value the fill starts from; the fill runs from here to the handle (an offset slider). Applies when hasFill is true. |
| isEditable | boolean | - | false | No | - |
| isDisabled | boolean | - | false | No | - |
| size | string | s, m, l, xl, small, medium, large, extra-large | m | No | - |
| isEmphasized | boolean | - | false | No | - |
| trackStyle | string | thin, thick, ramp | thin | No | Rail style: thin, thick, or a ramp that widens toward the maximum. |
| handleStyle | string | default, precise | default | No | Precise draws the smaller handle for fine adjustment. |
