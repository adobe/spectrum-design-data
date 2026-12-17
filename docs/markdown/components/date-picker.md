---
title: Date picker
description: "A date picker lets users enter a single date or a date range. It includes a calendar popover and a field."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/date-picker
source_url: https://opensource.adobe.com/spectrum-design-data/components/date-picker/
tags:
  - component
  - schema
  - inputs
---

A date picker lets users enter a single date or a date range. It includes a calendar popover and a field.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| isOpen | boolean | - | false | No | Whether the calendar popover is showing. Pressing the in-field button toggles it; Escape and a press outside close it, and choosing a day closes it. The recipe still reads the prop state `open`. |
| label | string | - | - | No | - |
| labelPosition | string | top, side | top | No | - |
| hideLabel | boolean | - | false | No | - |
| size | string | s, m, l, xl | m | No | - |
| isDisabled | boolean | - | false | No | - |
| isReadOnly | boolean | - | false | No | - |
| isRequired | boolean | - | false | No | - |
| necessityIndicator | string | text, icon | icon | No | - |
| isError | boolean | - | false | No | Shows the field in its error state: the error icon appears at the end of the field. |
| description | string | - | null | No | - |
| errorMessage | string | - | null | No | - |
| value | string | - | - | No | The current value as an ISO string. The React Spectrum name; selectedDate and selectedRange stay as the data-driven equivalents. |
| selectedDate | string | - | - | No | The currently selected date. Used when selectionMode is single. |
| selectedRange | object | - | - | No | The currently selected date range, used when selectionMode is range. |
| selectionMode | string | single, range | single | No | Single date or date range. A range shows a second set of segments in the field and the range-fill band in the calendar. |
| visibleMonths | number | 1, 2, 3 | 1 | No | How many months the calendar in the popover shows side by side: one, two or three. |
| granularity | string | day, hour, minute, second | day | No | Smallest unit the field edits; hour, minute and second add time segments and a time-field in the popover. |
| hourCycle | string | 12, 24 | - | No | - |
| hideTimeZone | boolean | - | false | No | - |
| minValue | string | - | - | No | The minimum allowed date that a user may select. |
| maxValue | string | - | - | No | The maximum allowed date that a user may select (ISO format string). |
| currentMonth | number | - | - | No | The month currently displayed in the calendar (1 = January, 12 = December). |
| currentYear | number | - | - | No | The year currently displayed in the calendar (Gregorian year number). |
| segments | array | - | - | No | The segments of the field (the date, and for a range the second date too; the time when granularity includes it), in reading order. Each entry is drawn as one copy of the segment part. The request supplies them: the field does not build them from the granularity, the hour cycle or the locale. A placeholder segment shows its format text (for example mm) instead of a value, and a literal entry is a separator such as a slash or a colon. |
| isPlaceholder | boolean | - | false | No | Whether the rendered segment is empty and shows its format text. Per-segment in a data-driven component is segments[].isPlaceholder. |
| isLiteral | boolean | - | false | No | Whether the rendered entry is a separator. Per-segment in a data-driven component is segments[].isLiteral. |
