// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import type { ScaleTypeKind } from "../../features/scales/scaleType";
import {
  LOCAL_RULES_TAB,
  rulePresentation,
  type RulePage,
  type RuleSection,
} from "../../features/logic/rulePresentation";
import type { RuleType } from "../../features/logic/model";
import { activePageAtom } from "./navigation";

/** Scale type open in the focused editor on the Formulas page; null shows the library. */
export const editingScaleTypeIdAtom = atom<string | null>(null);

/** Sentinel for the focused editor when creating a scale type that is not in the library yet. */
export const NEW_SCALE_TYPE_ID = "__new__";

/** Formula type chosen from the Add formula menu, used when the focused editor opens a new formula. */
export const newScaleTypeKindAtom = atom<ScaleTypeKind>("geometric");

export type FormulasTab = "progressions" | "interpolations";
export type RulesTab =
  | Extract<RuleSection, { page: "rules" }>["type"]
  | (typeof LOCAL_RULES_TAB)["type"];
export type FormattingTab = Extract<
  RuleSection,
  { page: "formatting" }
>["type"];

export const formulasTabAtom = atom<FormulasTab>("progressions");
export const rulesTabAtom = atom<RulesTab>("generator");
export const formattingTabAtom = atom<FormattingTab>("rounding");

/** Opens the page and tab that show a rule type. */
export const showRuleTypeAtom = atom(
  null,
  (_get, set, type: RuleType): RulePage => {
    const section = rulePresentation(type);
    if (section.page === "rules") set(rulesTabAtom, section.type);
    else set(formattingTabAtom, section.type);
    set(activePageAtom, section.page);
    return section.page;
  },
);
