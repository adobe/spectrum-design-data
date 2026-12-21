// Copyright 2026 Adobe. All rights reserved.
import c from "../scenes/SpecScene.module.css";

// Header drawings for spec chapters, keyed by chapter slug (the file stem in ./spec). The files
// draw in `currentColor` and SWC custom properties, so one file serves the light and dark themes.
// `scripts/og-spec.mjs` and `verify-site-output.mjs` scan the same folder, so a new file is
// picked up everywhere at once.
const ILLUSTRATIONS = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("./spec/*.svg", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ).map(([file, svg]) => [file.replace(/^.*\/(.+)\.svg$/, "$1"), svg]),
);

export function SpecIllustration({ slug }: { slug: string }) {
  const svg = ILLUSTRATIONS[slug];
  if (!svg) return null;
  // The markup is a static file from this repository, not user input.
  return (
    <div className={c.illustration} dangerouslySetInnerHTML={{ __html: svg }} />
  );
}
