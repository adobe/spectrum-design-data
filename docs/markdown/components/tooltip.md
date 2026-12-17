---
title: Tooltip
description: "Tooltips show contextual help or information about specific components when a user hovers or focuses on them."
category: feedback
documentationUrl: https://spectrum.adobe.com/web/rsp/components/tooltip
source_url: https://opensource.adobe.com/spectrum-design-data/components/tooltip/
tags:
  - component
  - schema
  - feedback
---

Tooltips show contextual help or information about specific components when a user hovers or focuses on them.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| label | string | - | - | No | - |
| variant | string | neutral, informative, negative | neutral | No | - |
| maxWidth | number | - | 160 | No | units: pixels |
| placement | string | top, bottom, left, right | top | No | - |
| shouldFlip | boolean | - | false | No | - |
| offset | number | - | 4 | No | units: pixels |
| containerPadding | number | - | 8 | No | units: pixels |
| isOpen | boolean | - | false | No | Whether the tooltip is showing. Its trigger's focus, hover, press and Escape change it. |
| isDisabled | boolean | - | false | No | Whether the tooltip is prevented from opening on hover or keyboard focus. |
