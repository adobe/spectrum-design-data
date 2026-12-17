// Copyright 2026 Adobe. All rights reserved.
export const SITE_ORIGIN: string;
export const CANONICAL_BASE_PATH: string;
export const SITE_BASE_PATH: string;
export const CANONICAL_SITE_ORIGIN: string;
export const STORAGE_SCOPE: string;
export const THEME_STORAGE_KEY: string;
export const VARIANT_OUTPUT_DIR: string;
export const OWNED_OUTPUT_SUBDIRS: readonly string[];
export const UNLISTED_FALLBACK_SECTIONS: readonly string[];
export const MAIN_ENTRY_GZIP_BUDGET_BYTES: number;
export const EAGER_DEFAULT_JS_GZIP_BUDGET_BYTES: number;
export const TOP_LEVEL_LLMS_ROUTES: ReadonlyArray<{
  readonly label: string;
  readonly path: string;
}>;
export const MACHINE_READABLE_LLMS_RESOURCES: ReadonlyArray<{
  readonly label: string;
  readonly path: string;
}>;
