---
title: Standard dialog
description: "Standard dialogs display important information that users need to acknowledge. They appear over the interface and block further interactions until an action is "
category: feedback
documentationUrl: https://spectrum.adobe.com/web/rsp/components/standard-dialog
source_url: https://opensource.adobe.com/spectrum-design-data/components/standard-dialog/
tags:
  - component
  - schema
  - feedback
---

Standard dialogs display important information that users need to acknowledge. They appear over the interface and block further interactions until an action is selected.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| isOpen | boolean | - | false | No | Whether the dialog is showing. Dismiss closes it. Closing by the close or cancel button, or the backdrop, is the adapter's wiring. |
| title | string | - | - | No | - |
| description | string | - | - | No | - |
| showImage | boolean | - | false | No | Shows the optional cover image at the top of the dialog. |
| size | string | s, m, l | m | No | - |
| hideCloseButton | boolean | - | false | No | - |
| footerContent | string | - | - | No | Optional footer content to display in the dialog footer like a checkbox. |
| primaryActionLabel | string | - | - | No | - |
| secondaryActionLabel | string | - | - | No | If undefined, this button does not appear. |
| cancelActionLabel | string | - | cancel | No | If undefined, this button does not appear. |
