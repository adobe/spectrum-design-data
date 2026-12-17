// Copyright 2026 Adobe. All rights reserved.
// Pure helpers shared by Quiet blueprint overlays and tested directly in Node.
import type { SiteLocation, TokenFilter } from "../location.ts";
import type { ComponentInfo, TokenEntry, UsageIndex } from "../types.ts";
import {
  defaultDraw,
  repair,
  sizesOf,
  statesOf,
  type DrawState,
  type OptionValue,
} from "../utils/componentOptions.ts";

export function buildPreviewDraw(
  component: ComponentInfo,
  drawOptions?: Record<string, OptionValue>,
): DrawState {
  const base = defaultDraw(component);
  if (!drawOptions) return base;

  const validSizes = sizesOf(component);
  const validStates = statesOf(component);
  let size = base.size;
  let scale: "desktop" | "mobile" = base.scale;
  let state = base.state;
  const options: Record<string, OptionValue> = {};

  for (const [key, value] of Object.entries(drawOptions)) {
    if (
      key === "size" &&
      typeof value === "string" &&
      validSizes.includes(value)
    ) {
      size = value;
    } else if (key === "scale" && (value === "desktop" || value === "mobile")) {
      scale = value;
    } else if (
      key === "state" &&
      typeof value === "string" &&
      validStates.includes(value)
    ) {
      state = value;
    } else if (key === "isDisabled" && value === true) {
      state = "disabled";
    } else {
      options[key] = value;
    }
  }

  return repair(component, { size, scale, state, options });
}

export interface TokenBindingMatch {
  part?: string;
  context: string;
  options?: string;
  value: string;
  swatch?: string;
  tokenName: string;
  via?: string;
}

export function tokenBindingsForComponent(
  usage: UsageIndex,
  tokens: readonly TokenEntry[],
  tokenName: string,
  componentName: string,
  colorScheme: "light" | "dark",
  scale: "desktop" | "mobile" = "desktop",
): TokenBindingMatch[] {
  const byName = new Map(tokens.map((t) => [t.name, t]));
  const valueFor = (name: string) => {
    const token = byName.get(name);
    const mode =
      token?.modes[colorScheme] ??
      token?.modes.light ??
      token?.modes[scale] ??
      token?.modes.desktop ??
      token?.modes.any;
    return {
      value: mode?.hex ?? mode?.value ?? "",
      swatch: mode?.hex ? mode.value : undefined,
    };
  };

  const out: TokenBindingMatch[] = [];
  const direct = usage[tokenName];
  if (direct) {
    const { value, swatch } = valueFor(tokenName);
    for (const use of direct.usedBy) {
      if (use.component !== componentName) continue;
      out.push({
        part: use.part,
        context: use.context,
        options: use.options
          ? Object.entries(use.options)
              .map(([k, v]) => `${k} ${v}`)
              .join(", ")
          : undefined,
        value,
        swatch,
        tokenName,
      });
    }
  }

  // Walk referencing aliases (up to 8 hops) so components reached through aliases still show their
  // resolved bindings and highlight the alias token on the blueprint drawing.
  const seen = new Set<string>([tokenName]);
  let frontier = usage[tokenName]?.referencedBy ?? [];
  for (let depth = 0; depth < 8 && frontier.length > 0; depth++) {
    const next: string[] = [];
    for (const alias of frontier) {
      if (seen.has(alias)) continue;
      seen.add(alias);
      const entry = usage[alias];
      if (!entry) continue;
      const { value, swatch } = valueFor(alias);
      for (const use of entry.usedBy) {
        if (use.component !== componentName) continue;
        out.push({
          part: use.part,
          context: use.context,
          options: use.options
            ? Object.entries(use.options)
                .map(([k, v]) => `${k} ${v}`)
                .join(", ")
            : undefined,
          value,
          swatch,
          tokenName: alias,
          via: alias,
        });
      }
      for (const ref of entry.referencedBy) next.push(ref);
    }
    frontier = next;
  }

  return out.sort(
    (a, b) =>
      Number(Boolean(a.via)) - Number(Boolean(b.via)) ||
      (a.part ?? "").localeCompare(b.part ?? "") ||
      a.context.localeCompare(b.context) ||
      (a.via ?? "").localeCompare(b.via ?? ""),
  );
}

export function tokenUsageCounts(
  usage: UsageIndex | null,
  tokenName: string,
): { components: number; tokens: number } {
  const entry = usage?.[tokenName];
  if (!entry) return { components: 0, tokens: 0 };
  const components = new Set(entry.usedBy.map((u) => u.component)).size;
  return { components, tokens: entry.referencedBy.length };
}

export function tokenOpenLocation(
  token: TokenEntry,
): Extract<SiteLocation, { scene: "tokens" }> {
  const filter: TokenFilter = {};
  if (token.deprecated) filter.deprecated = true;
  if (token.private) filter.includePrivate = true;
  return {
    scene: "tokens",
    token: token.name,
    ...(Object.keys(filter).length > 0 ? { filter } : {}),
  };
}

export function formatCount(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
