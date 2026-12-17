---
title: Takeover dialog
description: "Takeover dialogs are larger, flexible dialogs that contain other components to support complex workflows."
category: feedback
documentationUrl: https://spectrum.adobe.com/web/rsp/components/takeover-dialog
source_url: https://opensource.adobe.com/spectrum-design-data/components/takeover-dialog/
tags:
  - component
  - schema
  - feedback
---

Takeover dialogs are larger, flexible dialogs that contain other components to support complex workflows.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| isOpen | boolean | - | false | No | Whether the dialog is showing. Dismiss closes it. Closing by the close or cancel button, or the backdrop, is the adapter's wiring. |
| title | string | - | - | No | - |
| description | string | - | - | No | - |
| variant | string | dialog, full screen | dialog | No | - |
| primaryActionLabel | string | - | - | No | - |
| secondaryActionLabel | string | - | - | No | If undefined, this button does not appear. |
| cancelActionLabel | string | - | cancel | No | If undefined, this button does not appear. |
