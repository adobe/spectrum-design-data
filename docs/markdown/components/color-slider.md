---
title: Color slider
description: "A color slider lets users visually change an individual channel of a color."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/color-slider
source_url: https://opensource.adobe.com/spectrum-design-data/components/color-slider/
tags:
  - component
  - schema
  - inputs
---

A color slider lets users visually change an individual channel of a color.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| channel | string | hue, saturation, lightness, brightness, red, green, blue, alpha | blue | No | Which channel of the color this slider controls. Use 'alpha' for opacity. |
| value | number | - | - | No | Number (from minValue to maxValue). |
| minValue | number | - | 0 | No | - |
| maxValue | number | - | 100 | No | - |
| step | number | - | 1 | No | - |
| orientation | string | horizontal, vertical | horizontal | No | - |
| length | number | - | 192 | No | units: px |
| isDisabled | boolean | - | false | No | - |
| label | string | - | Blue | No | The field label text (Figma Show label, RSP label). |
| color | string | - | #3b63fb | No | The color whose channel the slider adjusts (S2 value). The gradient ramp is computed from it and the channel. Accepts a CSS color string: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), hsla(), hsb(), hsba() or transparent (the forms the ramp engine parses). |
| colorSpace | string | hsl, hsb, rgb | - | No | The color space the channel belongs to (S2 colorSpace). Defaults to the color's own space, or the one the channel belongs to. |
