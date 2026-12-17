// Copyright 2026 Adobe. All rights reserved.
// Canonical URL and legacy-path resolver shared by the router and search feeds.
import { CANONICAL_BASE_PATH } from "../site-config.mjs";

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const RULE = /^(?:SPEC|MANIFEST)-\d{3}$/;
const TOKEN_VIEWS = new Set(["ramps", "scale", "type", "graph"]);
const COMPONENT_SECTIONS = new Set([
  "drawing",
  "options",
  "accessibility",
  "guidelines",
]);
function compact(value) {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) =>
        item !== undefined &&
        item !== "" &&
        !(
          typeof item === "object" &&
          item !== null &&
          Object.keys(item).length === 0
        ),
    ),
  );
}

function optionValue(value) {
  if (value === "true") return true;
  if (value === "false") return false;
  return /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value;
}

function locationForPath(parts, hash, params) {
  const [section, first, second] = parts;

  if (section === "components") {
    if (first && !SLUG.test(first)) return null;
    const options = Object.fromEntries(
      [...params]
        .filter(([key]) => key.startsWith("o."))
        .map(([key, value]) => [key.slice(2), optionValue(value)]),
    );
    const guideline = Number(params.get("g"));
    const sectionValue = params.get("sec");
    const draw = compact({
      size: params.get("size") ?? undefined,
      scale:
        params.get("scale") === "desktop" || params.get("scale") === "mobile"
          ? params.get("scale")
          : undefined,
      state: params.get("state") ?? undefined,
      options: Object.keys(options).length ? options : undefined,
    });
    return compact({
      scene: "component",
      component: first,
      part: params.get("part") ?? second,
      query: params.get("q") ?? undefined,
      guideline:
        params.has("g") && Number.isInteger(guideline) ? guideline : undefined,
      archived: params.get("arch") === "1" ? true : undefined,
      section:
        sectionValue && COMPONENT_SECTIONS.has(sectionValue)
          ? sectionValue
          : undefined,
      draw: Object.keys(draw).length ? draw : undefined,
    });
  }

  if (section === "tokens") {
    const decodedHash = String(hash ?? "").replace(/^#/, "");
    let hashToken;
    try {
      hashToken = decodeURIComponent(decodedHash);
    } catch {
      hashToken = "";
    }
    const hashNamesToken = Boolean(hashToken && SLUG.test(hashToken));
    const pathView =
      !hashNamesToken && first && TOKEN_VIEWS.has(first) ? first : undefined;
    const token = hashNamesToken ? hashToken : pathView ? undefined : first;
    if (token && !SLUG.test(token)) return null;
    const viewParam = params.get("view");
    const view = TOKEN_VIEWS.has(viewParam) ? viewParam : pathView;
    const filter = compact({
      query: params.get("q") ?? undefined,
      job: params.get("job") ?? undefined,
      kind: params.get("kind") ?? undefined,
      tier: params.get("tier") ?? undefined,
      component: params.get("comp") ?? undefined,
      includePrivate: params.get("priv") === "1" ? true : undefined,
      deprecated: params.get("dep") === "1" ? true : undefined,
    });
    return compact({
      scene: "tokens",
      token,
      view: view ?? pathView,
      filter: Object.keys(filter).length ? filter : undefined,
    });
  }

  if (section === "registry" || section === "vocabulary") {
    if (first && !SLUG.test(first)) return null;
    if (second && !SLUG.test(second)) return null;
    return compact({ scene: "vocab", file: first, term: second });
  }

  if (section === "platform-alignment") return { scene: "platforms" };
  if (section === "release-timeline") {
    return compact({
      scene: "platforms",
      view: "releases",
      release: params.get("r") ?? undefined,
    });
  }

  if (section === "guides" || section === "articles") {
    if (first && !SLUG.test(first)) return null;
    return compact({
      scene: "guides",
      collection: section === "articles" ? "articles" : undefined,
      guide: first,
    });
  }

  if (section === "tools") return { scene: "guides" };
  if (section === "s2-tokens-viewer") {
    const token = String(hash ?? "").replace(/^#/, "");
    return token && SLUG.test(token)
      ? { scene: "tokens", token }
      : { scene: "tokens" };
  }
  if (section === "s2-visualizer") {
    return { scene: "tokens", view: "graph" };
  }

  if (section === "ai") {
    if (first && !SLUG.test(first)) return null;
    if (first === "skill") {
      return { scene: "ai", install: "skill" };
    }
    const installParam = params.get("install");
    return compact({
      scene: "ai",
      client: first,
      install:
        installParam === "plugin" || installParam === "skill"
          ? installParam
          : undefined,
    });
  }

  if (section === "spec") {
    if (!first) return { scene: "spec" };
    if (first === "rules") {
      const rule = second?.toUpperCase();
      const severity = params.get("sev");
      const chapter = params.get("ch");
      return compact({
        scene: "spec",
        view: "rules",
        rule: rule && RULE.test(rule) ? rule : undefined,
        query: params.get("q") ?? undefined,
        severity:
          severity === "error" || severity === "warning" || severity === "info"
            ? severity
            : undefined,
        chapter: chapter && SLUG.test(chapter) ? chapter : undefined,
      });
    }
    if (first === "schemas") {
      return compact({
        scene: "spec",
        view: "schemas",
        query: params.get("q") ?? undefined,
      });
    }
    if (!SLUG.test(first)) return null;
    return { scene: "spec", chapter: first };
  }

  return null;
}

/** @returns {import("../app/location.ts").SiteLocation | null} */
export function resolveCanonicalPath(pathname, hash = "", search = "") {
  const normalized = String(pathname ?? "").replace(/\/index\.html$/, "/");
  let rel = normalized;
  if (
    rel === CANONICAL_BASE_PATH ||
    rel.startsWith(`${CANONICAL_BASE_PATH}/`)
  ) {
    rel = rel.slice(CANONICAL_BASE_PATH.length);
  }
  let parts;
  try {
    parts = rel.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const params = new URLSearchParams(String(search ?? "").replace(/^\?/, ""));
  const location =
    parts.length === 0
      ? { scene: "home" }
      : locationForPath(parts, String(hash ?? "").replace(/^#/, ""), params);
  if (!location) return null;
  const scheme = params.get("scheme");
  return scheme === "light" || scheme === "dark"
    ? { ...location, colorScheme: scheme }
    : location;
}
