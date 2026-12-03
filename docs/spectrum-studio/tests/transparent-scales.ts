// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import Color from "colorjs.io";
import { studioDataset as dataset } from "../src/data/studioData.generated";
import { OPACITY_DEFAULTS } from "../src/features/opacity/defaults";
import {
  opacityContexts,
  type OpacitySource,
} from "../src/features/opacity/generation";
import { isOpacityDocument } from "../src/features/opacity/model";
import { opacityChanges, opacityFields } from "../src/features/opacity/changes";
import { browserOpacitySources } from "../src/features/opacity/output";
import {
  browserTransparentScaleSources,
  buildTransparentScaleCss,
  STATIC_MODE_KEY,
  transparentColorValue,
  transparentScaleRows,
  transparentScaleSummary,
} from "../src/features/opacity/transparentScales";
import { paletteColorCss } from "../src/features/color-system/paletteValue";
import type { ColorSystemDocument } from "../src/features/color-system/model";
import type { ModeSet } from "../src/features/modes/model";
import type { TaxonomyDocument } from "../src/features/taxonomy/model";
import { registerOpacityVocabulary } from "../src/features/taxonomy/opacityGovernance";

const registry = registerOpacityVocabulary(
  structuredClone(dataset.system.taxonomy) as TaxonomyDocument,
  OPACITY_DEFAULTS,
);
const colorSystem = dataset.system.foundations
  .color as unknown as ColorSystemDocument;
const source: OpacitySource = {
  opacity: structuredClone(OPACITY_DEFAULTS),
  colorSystem,
  modeSets: dataset.system.modeSets as unknown as ModeSet[],
  browserTokenEdits: {},
};
const contexts = opacityContexts(source);
const light = contexts[0].modes;
const alphaOf = (value: unknown) => new Color(String(value)).alpha.valueOf();

// Shipped defaults: static black and white scales, named from Registry terms.
assert.equal(OPACITY_DEFAULTS.transparentScales?.length, 2);
const shipped = browserTransparentScaleSources(source, light, registry);
assert.equal(shipped.length, 2 * OPACITY_DEFAULTS.levels.length);
assert.ok(shipped.every((token) => !token.validationError));
assert.deepEqual(
  shipped.slice(0, 3).map((token) => token.name),
  [
    "transparent-static-black-25",
    "transparent-static-black-50",
    "transparent-static-black-75",
  ],
);
assert.ok(
  shipped.some((token) => token.name === "transparent-static-white-350"),
);
const black350 = shipped.find(
  (token) => token.name === "transparent-static-black-350",
)!;
assert.equal(alphaOf(black350.value), 0.2, "Alpha comes from opacity 350.");
assert.deepEqual(
  new Color(String(black350.value)).to("srgb").coords.map(Number),
  [0, 0, 0],
);
assert.equal(black350.type, "colors");
assert.equal(black350.modeKey, STATIC_MODE_KEY);

// Opacity tokens use the design-data scale numbers.
assert.deepEqual(
  browserOpacitySources(source, light, registry).map((token) => token.name),
  [
    25, 50, 75, 100, 125, 150, 200, 300, 350, 400, 500, 600, 700, 750, 800, 900,
    950, 1000,
  ].map((index) => `opacity-${index}`),
);

// Static scales ignore mode adjustments; non-static scales follow them.
const compensated: OpacitySource = {
  ...source,
  opacity: { ...structuredClone(OPACITY_DEFAULTS), polarityCompensation: 0.5 },
};
const dark = contexts.find((context) =>
  context.modes.some((mode) => /dark/i.test(mode.name)),
)!.modes;
const valueIn = (input: OpacitySource, modes: typeof light, name: string) =>
  browserTransparentScaleSources(input, modes, registry).find(
    (token) => token.name === name,
  )?.value;
assert.equal(
  valueIn(compensated, dark, "transparent-static-black-350"),
  black350.value,
);
const adaptive: OpacitySource = {
  ...compensated,
  opacity: {
    ...compensated.opacity!,
    transparentScales: [
      { ...compensated.opacity!.transparentScales![0], static: false },
    ],
  },
};
const adaptiveLight = valueIn(adaptive, light, "transparent-black-350");
const adaptiveDark = valueIn(adaptive, dark, "transparent-black-350");
assert.ok(adaptiveLight, "Non-static names omit the static term.");
assert.notEqual(adaptiveLight, adaptiveDark, "Non-static scales follow modes.");
assert.equal(
  transparentScaleRows(adaptive, registry).length,
  contexts.length * OPACITY_DEFAULTS.levels.length,
);
assert.equal(
  transparentScaleRows(source, registry).length,
  shipped.length,
  "Static scales emit one row per swatch.",
);
assert.equal(
  new Set(transparentScaleRows(adaptive, registry).map((row) => row.uuid)).size,
  contexts.length * OPACITY_DEFAULTS.levels.length,
);

// Palette links follow the linked color.
const palette = colorSystem.palette[0];
const linked: OpacitySource = {
  ...source,
  opacity: {
    ...source.opacity!,
    transparentScales: [
      {
        ...source.opacity!.transparentScales![0],
        keyColor: { paletteColorId: palette.id },
      },
    ],
  },
};
const linkedValue = valueIn(linked, light, "transparent-static-black-350");
assert.equal(
  linkedValue,
  transparentColorValue(
    new Color(paletteColorCss(palette, colorSystem.settings.colorOutput)),
    0.2,
    colorSystem.settings.colorOutput,
  ),
);
const recolored: OpacitySource = {
  ...linked,
  colorSystem: {
    ...colorSystem,
    palette: colorSystem.palette.map((color) =>
      color.id === palette.id
        ? { ...color, hue: (color.hue + 120) % 360 }
        : color,
    ),
  },
};
assert.notEqual(
  valueIn(recolored, light, "transparent-static-black-350"),
  linkedValue,
  "Palette edits reach linked scales.",
);
const missing: OpacitySource = {
  ...linked,
  colorSystem: { ...colorSystem, palette: [] },
};
assert.match(
  browserTransparentScaleSources(missing, light, registry)[0].validationError ??
    "",
  /linked Palette color no longer exists/,
);
assert.equal(buildTransparentScaleCss(missing, registry), "");

// Hex output falls back to RGB when the alpha is not exact in hex.
const hex = {
  ...colorSystem.settings.colorOutput,
  outputFormat: "hex" as const,
};
assert.match(transparentColorValue(new Color("#000"), 0.2, hex), /^#/);
assert.doesNotMatch(transparentColorValue(new Color("#000"), 0.25, hex), /^#/);
assert.equal(
  alphaOf(transparentColorValue(new Color("#000"), 0.25, hex)),
  0.25,
);

// Two scales producing the same names are reported, not silently merged.
const duplicate: OpacitySource = {
  ...source,
  opacity: {
    ...source.opacity!,
    transparentScales: [
      source.opacity!.transparentScales![0],
      {
        ...source.opacity!.transparentScales![0],
        id: "5d0a4f43-58e4-4b7c-9c43-0d9cfc1f0f43",
      },
    ],
  },
};
assert.ok(
  browserTransparentScaleSources(duplicate, light, registry).every((token) =>
    /Another transparent color scale/.test(token.validationError ?? ""),
  ),
);

// Invalid scales fail document validation.
assert.equal(
  isOpacityDocument({
    ...source.opacity,
    transparentScales: [{ id: "bad", static: true }],
  }),
  false,
);

// Card summaries: family name, ordered swatch colors and distinct problems.
const blackScale = source.opacity!.transparentScales![0];
const card = transparentScaleSummary(blackScale, shipped, registry);
assert.equal(card.familyName, "black");
assert.equal(card.label, "Transparent static black");
assert.equal(card.colors.length, source.opacity!.levels.length);
assert.deepEqual(
  card.colors.map(alphaOf),
  [...card.colors.map(alphaOf)].sort((a, b) => a - b),
  "Card gradient runs from the lowest to the highest opacity level.",
);
assert.deepEqual(card.issues, []);
const missingCard = transparentScaleSummary(
  missing.opacity!.transparentScales![0],
  browserTransparentScaleSources(missing, light, registry),
  registry,
);
assert.deepEqual(
  missingCard.colors,
  [],
  "Missing key colors draw no gradient.",
);
assert.equal(
  missingCard.issues.length,
  1,
  "Repeated swatch problems show once.",
);
assert.equal(
  transparentScaleSummary({ ...blackScale, static: false }, shipped, registry)
    .label,
  "Transparent black",
);

// CSS: static scales are written once in :root.
const css = buildTransparentScaleCss(source, registry);
assert.match(css, /^:root \{/);
assert.match(css, /--transparent-static-black-350: /);
assert.match(css, /--transparent-static-white-1000: /);
assert.equal(css.match(/:root/g)?.length, 1);

// Changes: authored scale fields, not generated swatches.
const fields = opacityFields(source.opacity);
const scaleId = source.opacity!.transparentScales![0].id;
assert.ok(fields.has("transparentScaleOrder"));
assert.ok(fields.has(`transparentScales/${scaleId}/keyColor`));
assert.ok([...fields.keys()].every((key) => !key.includes("swatch")));
const edited = structuredClone(source.opacity!);
edited.transparentScales![0].static = false;
const [change] = opacityChanges(source.opacity, edited);
assert.deepEqual(
  change.fields.map((field) => field.key),
  [`transparentScales/${scaleId}/static`],
);
assert.deepEqual(change.fields[0].address?.path, [
  "opacity",
  "transparentScales",
  { key: "id", id: scaleId },
  "static",
]);

console.log(
  "Transparent color scales: Registry names, static and mode values, palette links, hex fallback, duplicates, CSS and Changes passed.",
);
