// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";

export const DESCRIBED_PAGES = [
  "foundations",
  "structures",
  "styles",
  "components",
] as const;
export type DescribedPage = (typeof DESCRIBED_PAGES)[number];

export interface PageDescriptionsDocument {
  schemaVersion: 1;
  descriptions: Record<DescribedPage, string>;
}

export const PAGE_DESCRIPTION_DEFAULTS: PageDescriptionsDocument = {
  schemaVersion: 1,
  descriptions: {
    foundations:
      "The core building blocks of the system: color, typography, iconography, spacing, size, corner radius, elevation and opacity.",
    structures:
      "Reusable layout objects that combine foundations into the shapes components are built from.",
    styles:
      "Named visual treatments, such as color roles and typography styles, that components apply to their parts.",
    components: "The building blocks for product interfaces",
  },
};

export function isDescribedPage(value: unknown): value is DescribedPage {
  return DESCRIBED_PAGES.includes(value as DescribedPage);
}

export function isPageDescriptionsDocument(
  value: unknown,
): value is PageDescriptionsDocument {
  if (!value || typeof value !== "object") return false;
  const document = value as Partial<PageDescriptionsDocument>;
  const descriptions = document.descriptions as unknown;
  return (
    document.schemaVersion === 1 &&
    !!descriptions &&
    typeof descriptions === "object" &&
    Object.keys(descriptions).length === DESCRIBED_PAGES.length &&
    DESCRIBED_PAGES.every(
      (page) =>
        typeof (descriptions as Record<string, unknown>)[page] === "string",
    )
  );
}

/** Returns the document with one description replaced; the same document when nothing changes. */
export function withPageDescription(
  document: PageDescriptionsDocument,
  page: DescribedPage,
  description: string,
): PageDescriptionsDocument {
  if (!isDescribedPage(page)) throw new Error(`Unknown page "${page}".`);
  const next = description.trim();
  if (document.descriptions[page] === next) return document;
  return {
    ...document,
    descriptions: { ...document.descriptions, [page]: next },
  };
}

// The authoring envelope owns persistence, so edits appear in Changes and follow Save and Cancel.
export const pageDescriptionsAtom = atom<PageDescriptionsDocument>(
  structuredClone(PAGE_DESCRIPTION_DEFAULTS),
);

export const setPageDescriptionAtom = atom(
  null,
  (get, set, input: { page: DescribedPage; description: string }) => {
    const document = get(pageDescriptionsAtom);
    const next = withPageDescription(document, input.page, input.description);
    if (next !== document) set(pageDescriptionsAtom, next);
  },
);
