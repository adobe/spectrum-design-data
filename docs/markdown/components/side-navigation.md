---
title: Side navigation
description: "Side navigation lets users navigate the entire content of a product or a section. These can be used for a single level or a multi-level navigation."
category: navigation
documentationUrl: https://spectrum.adobe.com/web/rsp/components/side-navigation
source_url: https://opensource.adobe.com/spectrum-design-data/components/side-navigation/
tags:
  - component
  - schema
  - navigation
---

Side navigation lets users navigate the entire content of a product or a section. These can be used for a single level or a multi-level navigation.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| items | array | - | - | No | The list of navigation items. |
| selectionMode | string | none, single, multiple | single | No | How selection is handled for items. |
| isSelected | boolean | - | false | No | Whether the item is selected. Selected items use bold label text and a selection indicator. |
| isDisabled | boolean | - | false | No | Whether the item is disabled. |
| sectionTitle | string | - | - | No | Heading drawn above the items (Figma Side navigation title). Empty draws none. |
| isFocusVisible | boolean | - | false | No | Whether the item shows the keyboard focus ring. Per item it is items[].state set to keyboard-focus. |
