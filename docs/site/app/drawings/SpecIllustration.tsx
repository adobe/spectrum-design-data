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

export function SpecIllustration({ slug }: { slug: string }) {
  const svg = ILLUSTRATIONS[slug];
  if (!svg) return null;
  const narrow = NARROW_ILLUSTRATIONS[slug];
  // The markup is static files from this repository, not user input.
  return (
    <>
      <div
        className={narrow ? `${c.illustration} ${c.wideOnly}` : c.illustration}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {narrow ? (
        <div
          className={`${c.illustration} ${c.narrowOnly}`}
          dangerouslySetInnerHTML={{ __html: narrow }}
        />
      ) : null}
    </>
  );
}
