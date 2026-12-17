---
title: Illustrated message
description: "An illustrated message displays an illustration with a short title and description, often used for empty states or error states."
category: feedback
documentationUrl: https://spectrum.adobe.com/web/rsp/components/illustrated-message
source_url: https://opensource.adobe.com/spectrum-design-data/components/illustrated-message/
tags:
  - component
  - schema
  - feedback
---

An illustrated message displays an illustration with a short title and description, often used for empty states or error states.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| script | string | latin, cjk | latin | No | Writing system of the text run. |
| illustration | string | - | - | No | Optional illustration or icon displayed above the message. |
| size | string | s, m, l | m | No | Size of the illustration. |
| orientation | string | vertical, horizontal | vertical | No | Orientation of the illustrated message. |
| title | string | - | - | No | Primary heading text of the message. |
| description | string | - | - | No | Secondary descriptive text providing context or instructions. |
| primaryActionLabel | string | - | - | No | Label for the primary action button. If undefined, no primary action is shown. |
| secondaryActionLabel | string | - | - | No | Label for the secondary action button. If undefined, no secondary action is shown. |
