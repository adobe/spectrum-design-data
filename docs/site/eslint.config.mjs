// Copyright 2026 Adobe. All rights reserved.
import js from "@eslint/js";
import tseslint from "typescript-eslint";

const hostGlobals = Object.fromEntries(
  [
    "AbortController",
    "Buffer",
    "CSS",
    "Element",
    "Event",
    "File",
    "FormData",
    "HashChangeEvent",
    "HTMLDialogElement",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLTextAreaElement",
    "KeyboardEvent",
    "Node",
    "PerformanceObserver",
    "PopStateEvent",
    "URL",
    "URLSearchParams",
    "cancelAnimationFrame",
    "clearTimeout",
    "console",
    "document",
    "fetch",
    "getComputedStyle",
    "localStorage",
    "matchMedia",
    "navigator",
    "performance",
    "process",
    "requestAnimationFrame",
    "setTimeout",
    "window",
  ].map((name) => [name, "readonly"]),
);

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["app/**/*.{ts,tsx}"],
  },
  {
    files: ["scripts/**/*.mjs", "test/**/*.mjs"],
    languageOptions: {
      globals: hostGlobals,
    },
  },
);
