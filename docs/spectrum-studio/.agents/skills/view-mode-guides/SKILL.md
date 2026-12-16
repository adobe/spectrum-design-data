---
name: view-mode-guides
description: Adds "architected guides" (thin decorative lines that show the structure underneath a preview, brightening in a spotlight that follows the mouse) to View mode previews in spectrum-studio. Typography (baseline, x-height, cap height, line box) and icons (keylines) use it today. Read whenever building or changing a read-only View mode preview of any foundation, structure, style or component, and consider whether guides would show how it was built.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# View mode guides

View mode should feel like looking at something architected, not a flat
picture. Guides are thin lines drawn over a preview that show the structure
underneath it: where text sits on its baseline, or how an icon is placed inside
its keylines. They brighten in a soft spotlight that follows the mouse.

**When you build or change a View mode preview, ask whether guides would show
how it was built.** If they would, add them with the pieces below or propose
them to the user. Don't add them to edit mode, form controls or editors.

## Pieces

| File                                    | What it holds                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/viewGuides.ts`          | Pure geometry: `typeGuideLines`, `textGuideSpan`, `iconKeylines`. No DOM, so it is unit tested (`tests/view-guides.ts`).               |
| `src/components/ViewGuideOverlays.tsx`  | `GuideScope`, `TypeGuides`, `IconKeylines`, `GlyphGuides`.                                                                            |
| `src/components/ViewGuides.css`         | Color, visibility states, spotlight mask, fade transitions, reduced motion.                                                          |
| `src/components/ViewGuides.stories.tsx` | Storybook examples.                                                                                                                   |

- `GuideScope visibility="faint" | "hover"` marks the area whose hover reveals
  the guides inside it and moves the spotlight. Put it on the whole row or
  card, not only on the sample, so the guides appear as soon as the mouse
  enters.
- `TypeGuides` replaces the element that holds one line of text, keeping its
  class name and style. It measures the element's own font, height and text
  width, so the lines always match what is drawn and span only the text, not
  the whole row. `guides` picks a subset of lines.
- `IconKeylines size` wraps an icon of that size. `keylines` picks a subset of
  shapes.
- `GlyphGuides` draws guides over glyphs inside an SVG chart, such as the
  "How it works" growth charts. It takes the chart's `viewBox` and
  `preserveAspectRatio` so it lines up, and one box per glyph.
- `TypeGuides` and `IconKeylines` take `visibility` too, when they are their
  own scope.

## Rules

1. **Faint or hover.** Use `faint` (always visible, stronger on hover) only for
   a few large samples, such as the font family cards. Use `hover` (hidden
   until hovered) wherever a preview repeats, such as scale rows and size
   ramps. Guides on every repeated item at once are cluttered.
2. **Fixed app color.** Guides use `--studio-guide-color`, set from the app's
   own light or dark mode (`rgb(72 110 194)` light, `rgb(64 96 170)` dark).
   Never color them from the design data being edited, so they don't change
   while the user works.
3. **Decorative only.** Overlays are `aria-hidden`, ignore the pointer, and
   carry no labels or keyboard behavior. They must not change layout:
   overlays are absolutely positioned inside the anchor.
4. **Gentle motion.** Guides fade in with a CSS transition, never an instant
   on/off. Outside the spotlight, hovered guides stay at about 18% strength;
   `faint` guides hold their 30% resting level there. Animate only the mask
   strengths (`--guide-inside`, `--guide-outside`), never the overlay's
   opacity too: the two multiply and overshoot mid-fade.
   Keep transitions behind `prefers-reduced-motion` (the CSS already does).
5. **Geometry is pure.** New geometry goes in `viewGuides.ts` as a pure
   function of numbers with a unit test. Components only measure the DOM and
   draw.

## Adding guides to a new area

1. Write a geometry function in `viewGuides.ts` that returns lines or shapes
   with stable `id`s, and test it in `tests/view-guides.ts`.
2. Draw it in an overlay component in `ViewGuideOverlays.tsx`. Reuse the
   `viewGuides` SVG class and `data-view-guides` attribute, so the spotlight
   and color apply without new CSS.
3. Wrap the preview in a `GuideScope` with the right visibility. In shared
   previews that edit mode also uses, add guides only in View mode.
4. Add a story.

Candidates: spacing (the measured gap), size and radius (dimension lines,
corner arcs), elevation (shadow offset and blur extent), structures (padding,
content box and alignment lines), and components (anatomy part bounds and
spacing between parts).

## Current uses

- Typography: font family cards (`faint`), type scale rows (`hover`) and the
  "How it works" growth chart (`hover`, via `GlyphGuides`) in
  `src/views/foundation-view/TypographyView.tsx`.
- Icons: size ramp items in View mode (`IconScalePreview` in
  `src/views/IconsElements.tsx`), the "How it works" growth chart, and the
  icons-with-text rows in `src/views/foundation-view/IconsView.tsx`. Icons
  with text are about alignment, so they show only the icon's viewBox plus all
  five text lines. The text lines span the whole icon + label composition
  (one `TypeGuides` host wrapping both, label marked `data-guide-line`). The
  icon browser has no guides.

The keyline preset follows Material's 24-unit system icon grid (2-unit padding,
20-unit circle, 18-unit square, center lines). Replace it with Spectrum's own
icon keylines when the icon team's examples are available.
