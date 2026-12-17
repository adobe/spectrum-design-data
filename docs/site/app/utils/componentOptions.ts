// Copyright 2026 Adobe. All rights reserved.
// Pure: which controls a component's sheet shows, and the engine request a choice of them makes.
import type { SceneRequest } from "../engine/loadEngine.ts";
import type {
  ComponentInfo,
  Constraint,
  OptionSpec,
  TokenEntry,
  UsageIndex,
} from "../types.ts";
import { COMPONENT_FIXTURES } from "./componentFixtures.ts";

export type OptionValue = string | boolean | number;

export interface DrawState {
  size: string;
  scale: "desktop" | "mobile";
  state: string;
  options: Record<string, OptionValue>;
}

export interface OptionControl {
  key: string;
  label: string;
  values: OptionValue[];
}

// Size is its own control and disabled is a state, so neither repeats under options.
const OWN_CONTROLS = new Set(["size", "isDisabled"]);
const VALUE_PRESETS: readonly number[] = [0, 25, 60, 100];

export function sizesOf(c: ComponentInfo): string[] {
  return Object.entries(c.sizeScale ?? {})
    .sort((a, b) => a[1] - b[1])
    .map(([key]) => key);
}

export const statesOf = (c: ComponentInfo) => [
  ...new Set(["default", ...c.states]),
];

// Words from an option key: isLabelHidden becomes "Label hidden".
export function optionLabel(key: string) {
  const words = key
    .replace(/^is(?=[A-Z])/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const stateLabel = (state: string) => {
  const words = state.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const sizeLabel = (size: string) =>
  /^[a-z]+$/.test(size) ? size.toUpperCase() : size;

// Only options the recipe reads change the drawing, so only those become controls.
export function optionControls(c: ComponentInfo): OptionControl[] {
  if (!c.hasVisual) return [];
  const defaults = c.optionDefaults ?? {};
  const hidden = new Set(c.notVisual ?? []);
  return Object.entries(c.options)
    .filter(([key]) => !OWN_CONTROLS.has(key) && !hidden.has(key))
    .flatMap(([key, spec]): OptionControl[] => {
      if (key in defaults) {
        if (spec.values?.length)
          return [
            {
              key,
              label: optionLabel(key),
              values: spec.values.map((v) => v.value),
            },
          ];
        if (spec.type === "boolean")
          return [{ key, label: optionLabel(key), values: [false, true] }];
      }
      if (key === "value" && spec.type === "number")
        return [{ key, label: optionLabel(key), values: [...VALUE_PRESETS] }];
      return [];
    });
}

export function nonVisualOptions(c: ComponentInfo): [string, OptionSpec][] {
  const shown = new Set(optionControls(c).map((control) => control.key));
  return Object.entries(c.options).filter(
    ([key]) => !shown.has(key) && (!c.hasVisual || !OWN_CONTROLS.has(key)),
  );
}

export function defaultDraw(c: ComponentInfo): DrawState {
  const sizes = sizesOf(c);
  const preferred = String(c.optionDefaults?.size ?? "");
  return {
    size: sizes.includes(preferred)
      ? preferred
      : (sizes[Math.floor((sizes.length - 1) / 2)] ?? "m"),
    scale: "desktop",
    state: "default",
    options: {},
  };
}

// The option values the engine sees: recipe defaults, then the sheet's choices, without notVisual keys.
export function effectiveOptions(
  c: ComponentInfo,
  draw: DrawState,
): Record<string, OptionValue> {
  const hidden = new Set(c.notVisual ?? []);
  const defaults = Object.fromEntries(
    Object.entries(c.optionDefaults ?? {}).filter(
      ([key]) => key !== "size" && !hidden.has(key),
    ),
  );
  const chosen = Object.fromEntries(
    Object.entries(draw.options).filter(([key]) => !hidden.has(key)),
  );
  return {
    ...defaults,
    ...chosen,
    ...(draw.state === "disabled" ? { isDisabled: true } : {}),
  };
}

function isPresent(value: unknown): boolean {
  return (
    value !== undefined && value !== null && value !== false && value !== ""
  );
}

function matches(expected: unknown, actual: unknown): boolean {
  if (Array.isArray(expected)) return expected.includes(actual);
  if (expected !== null && typeof expected === "object") {
    const rule = expected as Record<string, unknown>;
    if (typeof rule.present === "boolean")
      return isPresent(actual) === rule.present;
    if ("not" in rule) return !matches(rule.not, actual);
    return true;
  }
  return expected === actual;
}

export function constraintsFor(
  c: ComponentInfo,
  options: Record<string, unknown>,
) {
  return (c.constraints ?? [])
    .filter((rule: Constraint) =>
      Object.entries(rule.when).every(([key, value]) =>
        matches(value, options[key]),
      ),
    )
    .map((rule) => ({
      rule,
      broken: Object.entries(rule.require).some(
        ([key, allowed]) => !matches(allowed, options[key]),
      ),
    }));
}

// A value is offered only if choosing it breaks no error-level constraint.
export function isAllowed(
  c: ComponentInfo,
  draw: DrawState,
  key: string,
  value: OptionValue,
) {
  const options = effectiveOptions(c, {
    ...draw,
    options: { ...draw.options, [key]: value },
  });
  return !constraintsFor(c, options).some(
    ({ rule, broken }) => broken && rule.severity === "error",
  );
}

// Changing one option can strand another (outline with a variant that has none). This drops the
// stranded choices back to their defaults, newest last, and never the option just chosen.
export function repair(
  c: ComponentInfo,
  draw: DrawState,
  keep?: string,
): DrawState {
  let next = draw;
  const keys = Object.keys(draw.options)
    .filter((key) => key !== keep)
    .reverse();
  for (const key of keys) {
    const others = Object.fromEntries(
      Object.entries(next.options).filter(([k]) => k !== key),
    );
    if (!isAllowed(c, { ...next, options: others }, key, next.options[key]))
      next = { ...next, options: others };
  }
  return next;
}

export function sceneRequest(
  c: ComponentInfo,
  draw: DrawState,
  colorScheme: "light" | "dark",
): SceneRequest {
  const fixture = COMPONENT_FIXTURES[c.name];
  const options: Record<string, unknown> = {
    ...(fixture?.options ?? {}),
    ...effectiveOptions(c, draw),
  };
  const icon = fixture?.icon?.(options);
  return {
    component: c.name,
    size: draw.size,
    colorScheme,
    scale: draw.scale,
    states:
      draw.state === "default" || draw.state === "disabled" ? [] : [draw.state],
    options,
    label: "Label",
    ...(fixture?.slots ? { slots: fixture.slots } : {}),
    ...(icon !== undefined ? { icon } : {}),
  };
}

export interface UndrawnSpecRow {
  part?: string;
  context: string;
  options?: string;
  token: string;
  value: string;
  swatch?: string;
  hasScale: boolean;
}

export function undrawnRows(
  name: string,
  usage: UsageIndex,
  tokens: TokenEntry[],
  colorScheme: "light" | "dark" = "light",
  scale: "desktop" | "mobile" = "desktop",
): UndrawnSpecRow[] {
  const byToken = new Map(tokens.map((t) => [t.name, t]));
  return Object.entries(usage)
    .flatMap(([token, entry]) =>
      entry.usedBy
        .filter((use) => use.component === name)
        .map((use) => {
          const t = byToken.get(token);
          const mode =
            t?.modes[colorScheme] ??
            t?.modes.light ??
            t?.modes[scale] ??
            t?.modes.desktop ??
            t?.modes.any;
          return {
            part: use.part,
            context: use.context,
            options: use.options
              ? Object.entries(use.options)
                  .map(([k, v]) => `${k} ${v}`)
                  .join(", ")
              : undefined,
            token,
            value: mode?.hex ?? mode?.value ?? "",
            swatch: mode?.hex ? mode.value : undefined,
            hasScale: Boolean(t?.modes.desktop || t?.modes.mobile),
          };
        }),
    )
    .sort(
      (a, b) =>
        (a.part ?? "").localeCompare(b.part ?? "") ||
        a.context.localeCompare(b.context),
    );
}
