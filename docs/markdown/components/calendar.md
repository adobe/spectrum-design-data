---
title: Calendar
description: "Calendars display days, weeks, and months, allowing users to select dates or ranges. One to three months are shown side by side (option visibleMonths). Also cal"
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/calendar
source_url: https://opensource.adobe.com/spectrum-design-data/components/calendar/
tags:
  - component
  - schema
  - inputs
---

Calendars display days, weeks, and months, allowing users to select dates or ranges. One to three months are shown side by side (option visibleMonths). Also called RangeCalendar when selectionMode is range.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| currentMonth | number | - | - | No | The month currently displayed in the calendar (1 = January, 12 = December). |
| currentYear | number | - | - | No | The year currently displayed in the calendar (Gregorian year number). |
| selectionMode | string | single, range | single | No | Controls whether the calendar allows selecting a single date or a date range. A range adds the range-fill band behind the days between the two selected dates. |
| visibleMonths | number | 1, 2, 3 | 1 | No | How many months the calendar shows side by side: one, two or three. The engine draws one month per entry of the months option, so a request supplies that many entries. |
| months | array | - | - | No | The months drawn side by side. Each entry is one copy of the month part, so the number of entries is the number of months drawn; visibleMonths names the intended count (one to three) but does not set it. |
| weekdays | array | - | - | No | The weekday headings above each month's day grid, seven entries in the week's order (firstDayOfWeek is the data's choice). |
| isDisabled | boolean | - | false | No | - |
| isSelected | boolean | - | false | No | Whether the rendered day is selected (Figma .Day Type=Selected; in a range, every day from start to end). Per-day in a data-driven calendar is days[].isSelected. |
| isRangeStart | boolean | - | false | No | Whether the rendered day is the start of the selected range (React Spectrum isSelectionStart). Per-day is days[].isRangeStart. |
| isRangeEnd | boolean | - | false | No | Whether the rendered day is the end of the selected range (React Spectrum isSelectionEnd). Per-day is days[].isRangeEnd. |
| isUnavailable | boolean | - | false | No | Whether the rendered day is unavailable (Figma .Day Type=Unavailable, React Spectrum isUnavailable). Per-day is days[].isUnavailable. |
| isToday | boolean | - | false | No | Whether the rendered day is today (Figma Current day indicator). Per-day is days[].isToday. |
| isError | boolean | - | false | No | - |
| description | string | - | null | No | Help text or error message drawn below the first month. Drawn only when set; isError makes it a negative message. |
| minValue | string | - | - | No | The minimum allowed date that a user may select (ISO format string). |
| maxValue | string | - | - | No | The maximum allowed date that a user may select (ISO format string). |
| days | array | - | - | No | An array of days displayed in the current calendar view. |
