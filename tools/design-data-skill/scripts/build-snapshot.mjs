// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

/**
 * Generate the embedded Spectrum snapshot under skills/design-data/references/.
 *
 * Everything is produced by the same handlers and helpers the design-data MCP
 * tools use, so the snapshot cannot drift from them. Output is deterministic:
 * stable sort, no timestamps, versions as provenance.
 *
 * Run through `moon run design-data-skill:snapshot` (builds the wasm first).
 */

process.env.DESIGN_DATA_SKIP_VERSION_CHECK = "1";

import { createRequire } from "node:module";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const out = join(root, "skills", "design-data", "references");

const mcpRequire = createRequire(
  resolve(root, "node_modules", "@adobe", "design-data-mcp", "package.json"),
);
const mcpDir = dirname(
  mcpRequire.resolve("@adobe/design-data-mcp/package.json"),
);
const mcpVersion = JSON.parse(
  readFileSync(join(mcpDir, "package.json"), "utf-8"),
).version;
const dataDir = dirname(
  mcpRequire.resolve("@adobe/spectrum-design-data/package.json"),
);
const dataVersion = JSON.parse(
  readFileSync(join(dataDir, "package.json"), "utf-8"),
).version;

const { createDesignDataTools, getDataset, compactToken, isDeprecated } =
  await import("@adobe/design-data-mcp/src/tools/design-data.js");
const tools = Object.fromEntries(
  createDesignDataTools().map((t) => [t.name, t]),
);
const call = (name, args = {}) => tools[name].handler(args);

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const json = (value) => `${JSON.stringify(value)}\n`;
const written = new Set();
const write = (rel, text) => {
  written.add(rel);
  const file = join(out, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

// primer: the design-data-primer result, minus the network freshness status
const primer = await call("design-data-primer");
if (primer.provenance) delete primer.provenance.datasetStatus;
if (primer.provenance?.designDataVersion !== dataVersion) {
  throw new Error(
    `embedded dataset ${primer.provenance?.designDataVersion} != @adobe/spectrum-design-data ${dataVersion}: rebuild sdk-wasm`,
  );
}
// The wasm returns these in hash order, which can differ between builds.
const sortedStrings = (list) => [...(list ?? [])].sort(byText);
primer.components = sortedStrings(primer.components);
primer.properties = sortedStrings(primer.properties);
primer.taxonomyFields = {
  indexed: sortedStrings(primer.taxonomyFields.indexed),
  advisory: sortedStrings(primer.taxonomyFields.advisory),
};
primer.fieldTiers = Object.fromEntries(
  Object.entries(primer.fieldTiers).sort(([a], [b]) => byText(a, b)),
);
write("primer.json", json(primer));

// tokens: active tokens, resolved value (or per-mode values)
const ds = await getDataset();
const rows = ds
  .query("")
  .filter((t) => !isDeprecated(t))
  .map((t) => compactToken(ds, t))
  .map((c) => {
    const modes = ["colorScheme", "scale", "contrast"]
      .filter((m) => c[m])
      .map((m) => `${m}=${c[m]}`);
    const name = modes.length ? `${c.name}[${modes.join(",")}]` : c.name;
    return [name, JSON.stringify(c.values ?? c.value), c.uuid];
  });
rows.sort(
  (a, b) => byText(a[0], b[0]) || byText(a[1], b[1]) || byText(a[2], b[2]),
);
write("tokens.tsv", rows.map(([n, v]) => `${n}\t${v}\n`).join(""));

// components and bindings
const ids = readdirSync(join(dataDir, "components"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.slice(0, -5))
  .sort(byText);
const index = [];
for (const id of ids) {
  const { documentBlocks, $schema, $id, ...component } = await call(
    "design-data-component",
    { id },
  );
  write(`components/${id}.json`, json(component));
  const description = String(component.description ?? "");
  index.push([
    id,
    component.displayName ?? component.title ?? id,
    component.category ?? "",
    description.length > 100 ? `${description.slice(0, 99)}…` : description,
  ]);
  try {
    const { note, ...view } = await call("design-data-component-tokens", {
      component: id,
      view: "states",
      colorScheme: "light",
      scale: "desktop",
    });
    write(`bindings/${id}.json`, json(view));
  } catch (err) {
    if (!String(err.message).startsWith("No relationships")) throw err;
  }
}
write("components/index.json", json(index));

// guidelines: index only
const { guidelines } = await call("design-data-guideline-list");
write(
  "guidelines/index.json",
  json(
    guidelines
      .map((g) => ({ slug: g.slug, title: g.title, url: g.sourceUrl }))
      .sort((a, b) => byText(a.slug, b.slug)),
  ),
);

const table = [
  ["Path", "Contents"],
  ["`primer.json`", "modes, tiers, taxonomy and component ids"],
  [
    "`tokens.tsv`",
    "active tokens, `name<TAB>value-json`; grep it, do not read it whole",
  ],
  [
    "`components/index.json`",
    "`[id, displayName, category, description]` per component",
  ],
  ["`components/<id>.json`", "component declaration without documentBlocks"],
  ["`bindings/<id>.json`", "token bindings by state (light, desktop)"],
  [
    "`guidelines/index.json`",
    "guideline slugs, titles and spectrum.adobe.com links; no pages",
  ],
];
const widths = [0, 1].map((i) => Math.max(...table.map((r) => r[i].length)));
const line = (r) => `| ${r.map((c, i) => c.padEnd(widths[i])).join(" | ")} |`;
const tableText = [
  line(table[0]),
  line(widths.map((w) => "-".repeat(w))),
  ...table.slice(1).map(line),
].join("\n");

write(
  "README.md",
  `<!-- Copyright 2026 Adobe. All rights reserved. -->

# Embedded Spectrum snapshot

Generated by \`scripts/build-snapshot.mjs\`; do not edit by hand.

* designDataVersion: ${dataVersion}
* MCP server \`@adobe/design-data-mcp\`: ${mcpVersion}

${tableText}

Regenerated at release time: the Version Packages PR runs \`design-data-skill:snapshot\` and commits the result, and the release workflow runs \`design-data-skill:snapshot-check\` before publishing. By hand: \`moon run design-data-skill:snapshot\`. Between releases the main branch can lag unreleased data by up to one release; designDataVersion above is the data version this snapshot was built from.
`,
);
// Drop stale files after writing, so readers never see the directory empty.
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
for (const file of walk(out)) {
  const rel = file.slice(out.length + 1);
  if (!written.has(rel)) rmSync(file);
}
console.log(
  `snapshot written: ${ids.length} components, ${rows.length} tokens`,
);
