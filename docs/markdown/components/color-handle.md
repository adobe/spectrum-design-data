---
title: Color handle
description: "Color handles allow users to select and adjust colors in a color picker."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/color-handle-and-loupe
source_url: https://opensource.adobe.com/spectrum-design-data/components/color-handle/
tags:
  - component
  - schema
  - inputs
---

Color handles allow users to select and adjust colors in a color picker.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| color | string | - | - | No | The sampled color shown inside the handle: always one solid color, possibly with alpha. A CSS color string the renderer reads as a solid color: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba() or transparent. |
| hasFill | boolean | - | true | No | Whether the handle shows its fill (Figma Show handle fill). |
| isOpen | boolean | - | false | No | Whether the color loupe is shown above the handle (Figma Show color loupe, SWC open). |
| isDisabled | boolean | - | false | No | - |
