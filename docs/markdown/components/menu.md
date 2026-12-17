---
title: Menu
description: "Menus help users take actions, choose from a list of options, configure settings, and more. They can be placed in a transient container, like a popover or tray."
category: actions
documentationUrl: https://spectrum.adobe.com/web/rsp/components/menu
source_url: https://opensource.adobe.com/spectrum-design-data/components/menu/
tags:
  - component
  - schema
  - actions
---

Menus help users take actions, choose from a list of options, configure settings, and more. They can be placed in a transient container, like a popover or tray.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| container | string | popover, tray | - | No | - |
| size | string | s, m, l, xl | m | No | - |
| selectionMode | string | single, multiple, no selection | - | No | - |
| selectionStyle | string | checkbox, switch | - | No | - |
| sectionHeader | string | - | - | No | - |
| isSelected | boolean | - | false | No | Whether the rendered menu item is selected. Drives the check mark, the checkbox or the switch. Per-item in a data-driven menu is items[].isSelected. |
| isDisabled | boolean | - | false | No | Whether the rendered menu item is disabled. Per-item in a data-driven menu is items[].isDisabled. |
| value | string | - | - | No | The value text at the end of the rendered menu item. Per-item in a data-driven menu is items[].value. |
| hasIcon | boolean | - | false | No | Whether the rendered menu item shows a leading icon (Figma Show leading icon). Per-item in a data-driven menu is items[].hasIcon. |
| hasThumbnail | boolean | - | false | No | Whether the rendered menu item shows a thumbnail (Figma Show thumbnail). Per-item in a data-driven menu is items[].hasThumbnail. |
| isCollapsible | boolean | - | false | No | - |
| items | array | - | - | No | The menu items, as a flat list. |
