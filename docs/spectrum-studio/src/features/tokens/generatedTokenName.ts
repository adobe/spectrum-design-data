// Copyright 2026 Adobe. All rights reserved.
import { toDesignDataName } from "../design-data/taxonomyCrosswalk";
import type { BrowserToken } from "./browserModel";

/**
 * The design-data name generated from a token's current classification, without mode keys.
 * Names are always derived, never stored, so renumbered sources rename their outputs.
 */
export function generatedTokenName(
  token: Pick<BrowserToken, "type" | "semantic" | "projection">,
  axisKeys: ReadonlySet<string>,
): Record<string, string | number> {
  const name = token.semantic?.token.name ?? token.projection?.flat ?? {};
  const result = toDesignDataName(
    Object.fromEntries(
      Object.entries(name).filter(
        ([key]) => !axisKeys.has(key) && key !== "legacyKey",
      ),
    ),
    { tokenType: token.type },
  ) as Record<string, string | number>;
  // design-data names spell `number` as text, like the cascade export; Registry Number terms are numeric.
  if (typeof result.number === "number") result.number = String(result.number);
  if (
    token.type === "typography" &&
    result.element === "text" &&
    result.property === "size"
  ) {
    delete result.element;
    result.property = `font-size-${result.scaleIndex}`;
  }
  return result;
}
