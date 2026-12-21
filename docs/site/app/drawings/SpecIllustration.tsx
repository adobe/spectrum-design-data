// Copyright 2026 Adobe. All rights reserved.
import anatomyFormat from "./spec/anatomy-format.svg?raw";
import cascade from "./spec/cascade.svg?raw";
import optionConstraints from "./spec/option-constraints.svg?raw";
import stateModel from "./spec/state-model.svg?raw";
import taxonomy from "./spec/taxonomy.svg?raw";
import c from "../scenes/SpecScene.module.css";

// Header drawings for spec chapters, keyed by chapter slug. The files draw in `currentColor` and
// SWC custom properties, so one file serves the light and dark themes.
const ILLUSTRATIONS: Record<string, string> = {
  "anatomy-format": anatomyFormat,
  cascade,
  "option-constraints": optionConstraints,
  "state-model": stateModel,
  taxonomy,
};

export function SpecIllustration({ slug }: { slug: string }) {
  const svg = ILLUSTRATIONS[slug];
  if (!svg) return null;
  // The markup is a static file from this repository, not user input.
  return (
    <div className={c.illustration} dangerouslySetInnerHTML={{ __html: svg }} />
  );
}
