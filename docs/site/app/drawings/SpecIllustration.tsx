// Copyright 2026 Adobe. All rights reserved.
import c from "../scenes/SpecScene.module.css";

// Header drawings for spec chapters, keyed by chapter slug (the file stem in ./spec). The files
// draw in `currentColor` and SWC custom properties, so one file serves the light and dark themes.
// `scripts/og-spec.mjs` and `verify-site-output.mjs` scan the same folder, so a new file is
// picked up everywhere at once.
const bySlug = (files: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(files).map(([file, svg]) => [
      file.replace(/^.*\/(.+)\.svg$/, "$1"),
      svg,
    ]),
  );
const ILLUSTRATIONS = bySlug(
  import.meta.glob<string>("./spec/*.svg", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);
// Portrait layouts for narrow screens, so labels stay readable. A chapter without one keeps
// the wide drawing at every width.
const NARROW_ILLUSTRATIONS = bySlug(
  import.meta.glob<string>("./spec/narrow/*.svg", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);

const OPEN_TAG = /^<svg[^>]*>/;
const attr = (svg: string, name: string) =>
  svg.match(OPEN_TAG)?.[0].match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? "";
const ratio = (svg: string) => {
  const [, , w, h] = attr(svg, "viewBox").split(/\s+/);
  return `${w} / ${h}`;
};
// Re-tag a drawing as a nested, decorative <svg> that fills the merged drawing's box.
const nest = (svg: string, cls: string) =>
  svg.replace(
    OPEN_TAG,
    `<svg viewBox="${attr(svg, "viewBox")}" width="100%" height="100%" class="${cls}" aria-hidden="true">`,
  );

export function SpecIllustration({ slug }: { slug: string }) {
  const svg = ILLUSTRATIONS[slug];
  if (!svg) return null;
  const narrow = NARROW_ILLUSTRATIONS[slug];
  // The markup is static files from this repository, not user input.
  // With a narrow layout, one outer <svg> carries the role and label and holds both drawings;
  // CSS shows one and sets the outer aspect ratio, so the page has a single labeled drawing.
  const html = narrow
    ? `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${attr(svg, "aria-label")}" class="${c.merged}" style="--wide-ratio:${ratio(svg)};--narrow-ratio:${ratio(narrow)}">${nest(svg, c.wideOnly)}${nest(narrow, c.narrowOnly)}</svg>`
    : svg;
  return (
    <div
      className={c.illustration}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
