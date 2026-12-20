// Copyright 2026 Adobe. All rights reserved.
// Single source of truth for site identity, base path, storage keys, and output budgets.

export const SITE_ORIGIN = "https://opensource.adobe.com";
export const CANONICAL_BASE_PATH = "/spectrum-design-data";
export const SITE_BASE_PATH = `${CANONICAL_BASE_PATH}/`;
export const CANONICAL_SITE_ORIGIN = `${SITE_ORIGIN}${CANONICAL_BASE_PATH}`;

export const STORAGE_SCOPE = "site";
export const THEME_STORAGE_KEY = `sdd:${STORAGE_SCOPE}:scheme`;

export const VARIANT_OUTPUT_DIR = "visual-variants";
export const OWNED_OUTPUT_SUBDIRS = [
  "assets",
  "schemas",
  "md",
  "og",
  VARIANT_OUTPUT_DIR,
];

export const UNLISTED_FALLBACK_SECTIONS = ["tokens", "registry"];

// Default-route JavaScript gzip budgets (bytes), enforcing the production migration limits.
export const MAIN_ENTRY_GZIP_BUDGET_BYTES = 66_681;
export const EAGER_DEFAULT_JS_GZIP_BUDGET_BYTES = 136_957;

export const TOP_LEVEL_LLMS_ROUTES = [
  { label: "Overview", path: "/" },
  { label: "Components", path: "/components/" },
  { label: "Tokens", path: "/tokens/" },
  { label: "Registry", path: "/registry/" },
  { label: "Platform alignment", path: "/platform-alignment/" },
  { label: "Release timeline", path: "/release-timeline/" },
  { label: "Guides and articles", path: "/guides/" },
  { label: "AI setup", path: "/ai/" },
  { label: "Design Data Specification", path: "/spec/" },
];

export const MACHINE_READABLE_LLMS_RESOURCES = [
  { label: "Search index", path: "/search-hub.json" },
  { label: "Token search index", path: "/search-hub-tokens.json" },
  { label: "Sitemap", path: "/sitemap.xml" },
  { label: "JSON Schemas", path: "/schemas/" },
  { label: "Version 0 JSON Schemas", path: "/schemas/v0/" },
  { label: "Markdown copies", path: "/md/README.md" },
];
