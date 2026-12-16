// Copyright 2026 Adobe. All rights reserved.
import {
  projectClassification,
  TAXONOMY_TOKEN_TYPES,
  type TaxonomyDocument,
  type TaxonomyProjection,
} from "./model";

/** Classifications checked when choosing an example; keeps large Registries quick. */
const EXAMPLE_LIMIT = 2000;

/**
 * A real classified token name that shows the naming order, built through the
 * shared projection. Picks the clean projection with the most name segments.
 */
export function registryNamingExample(
  document: TaxonomyDocument,
): TaxonomyProjection | undefined {
  const categories = new Map(
    document.categories.map((category) => [category.id, category]),
  );
  let best: TaxonomyProjection | undefined;
  for (const classification of Object.values(document.classifications).slice(
    0,
    EXAMPLE_LIMIT,
  )) {
    const assigned = Object.keys(classification).map((id) =>
      categories.get(id),
    );
    if (assigned.some((category) => !category)) continue;
    const scope = TAXONOMY_TOKEN_TYPES.find((type) =>
      assigned.every((category) => category!.scopes.includes(type)),
    );
    if (!scope) continue;
    const projection = projectClassification(document, classification, scope);
    if (projection.issues.length) continue;
    if (!best || projection.segments.length > best.segments.length)
      best = projection;
  }
  return best;
}
