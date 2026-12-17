// Copyright 2026 Adobe. All rights reserved.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { resolveCanonicalPath } from "../scripts/hub-search-feed.mjs";
import { APP_BASE_PATH, formatLocation } from "./router.ts";
import type { ColorScheme } from "./types.ts";

export type TokenView = "list" | "ramps" | "scale" | "type" | "graph";

export interface TokenFilter {
  query?: string;
  job?: string;
  kind?: string;
  tier?: string;
  component?: string;
  includePrivate?: boolean;
  deprecated?: boolean;
}

export interface DrawConfig {
  size?: string;
  scale?: "desktop" | "mobile";
  state?: string;
  options?: Record<string, string | boolean | number>;
}

export type AiInstall = "mcp" | "plugin" | "skill";
export type PlatformsView = "alignment" | "releases";
export type SpecView = "chapters" | "rules" | "schemas";

export const COMPONENT_SECTIONS = [
  "drawing",
  "options",
  "accessibility",
  "guidelines",
] as const;
export type ComponentSection = (typeof COMPONENT_SECTIONS)[number];

export type SiteSheet =
  | "home"
  | "component"
  | "tokens"
  | "ai"
  | "vocab"
  | "platforms"
  | "guides"
  | "spec";

export type SpecSeverity = "error" | "warning" | "info";

type QbRoute =
  | { scene: "home" }
  | { scene: "vocab"; file?: string; term?: string }
  | { scene: "platforms"; view?: PlatformsView; release?: string }
  | { scene: "guides"; collection?: "articles" | "guides"; guide?: string }
  | {
      scene: "spec";
      view?: SpecView;
      chapter?: string;
      rule?: string;
      query?: string;
      severity?: SpecSeverity;
    }
  | {
      scene: "component";
      component?: string;
      part?: string;
      query?: string;
      guideline?: number;
      archived?: boolean;
      section?: ComponentSection;
      draw?: DrawConfig;
    }
  | { scene: "tokens"; token?: string; view?: TokenView; filter?: TokenFilter }
  | { scene: "ai"; client?: string; install?: AiInstall };

export type SiteLocation = QbRoute & { colorScheme?: ColorScheme };

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const RULE = /^(?:SPEC|MANIFEST)-\d{3}$/;
const PREFIX: Record<SiteSheet, string> = {
  home: "home",
  component: "c",
  tokens: "t",
  ai: "ai",
  vocab: "v",
  platforms: "p",
  guides: "g",
  spec: "s",
};
const HOME_SHEETS = [
  "vocab",
  "platforms",
  "guides",
  "spec",
] as const satisfies readonly SiteSheet[];

const isView = (value: string | null): value is TokenView =>
  value === "list" ||
  value === "ramps" ||
  value === "scale" ||
  value === "type" ||
  value === "graph";

const isComponentSection = (value: string | null): value is ComponentSection =>
  Boolean(value && (COMPONENT_SECTIONS as readonly string[]).includes(value));

// Drops empty fields so a parsed location compares equal to the one that was formatted.
function compact<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, v]) =>
        v !== undefined &&
        v !== "" &&
        !(typeof v === "object" && v !== null && Object.keys(v).length === 0),
    ),
  ) as T;
}

// Anything unreadable falls back to the scene's default, so an old or hand-edited link never breaks.
export function parseDetail(
  scene: SiteSheet,
  detail: string | undefined,
): SiteLocation {
  const fallback = { scene } as SiteLocation;
  if (!detail) return fallback;
  const [pathPart, query = ""] = detail.split("?");
  const [prefix, ...path] = pathPart.split("/");
  const params = new URLSearchParams(query);
  const segments = path.filter(Boolean);
  if (scene === "home") {
    const sheet = HOME_SHEETS.find((id) => PREFIX[id] === prefix);
    if (sheet) return parseHomeSheet(sheet, segments, params);
  }
  if (prefix !== PREFIX[scene]) return fallback;
  if (segments.some((s) => !SLUG.test(s))) return fallback;
  if (scene === "component") {
    const options: Record<string, string | boolean | number> = {};
    for (const [key, value] of params) {
      if (key.startsWith("o.")) {
        options[key.slice(2)] =
          value === "true"
            ? true
            : value === "false"
              ? false
              : /^-?\d+(?:\.\d+)?$/.test(value)
                ? Number(value)
                : value;
      }
    }
    const guideline = Number(params.get("g"));
    const scale = params.get("scale");
    const section = params.get("sec");
    return compact({
      scene,
      component: segments[0],
      part: segments[1],
      query: params.get("q") ?? undefined,
      guideline:
        params.has("g") && Number.isInteger(guideline) ? guideline : undefined,
      archived: params.get("arch") === "1" ? true : undefined,
      section: isComponentSection(section) ? section : undefined,
      draw: compact({
        size: params.get("size") ?? undefined,
        scale: scale === "desktop" || scale === "mobile" ? scale : undefined,
        state: params.get("state") ?? undefined,
        options: Object.keys(options).length ? options : undefined,
      }),
    }) as SiteLocation;
  }
  if (scene === "tokens") {
    const view = params.get("view");
    return compact({
      scene,
      token: segments[0],
      view: isView(view) ? view : undefined,
      filter: compact({
        query: params.get("q") ?? undefined,
        job: params.get("job") ?? undefined,
        kind: params.get("kind") ?? undefined,
        tier: params.get("tier") ?? undefined,
        component: params.get("comp") ?? undefined,
        includePrivate: params.get("priv") === "1" ? true : undefined,
        deprecated: params.get("dep") === "1" ? true : undefined,
      }),
    }) as SiteLocation;
  }
  if (scene === "ai") {
    const install = params.get("install");
    return compact({
      scene,
      client: segments[0],
      install:
        install === "plugin" || install === "skill" ? install : undefined,
    }) as SiteLocation;
  }
  return fallback;
}

function parseHomeSheet(
  sheet: (typeof HOME_SHEETS)[number],
  segments: string[],
  params: URLSearchParams,
): SiteLocation {
  if (sheet === "spec") {
    const [first, second] = segments;
    const rawSev = params.get("sev");
    const severity: SpecSeverity | undefined =
      rawSev === "error" || rawSev === "warning" || rawSev === "info"
        ? rawSev
        : undefined;
    const rawCh = params.get("ch");
    const ruleChapter = rawCh && SLUG.test(rawCh) ? rawCh : undefined;
    if (first === "rules" && second && RULE.test(second))
      return { scene: "spec", view: "rules", rule: second };
    if (first === "rules") {
      return compact({
        scene: "spec",
        view: "rules",
        query: params.get("q") ?? undefined,
        severity,
        chapter: ruleChapter,
      }) as SiteLocation;
    }
    if (first === "schemas")
      return compact({
        scene: "spec",
        view: "schemas",
        query: params.get("q") ?? undefined,
      }) as SiteLocation;
    return compact({
      scene: "spec",
      chapter: first && SLUG.test(first) ? first : undefined,
    }) as SiteLocation;
  }
  if (segments.some((s) => !SLUG.test(s))) return { scene: sheet };
  if (sheet === "vocab")
    return compact({
      scene: "vocab",
      file: segments[0],
      term: segments[1],
    }) as SiteLocation;
  if (sheet === "guides")
    return compact({ scene: "guides", guide: segments[0] }) as SiteLocation;
  const release = params.get("r");
  return compact({
    scene: "platforms",
    view: params.get("view") === "releases" ? "releases" : undefined,
    release: release && /^[\w.@/+-]+$/.test(release) ? release : undefined,
  }) as SiteLocation;
}

export type Navigate = (
  to: SiteLocation,
  options?: { replace?: boolean },
) => void;

export function parseLegacyHash(hash: string): SiteLocation | null {
  const raw = hash.replace(/^#/, "");
  const params = new URLSearchParams(raw);
  if (!params.has("scene") && !params.has("view")) {
    return null;
  }

  const rawScene = params.get("scene");
  const scene: SiteSheet =
    rawScene === "component" || rawScene === "tokens" || rawScene === "ai"
      ? rawScene
      : "home";
  const location = parseDetail(scene, params.get("d") ?? undefined);
  const scheme = params.get("scheme");
  return scheme === "light" || scheme === "dark"
    ? { ...location, colorScheme: scheme }
    : location;
}

export function parseLocation(url: URL): SiteLocation {
  const legacy = parseLegacyHash(url.hash);
  if (legacy) return legacy;

  const canonical = resolveCanonicalPath(url.pathname, url.hash, url.search);
  return canonical ? (canonical as SiteLocation) : { scene: "home" };
}

export function restoreCanonicalLocation(
  basePath = APP_BASE_PATH,
): SiteLocation {
  const current = new URL(window.location.href);
  const location = parseLocation(current);
  const legacyHash = parseLegacyHash(current.hash) !== null;
  const canonical = formatLocation(location, basePath);
  const hash = legacyHash ? "" : current.hash;
  const next = `${canonical}${hash}`;
  const currentPath = `${current.pathname}${current.search}${current.hash}`;
  if (next !== currentPath) {
    window.history.replaceState(window.history.state, "", next);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  return location;
}

const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
  };
};

const getSnapshot = () =>
  `${window.location.pathname}\0${window.location.search}\0${window.location.hash}`;

export function useSiteLocation() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const location = useMemo(
    () => parseLocation(new URL(window.location.href)),
    [snapshot],
  );
  useEffect(() => {
    restoreCanonicalLocation(import.meta.env.BASE_URL);
  }, []);
  const navigate = useCallback<Navigate>((to, options) => {
    const current = parseLocation(new URL(window.location.href));
    const next = {
      ...to,
      colorScheme: to.colorScheme ?? current.colorScheme,
    } as SiteLocation;
    const href = formatLocation(next, import.meta.env.BASE_URL);
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (href === currentHref) return;
    if (options?.replace) {
      window.history.replaceState(window.history.state, "", href);
    } else {
      window.history.pushState(window.history.state, "", href);
    }
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, []);
  return [location, navigate] as const;
}
