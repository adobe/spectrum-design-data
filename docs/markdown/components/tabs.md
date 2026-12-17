---
title: Tabs
description: "Tabs organize content into multiple sections and allow users to navigate between them. The content under the set of tabs should be related and form a coherent u"
category: navigation
documentationUrl: https://spectrum.adobe.com/web/rsp/components/tabs
source_url: https://opensource.adobe.com/spectrum-design-data/components/tabs/
tags:
  - component
  - schema
  - navigation
---

Tabs organize content into multiple sections and allow users to navigate between them. The content under the set of tabs should be related and form a coherent unit.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| orientation | string | horizontal, vertical | horizontal | No | - |
| items | array | - | - | No | An array of tab items. |
| keyboardActivation | string | automatic, manual | automatic | No | Whether moving focus with the arrow keys selects the tab (automatic) or only focuses it until Space or Enter (manual). |
| size | string | s, m, l, xl | m | No | The size of the tabs. |
| density | string | regular, compact | regular | No | The density of the tab items. Compact tab items are shorter and sit closer together. |
| isSelected | boolean | - | false | No | Whether the rendered item is the selected one. Drives the selection indicator and the item colors. Per-item in a data-driven component is items[].isSelected. |
| isDisabled | boolean | - | false | No | Whether the rendered item is disabled. Per-item in a data-driven component is items[].isDisabled. |
| isFocusVisible | boolean | - | false | No | Whether the item shows the keyboard focus ring. Per item it is items[].state set to keyboard-focus. |
