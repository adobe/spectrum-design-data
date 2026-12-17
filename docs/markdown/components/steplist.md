---
title: Steplist
description: "Step lists display progress through a sequence of steps, with each step marked as completed, current, or incomplete."
category: navigation
documentationUrl: https://spectrum.adobe.com/web/design-only/components/steplist
source_url: https://opensource.adobe.com/spectrum-design-data/components/steplist/
tags:
  - component
  - schema
  - navigation
---

Step lists display progress through a sequence of steps, with each step marked as completed, current, or incomplete.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| orientation | string | horizontal, vertical | horizontal | No | - |
| variant | string | default, emphasized | default | No | Visual emphasis of the step list: default draws neutral colors, emphasized draws accent colors. |
| items | array | - | - | No | An array of step items in the step list. |
| currentStep | string | - | - | No | The identifier or label of the currently active step. |
| size | string | s, m, l, xl | m | No | The size of the step list. |
| stepState | string | completed default, completed hover, current default, incomplete default | current default | No | The state of the rendered step. Per-item in a data-driven component is items[].stepState. |
| isDisabled | boolean | - | false | No | Whether the rendered step is disabled. Per-item in a data-driven component is items[].isDisabled. |
