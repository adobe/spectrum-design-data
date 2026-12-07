// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import { persistedAtom } from "../../state/persist";
import { PRESETS_DEFAULTS, type PresetsDocument } from "./presets";

// The authoring envelope owns persistence for this system-level source.
export const presetsDocumentAtom = atom<PresetsDocument>(
  structuredClone(PRESETS_DEFAULTS),
);

/** Preview-only choice. Never changes authored defaults. */
export const activePresetIdAtom = persistedAtom<string | null>({
  key: "presets/active",
  schemaVersion: 1,
  initialize: () => null,
  validate: (value): value is string | null =>
    value === null || typeof value === "string",
});
