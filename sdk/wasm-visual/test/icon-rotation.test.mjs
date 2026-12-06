// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// A nested `with.iconRotation` draws the same bytes from the Engine as from `design-data render`.
// No shipped recipe uses the key, so this copies the visuals, sets it on the date picker's
// in-field button and builds the site and the render from that copy.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { json, root, run, variantFile } from "../shared/matrix.mjs";

const { Engine } = createRequire(import.meta.url)(
  "../pkg/node/design_data_wasm_visual.js",
);

it("iconRotation 0, 90, 180 and 270 match the CLI byte for byte", () => {
  const dir = mkdtempSync(join(tmpdir(), "icon-rotation-"));
  cpSync(join(root, "packages/design-data/visuals"), join(dir, "visuals"), {
    recursive: true,
  });
  const file = join(dir, "visuals/date-picker.json");
  const recipe = json(file);
  const svgs = new Set();
  for (const rotation of [0, 90, 180, 270]) {
    recipe.parts["in-field-button"].with = {
      icon: "chevron",
      iconRotation: rotation,
    };
    writeFileSync(file, JSON.stringify(recipe));
    const site = join(dir, `site-${rotation}`);
    run(
      "site",
      "--data-only",
      "--components",
      "date-picker",
      "--visuals-path",
      join(dir, "visuals"),
      "--out",
      site,
    );
    const key = "m|light|desktop";
    const variant = readFileSync(
      join(site, "variants/date-picker", variantFile(key)),
      "utf8",
    );
    const request = {
      component: "date-picker",
      size: "m",
      states: [],
      options: {},
      mode: { colorScheme: "light", scale: "desktop" },
      label: "Label",
    };
    const want = run(
      "render",
      "date-picker",
      "--size",
      "m",
      "--label",
      "Label",
      "--visuals-path",
      join(dir, "visuals"),
      "--format",
      "svg",
    ).toString();
    const got = new Engine(variant).svg(JSON.stringify(request));
    assert.equal(`${got}\n`, want, `rotation ${rotation}`);
    assert.ok(
      rotation === 0 || got.includes(`rotate(${rotation} `),
      `${rotation}`,
    );
    svgs.add(got);
  }
  assert.equal(svgs.size, 4);
});
