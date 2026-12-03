// Copyright 2026 Adobe. All rights reserved.
import { atom, type Getter, type Setter } from "jotai";
import { persistedAtom } from "../../state/persist";
import { editModeAtom } from "../../state/view/editMode";
import { colorSystemDocumentAtom } from "../color-system/state";
import { modeSetsAtom } from "../modes/documentState";
import { activeModesAtom } from "../modes/selection";
import { previewOverridesAtom } from "../modes/previewState";
import { browserTokenEditsAtom } from "../tokens/browserEdits";
import type { BrowserTokenEdit } from "../tokens/browserEditTypes";
import { tokenEdit, tokenIdentity } from "../tokens/canonicalIdentity";
import { OPACITY_DEFAULTS } from "./defaults";
import {
  isAlpha,
  isOpacityDocument,
  type OpacityDocument,
  type OpacityLevel,
  type TransparentScale,
} from "./model";
import { resolveOpacity, synchronizeOpacityRows } from "./generation";
import { browserTransparentScaleSources } from "./transparentScales";
import { compensatedOpacity } from "./polarity";
import { registerOpacityVocabulary } from "../taxonomy/opacityGovernance";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import {
  registerAuthoringGuard,
  withValidatedAuthoringUpdates,
} from "../../state/authoringGuards";
import { resolveColorScaleDocument } from "../color-system/colorScaleResolution";
import { assertNoDataVisSourceLoss } from "../color-system/data-vis/references";
import { opacityStopsEnabled } from "../color-system/colorScaleType";
import { isColorSystemDocument } from "../color-system/model";
import {
  assertSwatchIndices,
  nextSwatchIndex,
  reindexSwatches,
  swatchIndex,
} from "../scales/swatchIndices";

function writeOpacityLevels(
  get: Getter,
  set: Setter,
  document: OpacityDocument,
) {
  assertSwatchIndices(document.levels.map(swatchIndex));
  const taxonomy = registerOpacityVocabulary(
    get(taxonomyDocumentAtom),
    document,
  );
  withValidatedAuthoringUpdates(
    get,
    new Map<string, unknown>([
      ["foundations/opacity", document],
      ["registry/taxonomy", taxonomy],
    ]),
    () => {
      set(taxonomyDocumentAtom, taxonomy);
      set(opacityDocumentAtom, document);
    },
  );
}

export const opacityDocumentAtom = persistedAtom<OpacityDocument>({
  key: "foundations/opacity",
  schemaVersion: 1,
  initialize: () => structuredClone(OPACITY_DEFAULTS),
  validate: isOpacityDocument,
  preserveInvalid: true,
});
registerAuthoringGuard("opacity-linked-color-dependencies", (get, updates) => {
  const next = updates.get("foundations/opacity");
  if (!isOpacityDocument(next)) return;
  assertSwatchIndices(next.levels.map(swatchIndex));
  const previous = get(colorSystemDocumentAtom);
  const candidate = updates.get("foundations/color");
  const color = isColorSystemDocument(candidate) ? candidate : previous;
  if (
    !opacityStopsEnabled(previous.settings) &&
    !opacityStopsEnabled(color.settings)
  )
    return;
  const options = {
    modeSets: get(modeSetsAtom),
    browserTokenEdits: get(browserTokenEditsAtom),
  };
  assertNoDataVisSourceLoss(
    resolveColorScaleDocument(previous, [], undefined, {
      ...options,
      opacity: get(opacityDocumentAtom),
    }),
    resolveColorScaleDocument(color, [], undefined, {
      ...options,
      opacity: next,
    }),
  );
});
export const opacitySourceAtom = atom((get) => ({
  opacity: get(opacityDocumentAtom),
  colorSystem: get(colorSystemDocumentAtom),
  modeSets: get(modeSetsAtom),
  browserTokenEdits: get(browserTokenEditsAtom),
}));
export const opacityResultAtom = atom((get) =>
  resolveOpacity(
    get(opacitySourceAtom),
    get(activeModesAtom),
    get(previewOverridesAtom),
  ),
);
export const opacityLevelsAtom = atom((get) => get(opacityResultAtom).levels);
/** Swatches for every transparent color scale in the active modes. */
export const transparentScaleSourcesAtom = atom((get) =>
  browserTransparentScaleSources(
    get(opacitySourceAtom),
    get(activeModesAtom),
    get(taxonomyDocumentAtom),
    get(previewOverridesAtom),
  ),
);
function assertEditing(editing: boolean, preview: object) {
  if (!editing) throw new Error("Enter edit mode to change opacity.");
  if (Object.keys(preview).length)
    throw new Error("Select a saved mode before editing opacity.");
}
export const updateOpacitySettingsAtom = atom(
  null,
  (get, set, value: number) => {
    assertEditing(get(editModeAtom), get(previewOverridesAtom));
    if (!isAlpha(value))
      throw new Error("Enter compensation between 0% and 100%.");
    set(opacityDocumentAtom, {
      ...get(opacityDocumentAtom),
      polarityCompensation: value,
    });
  },
);
export const updateOpacityLevelAtom = atom(
  null,
  (get, set, input: { id: string; value: number }) => {
    assertEditing(get(editModeAtom), get(previewOverridesAtom));
    if (!isAlpha(input.value))
      throw new Error("Enter opacity between 0% and 100%.");
    const result = get(opacityResultAtom),
      level = result.levels.find((item) => item.id === input.id);
    if (!level || result.issues.length)
      throw new Error(
        result.issues.join(" ") || "This opacity level is no longer available.",
      );
    if (result.weight < 0.5 && !level.overridden) {
      let low = 0,
        high = 1;
      for (let iteration = 0; iteration < 48; iteration++) {
        const middle = (low + high) / 2;
        if (
          compensatedOpacity(
            middle,
            get(opacityDocumentAtom).polarityCompensation,
            result.weight,
          ) < input.value
        )
          low = middle;
        else high = middle;
      }
      const value =
        input.value === 0 ||
        input.value === 1 ||
        result.weight === 0 ||
        get(opacityDocumentAtom).polarityCompensation === 0
          ? input.value
          : (low + high) / 2;
      set(opacityDocumentAtom, {
        ...get(opacityDocumentAtom),
        levels: get(opacityDocumentAtom).levels.map((item) =>
          item.id === input.id ? { ...item, value } : item,
        ),
      });
    } else {
      const edits = get(browserTokenEditsAtom),
        id = tokenIdentity(edits, input.id)?.conceptId ?? input.id,
        previous = tokenEdit(edits, input.id) ?? { values: {} };
      set(browserTokenEditsAtom, {
        ...edits,
        [id]: {
          ...previous,
          values: {
            ...previous.values,
            [level.overrideKey ?? result.modeKey]: {
              value: input.value,
              baseline: level.generatedValue,
            },
          },
        },
      });
    }
  },
);
export const updateOpacityIndexAtom = atom(
  null,
  (get, set, input: { id: string; scaleIndex: number }) => {
    assertEditing(get(editModeAtom), get(previewOverridesAtom));
    const document = get(opacityDocumentAtom);
    writeOpacityLevels(get, set, {
      ...document,
      levels: reindexSwatches(document.levels, input.id, input.scaleIndex),
    });
  },
);
export const resetOpacityOverrideAtom = atom(null, (get, set, id: string) => {
  assertEditing(get(editModeAtom), get(previewOverridesAtom));
  const edits = { ...get(browserTokenEditsAtom) },
    editId = tokenIdentity(edits, id)?.conceptId ?? id,
    previous = tokenEdit(edits, id);
  if (!previous) return;
  const values = { ...previous.values };
  const level = get(opacityResultAtom).levels.find((item) => item.id === id);
  if (!level?.overrideKey) return;
  delete values[level.overrideKey];
  edits[editId] = { ...previous, values };
  set(browserTokenEditsAtom, edits);
});
export const addOpacityLevelAtom = atom(null, (get, set) => {
  assertEditing(get(editModeAtom), get(previewOverridesAtom));
  const previous = get(opacityDocumentAtom);
  const level: OpacityLevel = {
    id: crypto.randomUUID(),
    value: 0,
    rows: {},
    ...(previous.levels.some((level) => level.scaleIndex !== undefined) && {
      scaleIndex: nextSwatchIndex(previous.levels.map(swatchIndex)),
    }),
  };
  const document = {
    ...get(opacityDocumentAtom),
    levels: [...get(opacityDocumentAtom).levels, level],
  };
  writeOpacityLevels(
    get,
    set,
    synchronizeOpacityRows({ ...get(opacitySourceAtom), opacity: document })!,
  );
  return level.id;
});
export const sortOpacityLevelsAtom = atom(null, (get, set) => {
  assertEditing(get(editModeAtom), get(previewOverridesAtom));
  writeOpacityLevels(get, set, {
    ...get(opacityDocumentAtom),
    levels: [...get(opacityDocumentAtom).levels].sort(
      (a, b) => a.value - b.value,
    ),
  });
});
export const removeOpacityLevelAtom = atom(null, (get, set, id: string) => {
  assertEditing(get(editModeAtom), get(previewOverridesAtom));
  const document = get(opacityDocumentAtom),
    index = document.levels.findIndex((level) => level.id === id);
  if (index < 0) throw new Error("This opacity level is no longer available.");
  const removed = {
    level: document.levels[index],
    index,
    edit: tokenEdit(get(browserTokenEditsAtom), id),
  };
  const edits = { ...get(browserTokenEditsAtom) };
  delete edits[tokenIdentity(edits, id)?.conceptId ?? id];
  writeOpacityLevels(get, set, {
    ...document,
    levels: document.levels.filter((level) => level.id !== id),
  });
  set(browserTokenEditsAtom, edits);
  return removed;
});
export const restoreOpacityLevelAtom = atom(
  null,
  (
    get,
    set,
    removed: {
      level: OpacityLevel;
      index: number;
      edit?: BrowserTokenEdit;
    },
  ) => {
    assertEditing(get(editModeAtom), get(previewOverridesAtom));
    const document = get(opacityDocumentAtom);
    if (document.levels.some((level) => level.id === removed.level.id))
      throw new Error("This opacity level has already been restored.");
    const levels = [...document.levels];
    levels.splice(Math.min(removed.index, levels.length), 0, removed.level);
    writeOpacityLevels(get, set, { ...document, levels });
    if (removed.edit)
      set(browserTokenEditsAtom, {
        ...get(browserTokenEditsAtom),
        [removed.edit.authoring?.identity?.conceptId ?? removed.level.id]:
          removed.edit,
      });
  },
);

function writeTransparentScales(
  get: Getter,
  set: Setter,
  scales: TransparentScale[],
) {
  assertEditing(get(editModeAtom), get(previewOverridesAtom));
  const document = { ...get(opacityDocumentAtom), transparentScales: scales };
  if (!isOpacityDocument(document))
    throw new Error("This transparent color scale is not valid.");
  set(opacityDocumentAtom, document);
}

/** Adds a static scale named with the first Color family term no other scale uses. */
export const addTransparentScaleAtom = atom(null, (get, set) => {
  const registry = get(taxonomyDocumentAtom);
  const family = registry.categories.find(
    (category) => category.key === "colorFamily",
  );
  if (!family) throw new Error("The Registry has no Color family category.");
  const scales = get(opacityDocumentAtom).transparentScales ?? [];
  const used = new Set(
    scales.filter((scale) => scale.static).map((scale) => scale.nameRef.termId),
  );
  const term =
    registry.terms.find(
      (item) => item.categoryId === family.id && !used.has(item.id),
    ) ?? registry.terms.find((item) => item.categoryId === family.id);
  if (!term) throw new Error("The Color family category has no terms.");
  const scale: TransparentScale = {
    id: crypto.randomUUID(),
    nameRef: { categoryId: family.id, termId: term.id },
    static: true,
    keyColor: { value: "rgb(0, 0, 0)" },
  };
  writeTransparentScales(get, set, [...scales, scale]);
  return scale.id;
});
export const updateTransparentScaleAtom = atom(
  null,
  (
    get,
    set,
    input: { id: string } & Partial<
      Pick<TransparentScale, "nameRef" | "static" | "keyColor">
    >,
  ) => {
    const scales = get(opacityDocumentAtom).transparentScales ?? [];
    if (!scales.some((scale) => scale.id === input.id))
      throw new Error("This transparent color scale is no longer available.");
    const { id, ...changes } = input;
    writeTransparentScales(
      get,
      set,
      scales.map((scale) =>
        scale.id === id ? { ...scale, ...changes } : scale,
      ),
    );
  },
);
export const removeTransparentScaleAtom = atom(null, (get, set, id: string) => {
  const scales = get(opacityDocumentAtom).transparentScales ?? [];
  const index = scales.findIndex((scale) => scale.id === id);
  if (index < 0)
    throw new Error("This transparent color scale is no longer available.");
  writeTransparentScales(
    get,
    set,
    scales.filter((scale) => scale.id !== id),
  );
  return { scale: scales[index], index };
});
export const restoreTransparentScaleAtom = atom(
  null,
  (get, set, removed: { scale: TransparentScale; index: number }) => {
    const scales = [...(get(opacityDocumentAtom).transparentScales ?? [])];
    if (scales.some((scale) => scale.id === removed.scale.id))
      throw new Error(
        "This transparent color scale has already been restored.",
      );
    scales.splice(Math.min(removed.index, scales.length), 0, removed.scale);
    writeTransparentScales(get, set, scales);
  },
);
