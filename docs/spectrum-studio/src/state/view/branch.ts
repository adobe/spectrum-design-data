// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";

/** FPO: placeholder names until edit sessions are backed by real branches. */
export const PLACEHOLDER_BRANCHES = [
  "main",
  "color-refresh",
  "typography-scale-update",
  "spacing-cleanup",
] as const;

/** The branch shown while editing; switching it changes only this label. */
export const branchNameAtom = atom<string>(PLACEHOLDER_BRANCHES[0]);
