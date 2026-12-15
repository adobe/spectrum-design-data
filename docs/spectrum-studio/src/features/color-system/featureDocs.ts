// Copyright 2026 Adobe. All rights reserved.
import type { ColorScaleType, ColorSystemDocument } from "./model";

export const COLOR_SCALE_TYPE_LABELS: Record<ColorScaleType, string> = {
  "dynamic-blend": "Dynamic blend",
  opaque: "Opaque",
  transparent: "Transparent",
};

const COLOR_SCALE_TYPE_TEXT: Record<ColorScaleType, string> = {
  "dynamic-blend":
    "Colors blend with each mode's background, so contrast stays consistent across modes.",
  opaque: "Every color is a solid value with no transparency.",
  transparent:
    "Every color scale is output as transparent colors that follow its contrast steps.",
};

export interface FeatureDoc {
  id: string;
  title: string;
  paragraphs: string[];
  link?: { href: string; label: string };
}

/** Documentation for the color features this system uses, in display order. */
export function colorFeatureDocs(
  settings: ColorSystemDocument["settings"],
): FeatureDoc[] {
  const type = settings.colorScaleType ?? "dynamic-blend";
  const docs: FeatureDoc[] = [
    {
      id: "color-scale-type",
      title: `Color scale type: ${COLOR_SCALE_TYPE_LABELS[type]}`,
      paragraphs: [COLOR_SCALE_TYPE_TEXT[type]],
    },
  ];
  const polarity = settings.polarityCompensation ?? 0;
  if (polarity > 0)
    docs.push({
      id: "polarity-compensation",
      title: `Polarity compensation: ${Math.round(polarity * 100)}%`,
      paragraphs: [
        "Light text on a dark background looks higher in contrast than dark text on a light background with the same contrast ratio. This is contrast polarity.",
        "Colors are adjusted as the background gets darker, so contrast looks the same in light and dark modes. Lower contrasts get more compensation.",
      ],
      link: {
        href: "https://colorandcontrast.com/#/contrast-polarity",
        label: "Learn about contrast polarity",
      },
    });
  return docs;
}
