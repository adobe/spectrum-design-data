---
title: Toast
description: "Toasts display brief, temporary notifications. They're meant to be noticed without disrupting a user's experience or requiring an action to be taken."
category: feedback
documentationUrl: https://spectrum.adobe.com/web/rsp/components/toast
source_url: https://opensource.adobe.com/spectrum-design-data/components/toast/
tags:
  - component
  - schema
  - feedback
---

Toasts display brief, temporary notifications. They're meant to be noticed without disrupting a user's experience or requiring an action to be taken.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| text | string | - | - | No | - |
| variant | string | neutral, informative, positive, negative | neutral | No | - |
| actionLabel | string | - | - | No | If undefined, this button does not appear. |
| isAutoDismissible | boolean | - | false | No | Whether the toast closes itself on timeout. An adapter does not auto-dismiss a toast that has an actionLabel (React Spectrum S2, WCAG 2.2.1). |
| isOpen | boolean | - | false | No | Whether the toast is showing (as Tooltip; S2 has no controlled prop, its queue holds the entries). Dismiss, or a timeout while isAutoDismissible, closes it. |
| timeout | number | - | - | No | units: milliseconds. No default: unset means the toast does not auto-dismiss. React Spectrum S2 addToast raises a set value to at least 5000 and drops it when the toast has an actionLabel (WCAG 2.2.1). The adapter runs the timer and raises timeout; the contract does not compare it. |
