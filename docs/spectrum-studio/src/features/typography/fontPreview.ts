// Copyright 2026 Adobe. All rights reserved.

const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "math",
  "emoji",
  "fangsong",
]);

/**
 * The font a preview shows: the one with `id`, or the first font when `id` is unset or
 * no longer exists (for example after the font was removed).
 */
export function selectPreviewFont<T extends { id: string }>(
  fonts: readonly T[],
  id: string | undefined,
): T | undefined {
  return fonts.find((font) => font.id === id) ?? fonts[0];
}

/**
 * CSS `font-family` list that previews an authored family name. Each name is followed by
 * its web-font name (lowercase, hyphenated: "Adobe Clean Spectrum VF" →
 * "adobe-clean-spectrum-vf"), the naming Adobe Fonts and React Spectrum use for loaded
 * fonts, so previews work without the font installed locally. Generic families stay as-is.
 */
export function previewFontStack(value: string): string {
  const stack: string[] = [];
  for (const part of value.split(",")) {
    const family = part
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim();
    if (!family) continue;
    if (GENERIC_FAMILIES.has(family.toLowerCase())) {
      stack.push(family.toLowerCase());
      continue;
    }
    stack.push(`"${family.replace(/["\\]/g, "")}"`);
    const webName = family
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (webName) stack.push(`"${webName}"`);
  }
  return [...new Set(stack)].join(", ");
}
