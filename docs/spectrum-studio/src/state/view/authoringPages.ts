// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";

export const foundationDetailOpenAtom = atom(false);
export const structureDetailOpenAtom = atom(false);
export const componentDetailOpenAtom = atom(false);
export const selectedStyleTypeAtom = atom<string | null>(null);
