---
"@adobe/spectrum-design-data": minor
---

Add behavior contracts for popover, contextual help and coach mark, with
conformance suites. Popover and contextual help are non-modal dialogs: Escape
and a press outside close them, the focus moves in on open and returns to the
trigger on close. Contextual help's action button toggles the popover and
exposes `aria-expanded` and a constant `aria-haspopup`. A coach mark is a
non-modal dialog that Escape closes but a press outside does not. Each gets an
`isOpen` option. The accessibility spec's dialog row no longer says modal.
