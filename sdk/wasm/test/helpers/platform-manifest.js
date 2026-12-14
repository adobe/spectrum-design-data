// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const files = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => join(dir, f))
    : [];
const concat = (dir, keep = () => true) =>
  files(dir)
    .filter(keep)
    .flatMap((f) => {
      const v = read(f);
      return Array.isArray(v) ? v : [v];
    });

/**
 * Load `platforms/<id>/manifest.json` with its `includeNames` file and `extensions/` directory
 * merged inline, the way `design-data` builds the manifest it applies natively.
 */
export function loadPlatformManifest(root, id) {
  const dir = join(root, "platforms", id);
  const manifest = read(join(dir, "manifest.json"));
  if (typeof manifest.includeNames === "string") {
    const path = join(dir, manifest.includeNames);
    manifest.includeNamesFile = path;
    manifest.includeNames = read(path);
  }
  const ext = join(dir, manifest.extensionsDir ?? "extensions");
  const out = {};
  const set = (key, items) => {
    if (items.length) out[key] = items;
  };
  set(
    "tokens",
    concat(join(ext, "tokens"), (f) => f.endsWith(".tokens.json")),
  );
  set("components", concat(join(ext, "components")));
  set("fields", concat(join(ext, "fields")));
  set("guidelines", concat(join(ext, "guidelines")));
  set("platformExtensions", concat(join(ext, "platform-extensions")));
  set("implementations", concat(join(ext, "implementations")));
  const ordered = (items) => [
    ...items.filter((v) => v.op === undefined),
    ...items.filter((v) => v.op !== undefined),
  ];
  set("relationships", ordered(concat(join(ext, "relationships"))));
  set("modeSets", ordered(concat(join(ext, "mode-sets"))));
  set(
    "visuals",
    files(join(ext, "visuals")).map((file) => ({ file, recipe: read(file) })),
  );
  set(
    "deviations",
    files(join(ext, "deviations")).map((file) => ({
      file,
      deviations: read(file),
    })),
  );
  if (Object.keys(out).length) manifest.extensions = out;
  return manifest;
}
