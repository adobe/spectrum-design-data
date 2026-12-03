// Copyright 2026 Adobe. All rights reserved.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import { reconcileStyleSource } from "../src/features/styles/artifacts";

// Default Styles must ship their publication identities, so the generated
// token ids stay stable. This adds identities for new Style outputs and modes
// and keeps every existing one.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const path = resolve(root, "data/studio/styles/publications.json");
const snapshot = createDefaultSnapshot();
const publications = reconcileStyleSource(snapshot).styles?.publications ?? [];
const output = `${JSON.stringify(publications, null, 2)}\n`;

if (process.argv.includes("--check")) {
  if (readFileSync(path, "utf8") !== output)
    throw new Error(
      "Default Style publications are incomplete. Run the style-publications-write check.",
    );
  console.log("Default Style publications are complete.");
} else if (process.argv.includes("--write")) {
  writeFileSync(path, output);
  console.log(`Wrote ${publications.length} default Style publications.`);
} else throw new Error("Use --check or --write.");
