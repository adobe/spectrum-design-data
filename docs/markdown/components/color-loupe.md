---
title: Color loupe
description: "A color loupe shows the output color that would otherwise be covered by a cursor, stylus, or finger during color selection."
category: feedback
documentationUrl: https://spectrum.adobe.com/web/rsp/components/color-handle-and-loupe
source_url: https://opensource.adobe.com/spectrum-design-data/components/color-loupe/
tags:
  - component
  - schema
  - feedback
---

A color loupe shows the output color that would otherwise be covered by a cursor, stylus, or finger during color selection.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| color | string | - | - | No | The sampled color: always one solid color, possibly with alpha. A CSS color string the renderer reads as a solid color: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba() or transparent. |
| hasFill | boolean | - | true | No | Whether the loupe shows its fill (Figma Show fill). |
