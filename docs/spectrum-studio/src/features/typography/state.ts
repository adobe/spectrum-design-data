// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import { persistedAtom } from "../../state/persist";
import { upgradeTypographySizingDocument } from "../foundations/componentSizing";
import { TYPOGRAPHY_DEFAULTS } from "./defaults";
import { reconcileFontNames } from "./fontVocabulary";
import {
  foundationNameSegment,
  kebabCaseNameFormatter,
} from "../taxonomy/formatting";
import {
  generateTypography,
  validateTypographyGeneration,
} from "./typographyGeneration";
import {
  clampTextZoom,
  isTypographyDocument,
  TYPOGRAPHY_SCHEMA_VERSION,
  type TypographyDocument,
  type TypographyFont,
  type TypographyLineHeight,
} from "./model";
import {
  activeModesAtom,
  setActiveModeParameterAtom,
} from "../modes/selection";
import {
  clearPreviewParametersAtom,
  previewOverridesAtom,
  setPreviewParameterAtom,
} from "../modes/previewState";
import { modeSetsAtom } from "../modes/documentState";
import { activePresetSizingAtom } from "../modes/presetState";
import { editModeAtom } from "../../state/view/editMode";
import { rulesAtom } from "../logic/library";
import { interpolationsAtom, scaleTypesAtom } from "../logic/scaleTypeLibrary";
import { resolveTypographyDocument } from "./resolution";
import { withTaxonomyContributions } from "../taxonomy/contributions";
import { TYPE_SCALE_MAX_POSITION } from "./typographyGeneration";
import { scaleStepName } from "../scales/generate";
import {
  assertTypographyNames,
  lineHeightName,
  withLineHeightName,
} from "./lineHeightNames";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import { browserTokenEditsAtom } from "../tokens/browserEdits";
import type { BrowserTokenEdits } from "../tokens/browserModel";
import { designSystemDefaults } from "../../data/defaults";
import { assertTaxonomy } from "../taxonomy/model";
import { typographyTokenValues } from "./typographyTokens";
import { structuresDocumentAtom } from "../structures/documentState";
import { assertStructureReferences } from "../structures/model";
import { typographyReferenceCoordinates } from "../tokens/primitiveIdentity";
import { resetTokenEdit } from "../tokens/canonicalIdentity";
import { withValidatedAuthoringUpdates } from "../../state/authoringGuards";
import { iconsDocumentAtom } from "../icons/documentState";
import { ICONS_DEFAULTS } from "../icons/defaults";
import { iconLineHeightUses, type IconsDocument } from "../icons/model";
import { splitTypographyIconography } from "../icons/upgrade";
import { deferNumericProposal } from "../edit-session/numericProposal";
export { resolveTypographyDocument } from "./resolution";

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

export const updateTypographyAtom = atom(
  null,
  (get, set, patch: Partial<TypographyDocument>) => {
    if (!get(editModeAtom))
      throw new Error("Enter edit mode to change Typography.");
    const document = get(typographyDocumentAtom);
    const next = {
      ...document,
      ...patch,
      lineHeights: (patch.lineHeights ?? document.lineHeights).map((card) =>
        card.isAdaptive && !card.hasAdaptiveSettings
          ? {
              ...card,
              hasAdaptiveSettings: true,
              adaptive: {
                ...card.adaptive,
                outputAtFrom: card.defaultValue,
                outputAtTo: card.defaultValue,
              },
            }
          : card,
      ),
    };
    if (!isTypographyDocument(next))
      throw new Error(
        "Enter valid Typography settings, ranges, and references.",
      );
    if (
      deferNumericProposal({ source: "typography", previous: document, next })
    )
      return;
    if (
      ![next.textRoundingRuleId, next.lineHeightRoundingRuleId].every((id) =>
        get(rulesAtom).some(
          (rule) => rule.id === id && rule.type === "rounding",
        ),
      ) ||
      next.lineHeights.some(
        (card) =>
          !get(interpolationsAtom).some(
            (shape) => shape.id === card.adaptive.interpolationId,
          ),
      )
    )
      throw new Error("Choose available rounding rules and interpolations.");
    assertTypographyNames(next, get(taxonomyDocumentAtom));
    validateTypographyGeneration(
      next,
      get(rulesAtom),
      get(scaleTypesAtom),
      get(interpolationsAtom),
      get(iconsDocumentAtom),
    );
    assertStructureReferences(
      get(structuresDocumentAtom),
      new Map(
        [...typographyReferenceCoordinates(next).keys()].map((id) => [
          id,
          "typography" as const,
        ]),
      ),
      "typography",
      next,
    );
    set(typographyDocumentAtom, next);
  },
);

export function lineHeightConsumers(
  document: TypographyDocument,
  id: string,
  icons: IconsDocument = ICONS_DEFAULTS,
): string[] {
  return [
    ...(document.previewLineHeightId === id ? ["Elements text sample"] : []),
    ...iconLineHeightUses(icons, id).map((scale) => `Icons › ${scale.name}`),
  ];
}

function withIconLineHeight(
  icons: IconsDocument,
  scaleIds: ReadonlySet<string>,
  lineHeightId: string,
): IconsDocument {
  return {
    ...icons,
    scales: icons.scales.map((scale) =>
      scaleIds.has(scale.id) && scale.source === "line-height"
        ? { ...scale, lineHeightId }
        : scale,
    ),
  };
}

export const addFontAtom = atom(null, (get, set) => {
  const document = get(typographyDocumentAtom);
  const names = new Set(
    document.fonts.map((font) => kebabCaseNameFormatter.formatValue(font.name)),
  );
  let name = "New font";
  let suffix = 2;
  while (names.has(kebabCaseNameFormatter.formatValue(name)))
    name = `New font ${suffix++}`;
  const font: TypographyFont = {
    id: crypto.randomUUID(),
    uuid: crypto.randomUUID(),
    conceptId: crypto.randomUUID(),
    name,
    fontFamily: "",
  };
  set(updateTypographyAtom, { fonts: [font, ...document.fonts] });
  return font.id;
});

export const updateFontAtom = atom(
  null,
  (get, set, input: { id: string; name?: string; fontFamily?: string }) => {
    const document = get(typographyDocumentAtom);
    if (!document.fonts.some((font) => font.id === input.id))
      throw new Error("This font is no longer available.");
    if (input.name !== undefined && !input.name.trim())
      throw new Error("Enter a font name.");
    const name = input.name?.trim();
    if (name !== undefined) foundationNameSegment(name);
    if (
      name !== undefined &&
      document.fonts.some(
        (font) =>
          font.id !== input.id &&
          kebabCaseNameFormatter.formatValue(font.name) ===
            foundationNameSegment(name),
      )
    )
      throw new Error("Choose a unique font name.");
    set(updateTypographyAtom, {
      fonts: document.fonts.map((font) =>
        font.id === input.id
          ? {
              ...font,
              ...(name !== undefined &&
                name !== font.name && { name, nameReference: undefined }),
              ...(input.fontFamily !== undefined && {
                fontFamily: input.fontFamily,
              }),
            }
          : font,
      ),
    });
  },
);

export interface RemovedFont {
  font: TypographyFont;
  index: number;
}

export const removeFontAtom = atom(
  null,
  (get, set, id: string): RemovedFont => {
    const document = get(typographyDocumentAtom);
    const index = document.fonts.findIndex((font) => font.id === id);
    if (index < 0) throw new Error("This font is no longer available.");
    const font = structuredClone(document.fonts[index]);
    set(updateTypographyAtom, {
      fonts: document.fonts.filter((font) => font.id !== id),
    });
    return { font, index };
  },
);

export const restoreFontAtom = atom(null, (get, set, removed: RemovedFont) => {
  const fonts = [...get(typographyDocumentAtom).fonts];
  if (fonts.some((font) => font.id === removed.font.id))
    throw new Error("This font has already been restored.");
  fonts.splice(
    Math.min(removed.index, fonts.length),
    0,
    structuredClone(removed.font),
  );
  set(updateTypographyAtom, { fonts });
});

export const addLineHeightAtom = atom(null, (get, set) => {
  if (!get(editModeAtom))
    throw new Error("Enter edit mode to add a line height.");
  const document = get(typographyDocumentAtom);
  const registry = get(taxonomyDocumentAtom);
  const names = new Set(
    document.lineHeights.map((card) =>
      lineHeightName(document, registry, card.id).toLowerCase(),
    ),
  );
  let name = "New line height",
    suffix = 2;
  while (names.has(name.toLowerCase())) name = `New line height ${suffix++}`;
  const card: TypographyLineHeight = {
    id: crypto.randomUUID(),
    defaultValue: 1.5,
    isAdaptive: false,
    hasAdaptiveSettings: false,
    adaptive: {
      interpolationId: "interpolation-linear",
      from: 10,
      to: 32,
      outputAtFrom: 1.5,
      outputAtTo: 1.5,
    },
  };
  if (
    !get(interpolationsAtom).some(
      (item) => item.id === card.adaptive.interpolationId,
    )
  )
    throw new Error(
      "Add the Linear interpolation in Formulas before adding a line height.",
    );
  const next = withLineHeightName(
    { ...document, lineHeights: [card, ...document.lineHeights] },
    registry,
    card.id,
    name,
  );
  validateTypographyGeneration(
    next.document,
    get(rulesAtom),
    get(scaleTypesAtom),
    get(interpolationsAtom),
    get(iconsDocumentAtom),
  );
  set(taxonomyDocumentAtom, next.taxonomy);
  set(typographyDocumentAtom, next.document);
  return card.id;
});

export const renameLineHeightAtom = atom(
  null,
  (get, set, input: { id: string; name: string }) => {
    if (!get(editModeAtom))
      throw new Error("Enter edit mode to rename a line height.");
    const document = get(typographyDocumentAtom);
    if (!document.lineHeights.some((card) => card.id === input.id))
      throw new Error("This line height is no longer available.");
    const next = withLineHeightName(
      document,
      get(taxonomyDocumentAtom),
      input.id,
      input.name,
    );
    set(taxonomyDocumentAtom, next.taxonomy);
    set(typographyDocumentAtom, next.document);
  },
);

export interface RemovedLineHeight {
  card: TypographyLineHeight;
  index: number;
  names: TypographyDocument["metricNames"];
  previewLineHeightId: string;
  /** Icon scales whose line height was replaced. */
  iconScaleIds: string[];
  replacementId?: string;
  edits: BrowserTokenEdits;
}

export const removeLineHeightAtom = atom(
  null,
  (
    get,
    set,
    input: { id: string; replacementId?: string },
  ): RemovedLineHeight => {
    if (!get(editModeAtom))
      throw new Error("Enter edit mode to remove a line height.");
    const document = get(typographyDocumentAtom);
    const index = document.lineHeights.findIndex(
      (card) => card.id === input.id,
    );
    if (index < 0) throw new Error("This line height is no longer available.");
    const icons = get(iconsDocumentAtom);
    const consumers = lineHeightConsumers(document, input.id, icons);
    if (
      consumers.length &&
      (!input.replacementId ||
        input.replacementId === input.id ||
        !document.lineHeights.some((card) => card.id === input.replacementId))
    )
      throw new Error("Choose a replacement for this line height's uses.");
    const names = { ...document.metricNames };
    delete names[`${input.id}-lineHeight`];
    delete names[`${input.id}-unitlessLineHeight`];
    const next: TypographyDocument = {
      ...document,
      metricNames: names,
      lineHeights: document.lineHeights.filter((card) => card.id !== input.id),
      previewLineHeightId:
        document.previewLineHeightId === input.id
          ? input.replacementId!
          : document.previewLineHeightId,
    };
    const iconScaleIds = iconLineHeightUses(icons, input.id).map(
      (scale) => scale.id,
    );
    const nextIcons = iconScaleIds.length
      ? withIconLineHeight(icons, new Set(iconScaleIds), input.replacementId!)
      : icons;
    if (!isTypographyDocument(next))
      throw new Error(
        "Keep an available line height for the text sample and Icons.",
      );
    assertStructureReferences(
      get(structuresDocumentAtom),
      new Map(
        [...typographyReferenceCoordinates(next).keys()].map((id) => [
          id,
          "typography" as const,
        ]),
      ),
      "typography",
      next,
    );
    const edits = { ...get(browserTokenEditsAtom) },
      removedEdits: BrowserTokenEdits = {};
    for (const [id, edit] of Object.entries(edits)) {
      const sourceId = edit.authoring?.identity?.sourceId ?? id;
      if (
        sourceId.startsWith(`typography-${input.id}-lineHeight-`) ||
        sourceId.startsWith(`typography-${input.id}-unitlessLineHeight-`)
      ) {
        removedEdits[id] = edit;
        const retained = resetTokenEdit(edit);
        if (retained) edits[id] = retained;
        else delete edits[id];
      }
    }
    withValidatedAuthoringUpdates(
      get,
      new Map<string, unknown>([
        ["foundations/typography", next],
        ["foundations/icons", nextIcons],
        ["tokens/browser/edits", edits],
      ]),
      () => {
        set(typographyDocumentAtom, next);
        set(iconsDocumentAtom, nextIcons);
        set(browserTokenEditsAtom, edits);
      },
    );
    return {
      card: document.lineHeights[index],
      index,
      names: document.metricNames,
      previewLineHeightId: document.previewLineHeightId,
      iconScaleIds,
      replacementId: input.replacementId,
      edits: removedEdits,
    };
  },
);

export const restoreLineHeightAtom = atom(
  null,
  (get, set, removed: RemovedLineHeight) => {
    if (!get(editModeAtom))
      throw new Error("Enter edit mode to restore a line height.");
    const document = get(typographyDocumentAtom);
    if (document.lineHeights.some((card) => card.id === removed.card.id))
      throw new Error("This line height is already present.");
    const lineHeights = [...document.lineHeights];
    lineHeights.splice(
      Math.min(removed.index, lineHeights.length),
      0,
      removed.card,
    );
    const metricNames = { ...document.metricNames };
    for (const key of [
      `${removed.card.id}-lineHeight`,
      `${removed.card.id}-unitlessLineHeight`,
    ] as const)
      metricNames[key] = removed.names[key];
    const next = {
      ...document,
      lineHeights,
      metricNames,
      previewLineHeightId:
        removed.previewLineHeightId === removed.card.id &&
        document.previewLineHeightId === removed.replacementId
          ? removed.card.id
          : document.previewLineHeightId,
    };
    const icons = get(iconsDocumentAtom);
    const nextIcons = withIconLineHeight(
      icons,
      new Set(
        icons.scales
          .filter(
            (scale) =>
              removed.iconScaleIds.includes(scale.id) &&
              scale.lineHeightId === removed.replacementId,
          )
          .map((scale) => scale.id),
      ),
      removed.card.id,
    );
    assertTypographyNames(next, get(taxonomyDocumentAtom));
    if (!isTypographyDocument(next))
      throw new Error(
        "This line height cannot be restored with the current settings.",
      );
    validateTypographyGeneration(
      next,
      get(rulesAtom),
      get(scaleTypesAtom),
      get(interpolationsAtom),
      nextIcons,
    );
    const edits = { ...get(browserTokenEditsAtom) };
    for (const [id, edit] of Object.entries(removed.edits)) {
      const current = edits[id];
      if (!current) {
        edits[id] = edit;
        continue;
      }
      edits[id] = {
        ...edit,
        ...current,
        values: { ...edit.values, ...current.values },
        ...(edit.authoring || current.authoring
          ? {
              authoring: {
                ...edit.authoring,
                ...current.authoring,
                assignments: {
                  ...edit.authoring?.assignments,
                  ...current.authoring?.assignments,
                },
              },
            }
          : {}),
      };
    }
    withValidatedAuthoringUpdates(
      get,
      new Map<string, unknown>([
        ["foundations/typography", next],
        ["foundations/icons", nextIcons],
        ["tokens/browser/edits", edits],
      ]),
      () => {
        set(typographyDocumentAtom, next);
        set(iconsDocumentAtom, nextIcons);
        set(browserTokenEditsAtom, edits);
      },
    );
  },
);

export const restoreTypographyDefaultsAtom = atom(null, (get, set) => {
  if (!get(editModeAtom))
    throw new Error("Enter edit mode to restore Typography.");
  const document = structuredClone(TYPOGRAPHY_DEFAULTS);
  const registry = get(taxonomyDocumentAtom);
  const restoredTerms = new Map(
    Object.values(document.metricNames).map((reference) => {
      const term = designSystemDefaults.system.taxonomy.terms.find(
        (item) => item.id === reference.termId,
      )!;
      return [reference.termId, term];
    }),
  );
  const knownTerms = new Set(registry.terms.map((term) => term.id));
  const nextRegistry = {
    ...registry,
    terms: [
      ...registry.terms.map((term) => restoredTerms.get(term.id) ?? term),
      ...[...restoredTerms.values()].filter((term) => !knownTerms.has(term.id)),
    ],
  };
  assertTaxonomy(nextRegistry);
  assertTypographyNames(document, nextRegistry);
  validateTypographyGeneration(
    document,
    get(rulesAtom),
    get(scaleTypesAtom),
    get(interpolationsAtom),
    get(iconsDocumentAtom),
  );
  assertStructureReferences(
    get(structuresDocumentAtom),
    new Map(
      [...typographyReferenceCoordinates(document).keys()].map((id) => [
        id,
        "typography" as const,
      ]),
    ),
    "typography",
    document,
  );
  const valid = new Set(
    typographyTokenValues(
      generateTypography(
        document,
        undefined,
        get(rulesAtom),
        get(scaleTypesAtom),
        get(interpolationsAtom),
        get(iconsDocumentAtom),
      ),
    ).map((token) => token.id),
  );
  const edits = { ...get(browserTokenEditsAtom) };
  for (const [id, edit] of Object.entries(edits)) {
    const sourceId = edit.authoring?.identity?.sourceId ?? id;
    if (!sourceId.startsWith("typography-") || valid.has(sourceId)) continue;
    const retained = resetTokenEdit(edit);
    if (retained) edits[id] = retained;
    else delete edits[id];
  }
  withValidatedAuthoringUpdates(
    get,
    new Map<string, unknown>([
      ["registry/taxonomy", nextRegistry],
      ["foundations/typography", document],
      ["tokens/browser/edits", edits],
    ]),
    () => {
      set(taxonomyDocumentAtom, nextRegistry);
      set(typographyDocumentAtom, document);
      set(browserTokenEditsAtom, edits);
    },
  );
});

export const resolvedTypographyDocumentAtom = atom((get) =>
  resolveTypographyDocument(
    get(typographyDocumentAtom),
    get(activeModesAtom),
    get(previewOverridesAtom),
    {
      modeSets: get(modeSetsAtom),
      presetSizing: get(activePresetSizingAtom).sizing,
    },
  ),
);

export const generatedTypographyAtom = atom((get) =>
  generateTypography(
    get(resolvedTypographyDocumentAtom),
    undefined,
    get(rulesAtom),
    get(scaleTypesAtom),
    get(interpolationsAtom),
    get(iconsDocumentAtom),
  ),
);

/** Same routing as color parameters: preview outside edit mode, else the owning mode or the base. */
export const updateTextZoomAtom = atom(null, (get, set, value: number) => {
  if (!Number.isFinite(value))
    throw new Error("Enter a finite Adaptive text scaling setting.");
  const textZoom = clampTextZoom(value);
  if (!get(editModeAtom)) {
    set(setPreviewParameterAtom, {
      parameterId: "typography.textZoom",
      value: textZoom,
    });
    return;
  }
  const target = set(setActiveModeParameterAtom, {
    parameterId: "typography.textZoom",
    value: textZoom,
  });
  if (target === "pending") return;
  set(clearPreviewParametersAtom, ["typography.textZoom"]);
  if (target) return;
  set(typographyDocumentAtom, { ...get(typographyDocumentAtom), textZoom });
});
