---
name: Spectrum Design Data site
description: Standalone React and Vite site built with Spectrum Web Components Gen 2
colors:
  accent-default: "var(--swc-accent-background-color-default)"
  accent-hover: "var(--swc-accent-background-color-hover)"
  neutral-content: "var(--swc-neutral-content-color-default)"
  neutral-subdued: "var(--swc-neutral-subdued-content-color-default)"
  background: "var(--swc-background-base-color)"
typography:
  body:
    fontFamily: "var(--swc-font-family)"
    fontSize: "var(--swc-font-size-100)"
    fontWeight: "var(--swc-regular-font-weight)"
---

# Design System: Spectrum Design Data

## Creative North Star

**Quiet blueprint:** show the data behind Spectrum without adding visual marks that do not explain it. Tokens, component anatomy, options, rules, and relationships come from the canonical repository data and render through the same app.

## Principles

* **Use Spectrum Web Components Gen 2.** Prefer the installed `@adobe/spectrum-wc` elements and their `--swc-*` properties over hand-built controls.
* **Keep data visible.** Show the source, identity, and relationship behind a value instead of replacing structured facts with descriptive copy.
* **Draw only what the data supports.** Component plans and token bindings come from the design-data SDK and compiled visual recipes.
* **Keep the UI quiet.** Use spacing, type, and surface hierarchy to organize reference content; avoid invented component variants and decorative treatments.
* **Support light and dark themes.** Read theme values from SWC tokens and preserve the route's `scheme` query parameter.

## Components and CSS

Use the React app in `app/` with SWC Gen 2 components. CSS modules define layout and local composition; theme colors, type, spacing, radii, focus indicators, and motion use `--swc-*` custom properties. The small button spacing overrides in `app/base.css` match the installed beta.7 output; verify them against the built site before changing them.

Do not add literal color values or introduce a second component library. Do not copy component or token data into the UI: consume the generated indexes built from `packages/design-data/` and `packages/design-data-spec/`.

## Interaction and accessibility

Use native links for navigation, preserve canonical paths and browser history, and provide keyboard access to component stepping, search, tabs, and overlays. Respect `prefers-reduced-motion`; keep focus visible and restore it when dialogs and popovers close.

Heavy scenes and overlays load on demand. Keep route shells and the initial home view small; `scripts/verify-site-output.mjs` enforces the default-route JS gzip budgets declared in `scripts/site-config.mjs`. See [MAINTAINABILITY.md](MAINTAINABILITY.md) for the `@adobe/spectrum-wc` upgrade checklist.
