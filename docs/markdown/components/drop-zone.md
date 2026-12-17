---
title: Drop zone
description: "A drop zone allows users to drag and drop files or other content into a designated area."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/drop-zone
source_url: https://opensource.adobe.com/spectrum-design-data/components/drop-zone/
tags:
  - component
  - schema
  - inputs
---

A drop zone allows users to drag and drop files or other content into a designated area.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| illustration | string | - | - | No | Optional illustration or icon displayed above the title. |
| title | string | - | - | No | Primary heading text of the drop zone. |
| description | string | - | - | No | Secondary descriptive text, such as the accepted file types. |
| accept | array | - | - | No | - |
| size | string | s, m, l | m | No | - |
| actionLabel | string | - | - | No | If undefined, this button does not appear. |
| onDrop | string | - | - | No | Callback function called when files are dropped onto the drop zone. |
| onDragOver | string | - | - | No | Callback function called when a file is dragged over the drop zone. |
| onDragLeave | string | - | - | No | Callback function called when a file is dragged out of the drop zone. |
| isFilled | boolean | - | false | No | Whether the zone already holds content. With state drag-and-drop it shows the banner that offers to replace it. |
| isDisabled | boolean | - | false | No | - |
