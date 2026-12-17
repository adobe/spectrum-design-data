// Copyright 2026 Adobe. All rights reserved.
// Lets JSX use any registered `swc-*` element. Each registration module (for example
// `@adobe/spectrum-wc/components/button/swc-button.js`) adds its tag to HTMLElementTagNameMap,
// so a tag type-checks only after something imports its registration module.
import type { DetailedHTMLProps, HTMLAttributes } from "react";

type SwcTagName = Extract<keyof HTMLElementTagNameMap, `swc-${string}`>;

// React 19 sets a prop as a property when the element defines it, so element properties
// (`quiet`, `accessibleLabel`, `selected`) are accepted alongside normal HTML attributes.
type SwcElementProps<E extends HTMLElement> = DetailedHTMLProps<
  HTMLAttributes<E>,
  E
> &
  Partial<Omit<E, keyof HTMLElement>>;

type SwcIntrinsicElements = {
  [Tag in SwcTagName]: SwcElementProps<HTMLElementTagNameMap[Tag]>;
};

declare module "react" {
  namespace JSX {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface IntrinsicElements extends SwcIntrinsicElements {}
  }
}
