// Copyright 2026 Adobe. All rights reserved.
// Pure evaluator for upstream component behavior contracts (packages/design-data/behaviors/*.json).
import type { Behavior, ComponentInfo } from "../types.ts";
import {
  optionControls,
  repair,
  statesOf,
  type DrawState,
  type OptionValue,
} from "./componentOptions.ts";

export type BehaviorState = Record<string, boolean | string>;

const BOOLEAN_FLAG = /^is[A-Z]/;

export function initialBehaviorState(behavior: Behavior): BehaviorState {
  const state: BehaviorState = {};
  for (const key of behavior.state ?? []) {
    if (BOOLEAN_FLAG.test(key)) {
      state[key] = false;
    } else if (key === "orientation") {
      state[key] = "horizontal";
    } else if (key === "direction") {
      state[key] = "ltr";
    } else {
      const facet = Object.values(behavior.facets ?? {}).find(
        (f) => f.from === key,
      );
      const firstVal = facet ? Object.values(facet.values ?? {})[0] : undefined;
      state[key] =
        typeof firstVal === "boolean" || typeof firstVal === "string"
          ? firstVal
          : false;
    }
  }
  return state;
}

// Built-in inherited facets from base behaviors (interactive, press, toggle) when a state flag exists.
const INHERITED_FLAG_FACETS: readonly [string, string][] = [
  ["disabled", "isDisabled"],
  ["readOnly", "isReadOnly"],
  ["pending", "isPending"],
  ["selected", "isSelected"],
  ["open", "isOpen"],
  ["invalid", "isInvalid"],
];

export function evaluateFacets(
  behavior: Behavior,
  state: BehaviorState,
): Record<string, string> {
  const out: Record<string, string> = {};

  for (const [facetName, flagKey] of INHERITED_FLAG_FACETS) {
    if (flagKey in state) {
      out[facetName] = String(Boolean(state[flagKey]));
    }
  }

  for (const [facetName, spec] of Object.entries(behavior.facets ?? {})) {
    const sources = Array.isArray(spec.from) ? spec.from : [spec.from];
    let matched: string | undefined;
    for (const [valueName, matcher] of Object.entries(spec.values ?? {})) {
      if (matcher !== null && typeof matcher === "object") {
        const entries = Object.entries(matcher as Record<string, unknown>);
        if (entries.every(([k, expected]) => state[k] === expected)) {
          matched = valueName;
          break;
        }
      } else if (sources.length === 1 && state[sources[0]] === matcher) {
        matched = valueName;
        break;
      }
    }
    const otherwise = (spec as { otherwise?: unknown }).otherwise;
    if (matched !== undefined) out[facetName] = matched;
    else if (typeof otherwise === "string") out[facetName] = otherwise;
  }

  return out;
}

export function evaluateGuard(
  guard: unknown,
  facets: Record<string, string>,
): boolean {
  if (!guard || typeof guard !== "object") return true;
  const g = guard as Record<string, unknown>;
  if (Array.isArray(g.all))
    return g.all.every((sub) => evaluateGuard(sub, facets));
  if (Array.isArray(g.any))
    return g.any.some((sub) => evaluateGuard(sub, facets));
  if ("not" in g) return !evaluateGuard(g.not, facets);
  if (typeof g.facet === "string") return facets[g.facet] === String(g.is);
  return true;
}

export interface TransitionStepResult {
  allowed: boolean;
  nextState: BehaviorState;
  emitted?: string;
}

export function applyTransition(
  behavior: Behavior,
  state: BehaviorState,
  transition: NonNullable<Behavior["transitions"]>[number],
): TransitionStepResult {
  const facets = evaluateFacets(behavior, state);
  if (!evaluateGuard(transition.guard, facets)) {
    return { allowed: false, nextState: state };
  }
  const nextState: BehaviorState = { ...state };
  const effect = transition.do;
  if (effect && typeof effect === "object") {
    for (const [verb, payload] of Object.entries(
      effect as Record<string, unknown>,
    )) {
      if (verb === "toggle" && typeof payload === "string") {
        nextState[payload] = !nextState[payload];
      } else if (verb === "choose" && typeof payload === "string") {
        nextState[payload] = true;
      } else if (verb === "set" && payload && typeof payload === "object") {
        for (const [k, v] of Object.entries(
          payload as Record<string, unknown>,
        )) {
          if (typeof v === "boolean" || typeof v === "string") nextState[k] = v;
        }
      }
    }
  }
  return { allowed: true, nextState, emitted: transition.emit };
}

// Maps behavior simulator state flags onto a component's DrawState so toggling flags or firing
// transitions updates the live blueprint drawing whenever matching visual controls exist.
export function applyBehaviorStateToDraw(
  component: ComponentInfo,
  currentDraw: DrawState,
  behaviorState: BehaviorState,
): { draw: DrawState; appliedKeys: string[] } {
  if (!component.hasVisual) return { draw: currentDraw, appliedKeys: [] };

  const controls = new Map(
    optionControls(component).map((c) => [c.key, c.values]),
  );
  const validStates = statesOf(component);
  const appliedKeys: string[] = [];
  let nextState = currentDraw.state;
  const nextOptions: Record<string, OptionValue> = { ...currentDraw.options };

  if ("isDisabled" in behaviorState) {
    const disabledInStates = validStates.includes("disabled");
    const disabledInDefaults = Boolean(
      component.optionDefaults && "isDisabled" in component.optionDefaults,
    );
    if (disabledInStates) {
      if (behaviorState.isDisabled === true) {
        nextState = "disabled";
        appliedKeys.push("isDisabled");
      } else if (nextState === "disabled") {
        nextState = "default";
        appliedKeys.push("isDisabled");
      }
    } else if (disabledInDefaults) {
      appliedKeys.push("isDisabled");
      if (behaviorState.isDisabled === true) nextOptions.isDisabled = true;
      else delete nextOptions.isDisabled;
    }
  }

  for (const [key, value] of Object.entries(behaviorState)) {
    if (key === "isDisabled") continue;
    const allowedValues = controls.get(key);
    if (!allowedValues || !allowedValues.includes(value)) continue;
    appliedKeys.push(key);
    if (component.optionDefaults?.[key] === value) {
      delete nextOptions[key];
    } else {
      nextOptions[key] = value;
    }
  }

  if (appliedKeys.length === 0) return { draw: currentDraw, appliedKeys: [] };
  const repaired = repair(component, {
    ...currentDraw,
    state: nextState,
    options: nextOptions,
  });
  return { draw: repaired, appliedKeys };
}

export function behaviorHasVisualSync(
  component: ComponentInfo,
  behavior: Behavior,
): boolean {
  if (!component.hasVisual) return false;
  const controls = new Set(optionControls(component).map((c) => c.key));
  const validStates = statesOf(component);
  const hasDisabled =
    validStates.includes("disabled") ||
    Boolean(
      component.optionDefaults && "isDisabled" in component.optionDefaults,
    );
  return (behavior.state ?? []).some(
    (key) => (key === "isDisabled" && hasDisabled) || controls.has(key),
  );
}
