// Copyright 2026 Adobe. All rights reserved.
// URLs of the precompiled light and dark recipe variants served from /visual-variants/ by
// visualVariantsPlugin() in vite.config.ts. The compact index avoids embedding 1,450 asset URLs
// into the drawing JS bundle.
import { VARIANT_OUTPUT_DIR } from "../../scripts/site-config.mjs";
import variantIndexJson from "../../generated/visual-variants.json";

const variantIndex = new Map<string, Set<string>>(
  Object.entries(variantIndexJson as Record<string, string[]>).map(
    ([comp, list]) => [comp, new Set(list)],
  ),
);

export function variantUrl(
  component: string,
  size: string,
  colorScheme: "light" | "dark",
  scale: "desktop" | "mobile",
) {
  const stem = `${size}-${colorScheme}-${scale}`;
  if (!variantIndex.get(component)?.has(stem)) return undefined;
  return `${import.meta.env.BASE_URL}${VARIANT_OUTPUT_DIR}/${component}/${stem}.json`;
}

export const variantCount = [...variantIndex.values()].reduce(
  (sum, set) => sum + set.size,
  0,
);
