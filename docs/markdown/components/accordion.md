---
title: Accordion
description: "An accordion is a vertically stacked set of interactive headings that each contain a title and a content area."
category: inputs
documentationUrl: https://spectrum.adobe.com/web/rsp/components/accordion
source_url: https://opensource.adobe.com/spectrum-design-data/components/accordion/
tags:
  - component
  - schema
  - inputs
---

An accordion is a vertically stacked set of interactive headings that each contain a title and a content area.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| size | string | s, m, l, xl | m | No | - |
| isQuiet | boolean | - | false | No | - |
| isDisabled | boolean | - | false | No | - |
| isOpen | boolean | - | false | No | Whether the rendered accordion item is expanded. Drives the chevron direction and the content area. Per-item expansion in a data-driven accordion is items[].isExpanded. |
| content | string | - | - | No | The text shown in the content area of the rendered accordion item while it is expanded. Per-item in a data-driven accordion is items[].content. |
| density | string | compact, regular, spacious | regular | No | - |
| items | array | - | - | No | An array of accordion items. |
| headingLevel | integer | - | 3 | No | Heading level (aria-level) of the element that wraps each item's header button. An accessibility value only: it does not change how the accordion renders. Matches the level of AccordionItemTitle in React Spectrum S2 (default 3). |
| isMultiple | boolean | - | false | No | If true, multiple accordion items can be expanded at the same time. |
| isFocusVisible | boolean | - | false | No | Whether the item shows the keyboard focus ring. Per item it is items[].state set to keyboard-focus. |
