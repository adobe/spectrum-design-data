// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import { colorSystemDocumentAtom } from "../color-system/state";
import { elevationDocumentAtom } from "../elevation/state";
import { modeSetsAtom } from "../modes/documentState";
import { opacityDocumentAtom } from "../opacity/state";
import { browserTokenEditsAtom } from "./browserEdits";
import type { ManualModeSource } from "./manualModeSets";

/** The working data that decides which mode sets a manual token varies by. */
export const manualModeSourceAtom = atom(
  (get): ManualModeSource => ({
    modeSets: get(modeSetsAtom),
    colorSystem: get(colorSystemDocumentAtom),
    opacity: get(opacityDocumentAtom),
    elevation: get(elevationDocumentAtom),
    browserTokenEdits: get(browserTokenEditsAtom),
  }),
);
