// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import {
  ALL_REGISTRY_FILTERS,
  EMPTY_REGISTRY_VIEW_FILTERS,
  type RegistryFilters,
  type RegistryViewFilters,
} from "../../features/taxonomy/registryFilters";

/** In memory only, so the Registry board shows every category after a reload. */
export const registryFiltersAtom = atom<RegistryFilters>(ALL_REGISTRY_FILTERS);

/** View mode's own filters, so switching modes does not carry filters across. */
export const registryViewFiltersAtom = atom<RegistryViewFilters>(
  EMPTY_REGISTRY_VIEW_FILTERS,
);

/** View mode search text; temporary like the filters. */
export const registryViewSearchAtom = atom("");
