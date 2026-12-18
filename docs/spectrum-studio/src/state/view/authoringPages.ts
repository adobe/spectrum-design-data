// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import type { RuleType } from "../../features/logic/model";
import {
  COLOR_ROLES_TYPE_ID,
  type AppearanceTabId,
} from "../../features/authoringPages";

export const foundationDetailOpenAtom = atom(false);
export const structureDetailOpenAtom = atom(false);
export const componentDetailOpenAtom = atom(false);
export const selectedStyleTypeAtom = atom<string | null>(null);
/** The Appearance page's open tab. */
export const appearanceTabAtom = atom<AppearanceTabId>(COLOR_ROLES_TYPE_ID);
/** An existing rule, or a new rule of one type. */
export type RuleDetail =
  | { kind: "edit"; id: string }
  | { kind: "new"; type: RuleType };
/** The rule open on the Rules page's detail page. */
export const ruleDetailAtom = atom<RuleDetail | null>(null);
