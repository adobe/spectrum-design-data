// Copyright 2026 Adobe. All rights reserved.
import { isDeprecated } from "../edit-session/lifecycle";
import { TOKEN_TIERS, type TokenTier } from "../tokens/tier";
import {
  TAXONOMY_TOKEN_TYPES,
  type TaxonomyCategory,
  type TaxonomyDocument,
  type TaxonomyTerm,
} from "./model";
import { termLabel } from "./termPresentation";

export type TaxonomyTokenType = (typeof TAXONOMY_TOKEN_TYPES)[number];

/** Temporary Registry board view state; never written to design data. */
export interface RegistryFilters {
  tiers: readonly TokenTier[];
  types: readonly TaxonomyTokenType[];
}

export const ALL_REGISTRY_FILTERS: RegistryFilters = {
  tiers: TOKEN_TIERS,
  types: TAXONOMY_TOKEN_TYPES,
};

export const REGISTRY_FILTER_ALL = "all";

const selectsAll = (options: readonly string[], selected: readonly string[]) =>
  options.every((option) => selected.includes(option));

export function categoryMatchesRegistryFilters(
  category: Pick<TaxonomyCategory, "allowedTokenTiers" | "scopes">,
  filters: RegistryFilters,
): boolean {
  const tierMatch =
    selectsAll(TOKEN_TIERS, filters.tiers) ||
    category.allowedTokenTiers === undefined ||
    category.allowedTokenTiers.some((tier) => filters.tiers.includes(tier));
  // Categories without token types only appear while every type is shown.
  const typeMatch =
    selectsAll(TAXONOMY_TOKEN_TYPES, filters.types) ||
    category.scopes.some((scope) =>
      (filters.types as readonly string[]).includes(scope),
    );
  return tierMatch && typeMatch;
}

/** Picker keys for a selection: every option selected also checks All. */
export function registryFilterKeys(
  options: readonly string[],
  selected: readonly string[],
): string[] {
  return selectsAll(options, selected)
    ? [REGISTRY_FILTER_ALL, ...options]
    : options.filter((option) => selected.includes(option));
}

/** Applies a picker change; All toggles between every option and none. */
export function nextRegistryFilterSelection<T extends string>(
  options: readonly T[],
  previous: readonly T[],
  keys: readonly string[],
): T[] {
  const hadAll = selectsAll(options, previous);
  const hasAll = keys.includes(REGISTRY_FILTER_ALL);
  if (hasAll && !hadAll) return [...options];
  if (!hasAll && hadAll && selectsAll(options, keys)) return [];
  return options.filter((option) => keys.includes(option));
}

export const REGISTRY_TERM_STATUSES = ["active", "deprecated"] as const;
export type RegistryTermStatus = (typeof REGISTRY_TERM_STATUSES)[number];
export const REGISTRY_TERM_STATUS_LABELS: Record<RegistryTermStatus, string> = {
  active: "Active",
  deprecated: "Deprecated",
};

/**
 * Temporary View mode filters; never written to design data. An empty group is
 * not filtered, so checking nothing shows everything.
 */
export interface RegistryViewFilters {
  tiers: readonly TokenTier[];
  types: readonly TaxonomyTokenType[];
  status: readonly RegistryTermStatus[];
}

export const EMPTY_REGISTRY_VIEW_FILTERS: RegistryViewFilters = {
  tiers: [],
  types: [],
  status: [],
};

export type RegistryViewFilterGroup = keyof RegistryViewFilters;

export const registryTermStatus = (term: TaxonomyTerm): RegistryTermStatus =>
  isDeprecated(term) ? "deprecated" : "active";

export interface RegistryViewCategory {
  category: TaxonomyCategory;
  terms: TaxonomyTerm[];
}

const orAll = <T>(selected: readonly T[], all: readonly T[]) =>
  selected.length ? selected : all;

/**
 * Categories in naming order with the terms that pass the filters and search.
 * Search matches a term's label, its value, its description or its category's name.
 * Categories are kept without terms only while nothing narrows the terms.
 */
export function registryViewCategories(
  document: Pick<TaxonomyDocument, "categories" | "terms" | "order">,
  filters: RegistryViewFilters,
  search = "",
): RegistryViewCategory[] {
  const boardFilters: RegistryFilters = {
    tiers: orAll(filters.tiers, TOKEN_TIERS),
    types: orAll(filters.types, TAXONOMY_TOKEN_TYPES),
  };
  const query = search.trim().toLowerCase();
  const narrowed = Boolean(query) || filters.status.length > 0;
  return document.order.flatMap((id) => {
    const category = document.categories.find((item) => item.id === id);
    if (!category || !categoryMatchesRegistryFilters(category, boardFilters))
      return [];
    const categoryHit =
      Boolean(query) && category.name.toLowerCase().includes(query);
    const terms = document.terms.filter(
      (term) =>
        term.categoryId === id &&
        (!filters.status.length ||
          filters.status.includes(registryTermStatus(term))) &&
        (!query ||
          categoryHit ||
          [termLabel(term.value), String(term.value), term.description].some(
            (text) => text.toLowerCase().includes(query),
          )),
    );
    return terms.length || !narrowed ? [{ category, terms }] : [];
  });
}

export type RegistryViewOptionCounts = {
  [Group in RegistryViewFilterGroup]: Record<
    RegistryViewFilters[Group][number],
    number
  >;
};

const OPTIONS = {
  tiers: TOKEN_TIERS,
  types: TAXONOMY_TOKEN_TYPES,
  status: REGISTRY_TERM_STATUSES,
} as const;

/** Terms each option would show if it were the only choice in its group, other groups unchanged. */
export function registryViewOptionCounts(
  document: Pick<TaxonomyDocument, "categories" | "terms" | "order">,
  filters: RegistryViewFilters,
  search = "",
): RegistryViewOptionCounts {
  const count = (group: RegistryViewFilterGroup, option: string) =>
    registryViewCategories(
      document,
      { ...filters, [group]: [option] },
      search,
    ).reduce((total, entry) => total + entry.terms.length, 0);
  const counts = (group: RegistryViewFilterGroup) =>
    Object.fromEntries(
      OPTIONS[group].map((option) => [option, count(group, option)]),
    );
  return {
    tiers: counts("tiers"),
    types: counts("types"),
    status: counts("status"),
  } as RegistryViewOptionCounts;
}

/** The Description column is left out when no term in the table has one. */
export const termsHaveDescriptions = (terms: readonly TaxonomyTerm[]) =>
  terms.some((term) => term.description.trim().length > 0);
