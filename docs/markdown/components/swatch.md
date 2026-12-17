---
title: Swatch
description: "A swatch shows a small sample of a fill — such as a color, gradient, texture, or material — that is intended to be applied to an object."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/swatch
source_url: https://opensource.adobe.com/spectrum-design-data/components/swatch/
tags:
  - component
  - schema
  - inputs
---

A swatch shows a small sample of a fill — such as a color, gradient, texture, or material — that is intended to be applied to an object.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| preview | string | - | - | No | The swatch color, as a CSS color: #rgb, #rrggbb (with an optional alpha) or rgb() and rgba(), or a linear-gradient() of those colors. Unset or fully transparent draws the empty slash. Images are not drawn. |
| value | string | default, mixed, add | default | No | What the swatch stands for (Figma Value). default shows the preview color (None is an unset preview); mixed shows a gray fill and a dash when it represents several different values; add shows the add button background and glyph. |
| size | string | xs, s, m, l | m | No | - |
| shape | string | square, rectangle | square | No | - |
| cornerRounding | string | none, partial, full | none | No | Determines the corner radius of the swatch. Partial refers to corner-radius-75. |
| isSelected | boolean | - | false | No | - |
| isDisabled | boolean | - | false | No | - |
