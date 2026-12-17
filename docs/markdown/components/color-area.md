---
title: Color area
description: "A color area allows users to visually select two properties of a color simultaneously. It's commonly used together with a color slider or color wheel."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/color-area
source_url: https://opensource.adobe.com/spectrum-design-data/components/color-area/
tags:
  - component
  - schema
  - inputs
---

A color area allows users to visually select two properties of a color simultaneously. It's commonly used together with a color slider or color wheel.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| x-value | number | - | - | No | Number (from x-minValue to x-maxValue) |
| x-minValue | number | - | 0 | No | - |
| x-maxValue | number | - | 100 | No | - |
| y-value | number | - | - | No | Number (from y-minValue to y-maxValue) |
| y-minValue | number | - | 0 | No | - |
| y-maxValue | number | - | 100 | No | - |
| step | number | - | 1 | No | - |
| width | number | - | 192 | No | units: px |
| height | number | - | 192 | No | units: px |
| isDisabled | boolean | - | false | No | - |
| color | string | - | #ff0000 | No | The color whose two channels the area adjusts (S2 value). The gradient is computed from it and the channels. Accepts a CSS color string: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), hsla(), hsb(), hsba() or transparent (the forms the ramp engine parses). |
| colorSpace | string | rgb, hsl, hsb | hsb | No | The color space of the two channels (S2 colorSpace). Defaults to hsb. |
| xChannel | string | hue, saturation, lightness, brightness, red, green, blue | saturation | No | The color channel on the horizontal axis (S2 xChannel). Must differ from yChannel. |
| yChannel | string | hue, saturation, lightness, brightness, red, green, blue | brightness | No | The color channel on the vertical axis (S2 yChannel). Must differ from xChannel. |
