// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";

export const NEW_PRESET_ID = "__new_preset__";
export const editingPresetIdAtom = atom<string | null>(null);
