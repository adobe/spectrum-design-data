---
title: Meter
description: "Meters are visual representations of a quantity or an achievement. Their progress is determined by user actions, rather than system actions."
category: status
documentationUrl: https://spectrum.adobe.com/web/rsp/components/meter
source_url: https://opensource.adobe.com/spectrum-design-data/components/meter/
tags:
  - component
  - schema
  - status
---

Meters are visual representations of a quantity or an achievement. Their progress is determined by user actions, rather than system actions.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| staticColor | string | white, black | - | No | Static color for use on colored backgrounds. White draws a light bar, black a dark one. Unset is the regular bar. |
| variant | string | informative, positive, notice, negative | informative | No | - |
| label | string | - | - | No | - |
| hideLabel | boolean | - | false | No | - |
| valueLabel | string | - | - | No | - |
| width | number | - | - | No | - |
| size | string | s, m, l, xl | m | No | - |
| value | number | - | - | No | - |
| minValue | number | - | 0 | No | - |
| maxValue | number | - | 100 | No | - |
| helpText | string | - | - | No | - |
