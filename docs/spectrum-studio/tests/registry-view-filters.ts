// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import type { TaxonomyDocument } from "../src/features/taxonomy/model";
import {
  ALL_REGISTRY_FILTERS,
  EMPTY_REGISTRY_VIEW_FILTERS,
  registryViewCategories,
  registryViewOptionCounts,
  termsHaveDescriptions,
  type RegistryViewFilters,
} from "../src/features/taxonomy/registryFilters";
import { registryNamingExample } from "../src/features/taxonomy/namingExample";
import {
  registryFiltersAtom,
  registryViewFiltersAtom,
} from "../src/state/view/registryFilters";

const id = (n: number) =>
  `f0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const category = (
  n: number,
  name: string,
  scopes: TaxonomyDocument["categories"][number]["scopes"],
  allowedTokenTiers?: ("primitive" | "semantic" | "component")[],
) => ({
  id: id(n),
  key: name.toLowerCase(),
  name,
  description: "",
  valueType: "string" as const,
  cardinality: "one" as const,
  scopes,
  required: false,
  includeInProjections: true,
  allowedTokenTiers,
});
const document: TaxonomyDocument = {
  schemaVersion: 1,
  categories: [
    category(1, "Hue", ["colors"]),
    category(2, "Size", ["spacing"], ["semantic"]),
    category(3, "Variant", ["styles"]),
    category(4, "Empty", ["colors"]),
  ],
  terms: [
    {
      id: id(11),
      categoryId: id(1),
      value: "blue",
      description: "A cool hue.",
    },
    {
      id: id(12),
      categoryId: id(1),
      value: "illustrator-orange",
      description: "",
      lifecycle: { deprecated: true, replacedBy: id(11) },
    },
    { id: id(21), categoryId: id(2), value: "small", description: "" },
    { id: id(31), categoryId: id(3), value: "accent", description: "" },
  ],
  // Naming order differs from the category list order.
  order: [id(2), id(1), id(3), id(4)],
  classifications: {},
};
const filters = (next: Partial<RegistryViewFilters>) => ({
  ...EMPTY_REGISTRY_VIEW_FILTERS,
  ...next,
});
const names = (entries: ReturnType<typeof registryViewCategories>) =>
  entries.map((entry) => [
    entry.category.name,
    entry.terms.map((term) => term.value),
  ]);

// No filters: every category in naming order, including one with no terms.
assert.deepEqual(
  names(registryViewCategories(document, EMPTY_REGISTRY_VIEW_FILTERS)),
  [
    ["Size", ["small"]],
    ["Hue", ["blue", "illustrator-orange"]],
    ["Variant", ["accent"]],
    ["Empty", []],
  ],
);

// Status is a term-level check; categories left with no terms are hidden.
assert.deepEqual(
  names(registryViewCategories(document, filters({ status: ["deprecated"] }))),
  [["Hue", ["illustrator-orange"]]],
);
assert.deepEqual(
  names(registryViewCategories(document, filters({ status: ["active"] }))).map(
    ([name]) => name,
  ),
  ["Size", "Hue", "Variant"],
);

// Tiers and types reuse the board rule: categories without token types hide under a type filter.
assert.deepEqual(
  names(registryViewCategories(document, filters({ types: ["colors"] }))).map(
    ([name]) => name,
  ),
  ["Hue", "Empty"],
);
assert.deepEqual(
  names(
    registryViewCategories(document, filters({ tiers: ["component"] })),
  ).map(([name]) => name),
  ["Hue", "Variant", "Empty"],
);

// Search matches the term label, its description and its category's name.
assert.deepEqual(
  names(
    registryViewCategories(
      document,
      EMPTY_REGISTRY_VIEW_FILTERS,
      "Illustrator Orange",
    ),
  ),
  [["Hue", ["illustrator-orange"]]],
);
assert.deepEqual(
  names(registryViewCategories(document, EMPTY_REGISTRY_VIEW_FILTERS, "cool")),
  [["Hue", ["blue"]]],
);
assert.deepEqual(
  names(registryViewCategories(document, EMPTY_REGISTRY_VIEW_FILTERS, " hue ")),
  [["Hue", ["blue", "illustrator-orange"]]],
);
assert.deepEqual(
  registryViewCategories(document, EMPTY_REGISTRY_VIEW_FILTERS, "nothing"),
  [],
);

// Counts treat each option as the only choice in its group, keeping the other groups.
{
  const counts = registryViewOptionCounts(
    document,
    filters({ types: ["colors"] }),
  );
  assert.deepEqual(counts.status, { active: 1, deprecated: 1 });
  assert.equal(counts.types.colors, 2);
  assert.equal(counts.types.spacing, 1);
  assert.equal(counts.types.typography, 0);
  assert.deepEqual(counts.tiers, { primitive: 2, semantic: 2, component: 2 });
}
assert.equal(
  registryViewOptionCounts(document, EMPTY_REGISTRY_VIEW_FILTERS, "small").tiers
    .semantic,
  1,
);

// The Description column shows only when a term in the table has one.
assert.ok(termsHaveDescriptions(document.terms));
assert.ok(
  !termsHaveDescriptions([{ ...document.terms[2], description: "  " }]),
);

// View mode filters are separate from the Edit mode board filters.
{
  const store = createStore();
  store.set(registryViewFiltersAtom, filters({ types: ["colors"] }));
  assert.deepEqual(store.get(registryFiltersAtom), ALL_REGISTRY_FILTERS);
}

// The naming example is a real classified name, in naming order, with the most segments.
{
  const shared: TaxonomyDocument = {
    ...document,
    categories: document.categories.map((item) =>
      item.name === "Size" ? { ...item, scopes: ["spacing", "colors"] } : item,
    ),
    classifications: {
      hueOnly: { [id(1)]: id(11) },
      both: { [id(1)]: id(11), [id(2)]: id(21) },
      // Hue and Variant share no token type, so this one is never projected.
      mixed: { [id(1)]: id(11), [id(3)]: id(31) },
    },
  };
  assert.equal(registryNamingExample(shared)?.name, "small-blue");
  assert.equal(registryNamingExample(document), undefined);
}

console.log("Registry View mode filters passed.");
