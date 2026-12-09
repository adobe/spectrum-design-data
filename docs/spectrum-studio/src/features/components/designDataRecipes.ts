// Copyright 2026 Adobe. All rights reserved.
// Loads one design-data visual recipe on demand, so the editor preview can
// draw any repository component without bundling every recipe up front.
// Vite-only (import.meta.glob); tests read the files directly.
import type { JsonObject } from "./model";

const recipes = import.meta.glob(
  "../../../../../packages/design-data/visuals/*.json",
  { import: "default" },
) as Record<string, () => Promise<JsonObject>>;

export async function loadComponentRecipe(
  name: string,
): Promise<JsonObject | undefined> {
  const load = Object.entries(recipes).find(([path]) =>
    path.endsWith(`/visuals/${name}.json`),
  )?.[1];
  return load ? structuredClone(await load()) : undefined;
}
