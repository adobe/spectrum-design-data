---
title: List view
description: "List views display rows of data or options that users can browse, select, and interact with."
category: navigation
documentationUrl: https://spectrum.adobe.com/web/rsp/components/list-view
source_url: https://opensource.adobe.com/spectrum-design-data/components/list-view/
tags:
  - component
  - schema
  - navigation
---

List views display rows of data or options that users can browse, select, and interact with.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| selectionMode | string | none, single, multiple | single | No | Defines how many items can be selected at once. |
| isQuiet | boolean | - | false | No | If true, the list view uses a quiet visual style. |
| isSelected | boolean | - | false | No | Whether the row is selected. Draws the selected background and label color. Per row it is items[].isSelected. |
| isDisabled | boolean | - | false | No | Whether the row is disabled. Per row it is items[].isDisabled. |
| isFocusVisible | boolean | - | false | No | Whether the row shows the keyboard focus ring. Only one row holds keyboard focus at a time. Per row it is items[].isFocusVisible. |
| description | string | - | - | No | Secondary text under the label. Per row it is items[].description. |
| items | array | - | - | No | An array of list view items. |
