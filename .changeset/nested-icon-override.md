---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

A host component can override the content icon of a nested component. The catalog gains a
calendar icon.

- Spec: a `component` part's `with` may carry `"icon": true`, which forwards the host
  request's `icon` to the nested component. A request icon that replaces a content icon is
  drawn upright: the part's `rotation` applies only to the recipe's own icon.
- Data: combo-box and date-picker forward `icon` to their in-field button, so
  `render combo-box --icon workflow:edit` replaces the chevron. The default chevron still
  draws rotated as before.
- Data: new `calendar` icon in the `workflow` set (20 px, drawn).
- Engine (wasm): `with.icon` forwarding and the upright replacement icon.
