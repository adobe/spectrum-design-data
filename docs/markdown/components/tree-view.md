---
title: Tree view
description: "A tree view provides users with a way to navigate nested hierarchical information."
category: navigation
documentationUrl: https://spectrum.adobe.com/web/rsp/components/tree-view
source_url: https://opensource.adobe.com/spectrum-design-data/components/tree-view/
tags:
  - component
  - schema
  - navigation
---

A tree view provides users with a way to navigate nested hierarchical information.

| Property | Type | Values | Default | Required | Description |
| --- | --- | --- | --- | --- | --- |
| size | string | s, m, l, xl | m | No | - |
| isDetached | boolean | - | false | No | - |
| isEmphasized | boolean | - | false | No | - |
| showDragIcon | boolean | - | false | No | - |
| selectionMode | string | single, multiple | multiple | No | - |
| selectionStyle | string | checkbox, highlight | checkbox | No | - |
| selectionBehavior | string | toggle, replace | toggle | No | - |
| items | array | - | - | No | The tree view items at the top level. Each entry is one copy of the row part, with its children nested under it. |
| children | array | - | - | No | The items nested one level under the item a copy draws; set per entry from items[].children and passed down level by level. Not set on a request: use items. |
| isSelected | boolean | - | false | No | Whether the item is selected. Draws the selected background. Per item it is items[].isSelected. |
| isDisabled | boolean | - | false | No | Whether the item is disabled. Per item it is items[].isDisabled. |
| isFocusVisible | boolean | - | false | No | Whether the item shows the keyboard focus ring. Only one item holds keyboard focus at a time. Per item it is items[].isFocusVisible. |
| isExpanded | boolean | - | false | No | Whether the item is expanded. The disclosure button points down when true and right when false. Per item it is items[].isExpanded. |
| hasChildren | boolean | - | false | No | Whether the item has children, shown or not. Draws the disclosure button. Per item it is items[].hasChildren. |
