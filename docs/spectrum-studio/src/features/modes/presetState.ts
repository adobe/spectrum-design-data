// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import { workingTshirtArtifactsAtom } from "../design-data/tshirtState";
import { structuresDocumentAtom } from "../structures/documentState";
import { SIZE_TERM_IDS } from "../taxonomy/variantVocabulary";
import { COMPONENT_SIZES } from "../foundations/componentSizes";
import { modeSetsAtom } from "./documentState";
import { modeSelectionAtom, previewModeSets } from "./selection";
import { primitiveReferencesAtom } from "../tokens/primitiveReferenceState";
import { rulesAtom } from "../logic/library";
import { textStyleSourceAtom } from "../styles/state";
import { resolveCompositionResult } from "../structures/composition";
import {
  compositionFontSize,
  DEFAULT_PRESET,
  DEFAULT_PRESET_ID,
  NEUTRAL_SIZING,
  presetDiagnostics,
  presetModeSelection,
  type Preset,
  presetSizing,
  sizeSteps,
  supportedModes,
} from "./presets";
import { activePresetIdAtom, presetsDocumentAtom } from "./presetDocumentState";

export const SIZE_OPTIONS = COMPONENT_SIZES.filter((size) =>
  ["s", "m", "l"].includes(size.id),
).map((size) => ({
  id: SIZE_TERM_IDS[size.id],
  key: size.id,
  label: size.label,
}));

export const activePresetAtom = atom((get) => {
  const id = get(activePresetIdAtom);
  return id
    ? get(presetsDocumentAtom).presets.find((preset) => preset.id === id)
    : undefined;
});

export const presetSizeReferenceAtom = atom((get) => {
  const id = get(presetsDocumentAtom).sizeReferenceStructureId;
  return id
    ? get(structuresDocumentAtom).structures.find(
        (structure) => structure.conceptId === id,
      )
    : undefined;
});

/** Resolved text font size per size term id, via the shared composition resolver. */
const presetFontSizesAtom = atom((get) => {
  const structure = get(presetSizeReferenceAtom);
  if (!structure) return {};
  const catalog = get(structuresDocumentAtom).structures;
  const references = get(primitiveReferencesAtom);
  const rules = get(rulesAtom);
  const textStyles = get(textStyleSourceAtom);
  return Object.fromEntries(
    SIZE_OPTIONS.map((size) => {
      const result = resolveCompositionResult(
        structure,
        catalog,
        references,
        rules,
        undefined,
        {},
        size.key,
        undefined,
        {},
        {},
        1,
        {},
        textStyles,
      );
      return [
        size.id,
        result.status === "ready"
          ? compositionFontSize(result.value)
          : undefined,
      ];
    }),
  );
});

export const presetSizeStepsAtom = atom((get) => {
  const structure = get(presetSizeReferenceAtom);
  if (!structure) return [];
  const artifacts = get(workingTshirtArtifactsAtom);
  return sizeSteps(
    structure,
    artifacts.status === "ready" ? artifacts.bundle.semantics : [],
    SIZE_OPTIONS,
    get(presetFontSizesAtom),
  );
});

/** Preview multipliers for the active preset; Medium reads no t-shirt rows. */
export const activePresetSizingAtom = atom((get) => {
  const preset = get(activePresetAtom);
  if (!preset || preset.sizeTermId === SIZE_TERM_IDS.m)
    return { sizing: NEUTRAL_SIZING, diagnostics: [] };
  return presetSizing(get(presetSizeStepsAtom), preset.sizeTermId);
});

/** Mode sets shown in the preview: excluded, hidden and unsupported modes left out. */
export const presetVisibleModeSetsAtom = atom((get) => {
  const preset = get(activePresetAtom);
  return previewModeSets(get(modeSetsAtom))
    .map((set) =>
      preset ? { ...set, modes: supportedModes(preset, set) } : set,
    )
    .filter((set) => !preset || !preset.excludedModeSetIds.includes(set.id));
});

export const presetDiagnosticsAtom = atom((get) =>
  presetDiagnostics(
    get(presetsDocumentAtom),
    get(modeSetsAtom),
    SIZE_OPTIONS.map((size) => size.id),
  ),
);

export const setPresetSizeReferenceAtom = atom(
  null,
  (get, set, structureId: string | undefined) => {
    const { sizeReferenceStructureId: _previous, ...rest } =
      get(presetsDocumentAtom);
    set(
      presetsDocumentAtom,
      structureId ? { ...rest, sizeReferenceStructureId: structureId } : rest,
    );
  },
);

export const addPresetAtom = atom(null, (get, set, name: string) => {
  const document = get(presetsDocumentAtom);
  const ids = new Set(document.presets.map((preset) => preset.id));
  const slug =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "preset";
  let id = slug;
  for (let index = 2; ids.has(id); index++) id = `${slug}-${index}`;
  set(presetsDocumentAtom, {
    ...document,
    presets: [
      ...document.presets,
      { ...structuredClone(DEFAULT_PRESET), id, name: name.trim() || "Preset" },
    ],
  });
  return id;
});

export const updatePresetAtom = atom(
  null,
  (get, set, id: string, change: (preset: Preset) => Preset) => {
    const document = get(presetsDocumentAtom);
    set(presetsDocumentAtom, {
      ...document,
      presets: document.presets.map((preset) =>
        preset.id === id ? change(preset) : preset,
      ),
    });
  },
);

/** The built-in default preset cannot be removed. */
export const removePresetAtom = atom(null, (get, set, id: string) => {
  if (id === DEFAULT_PRESET_ID) return;
  const document = get(presetsDocumentAtom);
  set(presetsDocumentAtom, {
    ...document,
    presets: document.presets.filter((preset) => preset.id !== id),
  });
  if (get(activePresetIdAtom) === id) set(activePresetIdAtom, null);
});

/** Undo for a deleted preset: puts it back at its old position. */
export const restorePresetAtom = atom(
  null,
  (get, set, { preset, index }: { preset: Preset; index: number }) => {
    const document = get(presetsDocumentAtom);
    if (document.presets.some((item) => item.id === preset.id)) return;
    const presets = [...document.presets];
    presets.splice(Math.max(0, Math.min(index, presets.length)), 0, preset);
    set(presetsDocumentAtom, { ...document, presets });
  },
);

/** Switches the preview to a preset and applies its default modes. */
export const setActivePresetAtom = atom(null, (get, set, id: string | null) => {
  set(activePresetIdAtom, id);
  const preset = id
    ? get(presetsDocumentAtom).presets.find((item) => item.id === id)
    : undefined;
  if (preset)
    set(modeSelectionAtom, {
      ...get(modeSelectionAtom),
      ...presetModeSelection(preset, get(modeSetsAtom)),
    });
});
