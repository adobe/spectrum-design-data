---
title: Color wheel
description: "A color wheel lets users visually change an individual channel of a color on a circular track."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/color-wheel
source_url: https://opensource.adobe.com/spectrum-design-data/components/color-wheel/
tags:
  - component
  - schema
  - inputs
---

A color wheel lets users visually change an individual channel of a color on a circular track.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| value | number | - | - | No | Number (from minValue to maxValue) |
| minValue | number | - | 0 | No | - |
| maxValue | number | - | 360 | No | - |
| step | number | - | 1 | No | - |
| size | number | - | 192 | No | units: px |
| isDisabled | boolean | - | false | No | - |
| color | string | - | - | No | The color whose hue the wheel adjusts (S2 value, HSL or HSB). Accepts a CSS color string: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), hsla(), hsb(), hsba() or transparent (the forms the ramp engine parses). |
