// Copyright 2026 Adobe. All rights reserved.
import { persistedAtom } from "../../state/persist";
import { upgradeTypographySizingDocument } from "../foundations/componentSizing";
import { TYPOGRAPHY_DEFAULTS } from "./defaults";
import { reconcileFontNames } from "./fontVocabulary";
import {
  isTypographyDocument,
  TYPOGRAPHY_SCHEMA_VERSION,
  type TypographyDocument,
} from "./model";
import { withTaxonomyContributions } from "../taxonomy/contributions";
import { TYPE_SCALE_MAX_POSITION } from "./typographyGeneration";
import { scaleStepName } from "../scales/generate";
import { splitTypographyIconography } from "../icons/upgrade";

// Kept apart from ./state so readers of the document (such as the scale-type
// library) do not load presets and the dimension scales, which form a cycle.
const storedTypographyDocumentAtom = persistedAtom<TypographyDocument>({
  key: "foundations/typography",
  schemaVersion: TYPOGRAPHY_SCHEMA_VERSION,
  initialize: () => TYPOGRAPHY_DEFAULTS,
  validate: isTypographyDocument,
  migrate: (data) => {
    const upgraded = splitTypographyIconography(
      upgradeTypographySizingDocument(data),
    ).typography;
    return isTypographyDocument(upgraded) ? upgraded : null;
  },
});
export const typographyDocumentAtom = withTaxonomyContributions(
  storedTypographyDocumentAtom,
  (document) => {
    const below = Math.abs(Math.round(document.smallSizes));
    const above = Math.min(
      TYPE_SCALE_MAX_POSITION,
      Math.max(0, Math.round(document.largeSizes)),
    );
    return [
      ...Array.from({ length: below + above + 1 }, (_, index) => ({
        field: "scaleIndex",
        value: scaleStepName(index - below, below),
      })),
    ];
  },
  isTypographyDocument,
  "foundations/typography",
  {
    resolve: (document) => document,
    reconcile: (taxonomy, previous, document) => {
      const named = reconcileFontNames(
        taxonomy,
        document.fonts.map((font) => {
          const before = previous.fonts.find(
            (candidate) => candidate.id === font.id,
          );
          return before && before.name !== font.name
            ? { ...font, nameReference: undefined }
            : font;
        }),
      );
      return {
        document: { ...document, fonts: named.fonts },
        taxonomy: named.taxonomy,
      };
    },
  },
);
