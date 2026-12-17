---
title: Progress circle
description: "Progress circles show the progression of a system operation such as downloading, uploading, processing, etc. in a visual way. They can represent determinate or "
category: status
documentationUrl: https://spectrum.adobe.com/web/rsp/components/progress-circle
source_url: https://opensource.adobe.com/spectrum-design-data/components/progress-circle/
tags:
  - component
  - schema
  - status
---

Progress circles show the progression of a system operation such as downloading, uploading, processing, etc. in a visual way. They can represent determinate or indeterminate progress.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| staticColor | string | white, black | - | No | Static color for use on colored backgrounds. White draws a light ring, black a dark one. Unset is the regular ring. |
| value | number | - | - | No | Not applicable when indeterminate. |
| minValue | number | - | 0 | No | Not applicable when indeterminate. |
| maxValue | number | - | 100 | No | Not applicable when indeterminate. |
| size | string | s, m, l | m | No | - |
| isIndeterminate | boolean | - | false | No | - |
