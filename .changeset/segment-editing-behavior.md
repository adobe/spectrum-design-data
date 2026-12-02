---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
---

Add segment editing to the segmented-text-field, time-field and date-field behavior contracts. A segment is a range item that wraps over its own minValue and maxValue (an hour segment steps 12 to 1 and 1 to 12), ArrowUp and ArrowDown step it, Home and End jump to the limits, and Backspace and Delete clear it. The spinbutton role in the web bindings gains the Backspace and Delete keys. The behavior schema accepts `range` on an inline collection item.
