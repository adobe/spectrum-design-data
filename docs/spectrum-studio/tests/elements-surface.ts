// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import Color from "colorjs.io";
import { createStore } from "jotai";
import {
  cardSurfaceStyleAtom,
  elementsSurfaceStyle,
  elementsSurfaceStyleAtom,
} from "../src/state/view/elementsSurface";
import { generatedColorTokensAtom } from "../src/features/tokens/state";
import {
  colorSystemDocumentAtom,
  resolvedBackgroundAtom,
} from "../src/features/color-system/state";
import { luminance } from "../src/features/color-system/colorMath";
import { modeSetsAtom, writeModeSources } from "../src/features/modes/state";
import { modeSelectionAtom } from "../src/features/modes/selection";
import { previewOverridesAtom } from "../src/features/modes/previewState";
import type { ColorOutputSettings } from "../src/features/color-system/outputSettings";

assert.equal(
  elementsSurfaceStyle({ css: "#ffffff", linear: [1, 1, 1], gamut: "srgb" })
    .color,
  "#000000",
);
assert.equal(
  elementsSurfaceStyle({ css: "#000000", linear: [0, 0, 0], gamut: "srgb" })
    .color,
  "#ffffff",
);

const store = createStore();
const base = structuredClone(store.get(colorSystemDocumentAtom));
const modes = structuredClone(store.get(modeSetsAtom));
const lightStyle = store.get(elementsSurfaceStyleAtom);
assert.equal(lightStyle.backgroundColor, store.get(resolvedBackgroundAtom).css);
store.set(modeSelectionAtom, { colorScheme: "mode-dark" });
const darkStyle = store.get(elementsSurfaceStyleAtom);
assert.notEqual(darkStyle.backgroundColor, lightStyle.backgroundColor);
assert.equal(darkStyle.color, "#ffffff");
assert.equal(darkStyle["--elements-preview-foreground"], darkStyle.color);
assert.equal(darkStyle["--elements-preview-divider"], "rgb(255 255 255 / 20%)");
store.set(modeSelectionAtom, {});
assert.deepEqual(store.get(elementsSurfaceStyleAtom), lightStyle);

const backgroundLuminance = (css: string) => {
  const [r, g, b] = new Color(css).to("srgb-linear").coords as number[];
  return luminance([r, g, b], "srgb");
};
const lightCard = store.get(cardSurfaceStyleAtom);
assert.notEqual(
  lightCard.backgroundColor,
  lightStyle.backgroundColor,
  "Cards do not reuse the page background.",
);
assert(
  backgroundLuminance(lightCard.backgroundColor!) <
    backgroundLuminance(lightStyle.backgroundColor!),
  "In light mode the card surface is a step darker than the page.",
);
const backgroundScaleId = store.get(colorSystemDocumentAtom).backgroundScaleId;
const gray50 = store
  .get(generatedColorTokensAtom)
  .find(
    (token) =>
      token.source.scaleId === backgroundScaleId &&
      token.name.contrastValue === "50",
  );
assert(gray50, "The background scale has a generated 50 step.");
assert.equal(
  backgroundLuminance(lightCard.backgroundColor!).toFixed(4),
  backgroundLuminance(gray50.value).toFixed(4),
  "The card surface is the generated gray-50.",
);
store.set(modeSelectionAtom, { colorScheme: "mode-dark" });
const darkCard = store.get(cardSurfaceStyleAtom);
assert.notEqual(darkCard.backgroundColor, lightCard.backgroundColor);
assert.equal(darkCard.color, "#ffffff", "Dark mode cards read as dark.");
store.set(modeSelectionAtom, {});
for (const colorOutput of [
  { authoringGamut: "srgb", outputFormat: "hex", mapOutputsToSrgb: false },
  {
    authoringGamut: "display-p3",
    outputFormat: "rgb",
    mapOutputsToSrgb: false,
  },
  { authoringGamut: "srgb", outputFormat: "oklch", mapOutputsToSrgb: false },
] satisfies ColorOutputSettings[]) {
  store.set(colorSystemDocumentAtom, {
    ...structuredClone(base),
    backgroundLightness: 0.6,
    backgroundScaleId: base.scales.find((scale) => scale.id === "scale-6")!.id,
    settings: { ...base.settings, colorOutput },
  });
  const authored = structuredClone(store.get(colorSystemDocumentAtom));
  store.set(previewOverridesAtom, { "color.backgroundLightness": 0.15 });
  const background = store.get(resolvedBackgroundAtom);
  const style = store.get(elementsSurfaceStyleAtom);
  assert.equal(
    style.backgroundColor,
    background.css,
    `${colorOutput.authoringGamut}/${colorOutput.outputFormat} retains the generator's CSS format.`,
  );
  const contrast =
    style.color === "#000000"
      ? (luminance(background.linear, background.gamut) + 0.05) / 0.05
      : 1.05 / (luminance(background.linear, background.gamut) + 0.05);
  assert(
    contrast >= 4.5,
    "Foreground selection follows the actual background.",
  );
  assert.deepEqual(
    store.get(colorSystemDocumentAtom),
    authored,
    "Reading a preview does not save changes.",
  );
}
store.set(previewOverridesAtom, {});
store.set(colorSystemDocumentAtom, {
  ...structuredClone(base),
  backgroundLightness: 0.35,
});
store.set(modeSelectionAtom, { colorScheme: "mode-dark" });
writeModeSources(
  store.get,
  store.set,
  modes.filter((set) => set.key !== "colorScheme"),
);
const fallback = store.get(elementsSurfaceStyleAtom);
assert.equal(fallback.backgroundColor, store.get(resolvedBackgroundAtom).css);
store.set(modeSelectionAtom, {});
assert.deepEqual(
  store.get(elementsSurfaceStyleAtom),
  fallback,
  "A stale color choice cannot replace the authored default.",
);
writeModeSources(store.get, store.set, []);
assert.deepEqual(
  store.get(elementsSurfaceStyleAtom),
  fallback,
  "No mode sets still uses the authored background.",
);

writeModeSources(
  store.get,
  store.set,
  modes.map((set) => ({
    ...set,
    authoringCapabilities: set.authoringCapabilities?.filter(
      (capability) => !capability.startsWith("color."),
    ),
    modes: set.modes.map((mode) => {
      const { color, ...foundations } = mode.foundations;
      void color;
      return { ...mode, foundations };
    }),
  })),
);
store.set(modeSelectionAtom, { colorScheme: "mode-dark" });
assert.deepEqual(
  store.get(elementsSurfaceStyleAtom),
  fallback,
  "Modes without color ownership cannot apply stale background patches.",
);

console.log(
  "Elements surface background, contrast, gamut, preview and no-color-mode checks passed.",
);
