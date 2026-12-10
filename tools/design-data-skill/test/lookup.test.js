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
 * scripts/lookup.mjs answers from the committed snapshot. The shape tests always run; the
 * parity tests compare it with the MCP tool handlers and need the built wasm package (like
 * the snapshot determinism test), so they are skipped without it.
 */

import test from "ava";
import { spawnSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const skillDir = join(root, "skills", "design-data");
const script = join(skillDir, "scripts", "lookup.mjs");
const refs = join(skillDir, "references");

const run = (...args) => {
  const r = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf-8",
    cwd: tmpCwd(),
  });
  return { ...r, json: r.status === 0 ? tryJson(r.stdout) : undefined };
};
const tryJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
// Run from outside the skill folder: the script must find references/ by its own path.
const tmpCwd = () => root;
const ok = (t, ...args) => {
  const r = run(...args);
  t.is(r.status, 0, r.stderr);
  t.truthy(r.json, r.stdout.slice(0, 200));
  return r.json;
};

const wasmBuilt = existsSync(
  join(root, "..", "..", "sdk", "wasm", "pkg", "node", "design_data_wasm.js"),
);
const parity = wasmBuilt ? test.serial : test.serial.skip;

test("help lists every command", (t) => {
  const r = run("help");
  t.is(r.status, 0);
  for (const word of ["primer", "token", "component", "bindings", "guideline"])
    t.true(r.stdout.includes(word), word);
});

test("primer returns the snapshot primer", (t) => {
  const primer = ok(t, "primer");
  t.is(primer.tokenCount, 2761);
  t.true(primer.components.includes("button"));
  t.deepEqual(Object.keys(primer.modeSets), [
    "colorScheme",
    "scale",
    "contrast",
  ]);
});

test("token: a name pinned by mode is found in every mode, and --colorScheme picks one", (t) => {
  const all = ok(t, "token", "accent-background-color-default");
  t.deepEqual(all.tokens.map((x) => x.colorScheme).sort(), [
    "dark",
    "light",
    "wireframe",
  ]);
  const dark = ok(
    t,
    "token",
    "accent-background-color-default",
    "--colorScheme",
    "dark",
  );
  t.is(dark.total, 1);
  t.is(dark.tokens[0].value, "rgb(64, 105, 253)");
});

test("token: a value that differs by an unpinned mode is returned per mode, or collapsed by --mode", (t) => {
  const all = ok(t, "token", "accent-color-100");
  t.truthy(all.tokens[0].values.colorScheme.dark);
  t.is(all.tokens[0].value, undefined);
  const dark = ok(t, "token", "accent-color-100", "--mode", "dark");
  t.is(dark.tokens[0].value, all.tokens[0].values.colorScheme.dark);
});

test("token: prefix, glob, filter expression and --limit", (t) => {
  const prefix = ok(t, "token", "accent-background-color-", "--limit", "3");
  t.is(prefix.matchedBy, "prefix");
  t.regex(prefix.note, /No token is named exactly/);
  t.is(prefix.shown, 3);
  t.true(prefix.total > 3);
  t.truthy(prefix.hint);
  const glob = ok(t, "token", "name=accent-*-hover,colorScheme=dark");
  t.true(glob.total > 0);
  t.true(glob.tokens.every((x) => /^accent-.*-hover$/.test(x.name)));
  const state = ok(t, "token", "state=hover,colorScheme=dark", "--limit", "5");
  t.true(state.tokens.every((x) => /(^|-)hover(-|$)/.test(x.name)));
});

test("token: a name that is not in the snapshot says so and does not dump the file", (t) => {
  const miss = ok(t, "token", "this-token-was-deprecated-long-ago");
  t.is(miss.total, 0);
  t.deepEqual(miss.tokens, []);
  t.regex(miss.note, /not in the active snapshot/i);
  t.regex(miss.note, /deprecated/i);
  const wide = run("token", "*", "--limit", "500");
  t.is(wide.json.shown, 200);
});

test("token: an unsupported filter key and a bad --limit are errors", (t) => {
  const a = run("token", "component=button");
  t.is(a.status, 1);
  t.regex(a.stderr, /not available offline/);
  t.is(run("token", "x", "--limit", "0").status, 1);
});

test("component: returns the declaration, and tolerates a primer id with no file", (t) => {
  const button = ok(t, "component", "button");
  t.is(button.name, "button");
  t.truthy(button.options.size);
  t.false("documentBlocks" in button);
  const token = ok(t, "component", "date-range-picker");
  t.is(token.declared, false);
  t.is(token.id, "date-range-picker");
  const toolbar = ok(t, "component", "toolbar");
  t.is(toolbar.declared, false);
});

test("component: an unknown or malformed id is an error on stderr", (t) => {
  const r = run("component", "no-such-component");
  t.is(r.status, 1);
  t.is(r.stdout, "");
  t.regex(r.stderr, /Not found/);
  t.is(run("component", "../primer").status, 1);
});

test("component search finds by name and description and respects --category and --limit", (t) => {
  const found = ok(t, "component", "search", "date");
  t.true(found.results.some((r) => r.id === "date-picker"));
  for (const r of found.results) {
    t.deepEqual(
      Object.keys(r).filter((k) =>
        ["id", "displayName", "category", "snippet"].includes(k),
      ),
      ["id", "displayName", "category", "snippet"],
    );
  }
  t.is(found.total, found.results.length);
  t.is(ok(t, "component", "search", "date", "--limit", "1").total, 1);
  t.is(ok(t, "component", "search", "zzzzqqqq").total, 0);
  const inputs = ok(t, "component", "search", "date", "--category", "inputs");
  t.true(inputs.results.every((r) => r.category === "inputs"));
});

test("bindings: whole view, one state, and a component with no binding file", (t) => {
  const all = ok(t, "bindings", "button");
  t.is(all.component, "button");
  t.is(all.view, "states");
  t.true(all.rows.length > 0);
  t.true(all.states.includes("hover"));
  const hover = ok(t, "bindings", "button", "hover");
  t.is(hover.state, "hover");
  t.true(hover.rows.length > 0);
  for (const row of hover.rows) {
    t.truthy(row.hover);
    t.truthy(row.context);
    t.truthy(row.part);
  }
  const background = hover.rows.find((r) => r.context === "Background");
  t.is(background.part, "container");
  t.false(
    hover.rows.some((r) => r.context === "Icon"),
    "the white icon default has no hover of its own: the unpinned dark hover is another layer",
  );
  const none = ok(t, "bindings", "button", "no-such-state");
  t.is(none.total, 0);
  t.regex(none.note, /States with bindings/);
  const missing = ok(t, "bindings", "date-range-picker");
  t.is(missing.total, 0);
  t.is(run("bindings", "no-such-component").status, 1);
  t.is(ok(t, "bindings", "button", "--limit", "1").rows.length, 1);
});

test("bindings: attribute is not a state and survives a state query (radio-button)", (t) => {
  const all = ok(t, "bindings", "radio-button");
  t.false(all.states.includes("attribute"));
  const control = all.rows.filter(
    (r) => r.context === "Control" && r.attribute,
  );
  t.deepEqual(control.map((r) => r.attribute).sort(), ["background", "border"]);
  t.is(ok(t, "bindings", "radio-button", "attribute").total, 0);
  const hover = ok(t, "bindings", "radio-button", "hover");
  const row = hover.rows.find((r) => r.context === "Control");
  t.is(row.attribute, "border");
});

test("guideline list and guideline <slug>: public links kept, non-public ones withheld", (t) => {
  const index = JSON.parse(
    readFileSync(join(refs, "guidelines", "index.json"), "utf-8"),
  );
  const isPublic = (g) => new URL(g.url).hostname === "spectrum.adobe.com";
  t.true(index.some((g) => !isPublic(g)));
  const list = ok(t, "guideline", "list");
  t.is(list.total, index.length);
  t.regex(list.note, /public: false/);
  for (const g of index) {
    const out = list.guidelines.find((x) => x.slug === g.slug);
    t.is(out.title, g.title);
    if (isPublic(g)) t.deepEqual(Object.keys(out), ["slug", "title", "url"]);
    else t.deepEqual(out, { slug: g.slug, title: g.title, public: false });
  }
  t.false(JSON.stringify(list).includes("corp.adobe.com"));
  t.false(JSON.stringify(list).includes("aem.live"));

  const colors = ok(t, "guideline", "colors");
  t.is(colors.slug, "colors");
  t.regex(colors.url, /^https:\/\/spectrum\.adobe\.com\//);
  t.is(colors.public, undefined);
  t.false("documentBlocks" in colors);

  for (const g of index.filter((x) => !isPublic(x))) {
    const hidden = ok(t, "guideline", g.slug);
    t.is(hidden.public, false);
    t.false("url" in hidden);
    t.regex(hidden.note, /No public link/);
    t.is(hidden.title, g.title);
  }
  t.is(run("guideline", "no-such-page").status, 1);
});

test("an echoed argument in an error is capped", (t) => {
  const long = "x".repeat(500);
  for (const args of [
    ["component", long],
    ["guideline", long],
    ["frobnicate-" + long],
    ["token", `${long}=1`],
  ]) {
    const r = run(...args);
    t.is(r.status, 1);
    t.true(r.stderr.length < 400);
    t.true(r.stderr.includes("…"));
  }
});

test("unknown commands fail with usage on stderr", (t) => {
  const r = run("frobnicate");
  t.is(r.status, 1);
  t.regex(r.stderr, /Unknown command/);
});

test("lookup.mjs uses Node builtins only and no network or child processes", (t) => {
  const src = readFileSync(script, "utf-8");
  const specifiers = [
    ...src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g),
  ].map((m) => m[1]);
  t.deepEqual(specifiers.sort(), ["node:fs", "node:path", "node:url"]);
  for (const banned of [
    /\bfetch\s*\(/,
    /child_process/,
    /node:(net|http|https|http2|dgram|dns|tls|worker_threads|vm)\b/,
    /\brequire\s*\(/,
    /\beval\s*\(/,
    /import\.meta\.dirname/,
    /process\.env/,
    /XMLHttpRequest|WebSocket/,
  ]) {
    t.notRegex(src, banned);
  }
});

test("the references it reads exist", (t) => {
  for (const f of [
    "primer.json",
    "tokens.tsv",
    "components/index.json",
    "guidelines/index.json",
  ])
    t.true(existsSync(join(refs, f)), f);
});

// ── parity with the MCP tool handlers ─────────────────────────────────────

let mcp;
const load = async () => {
  if (mcp) return mcp;
  process.env.DESIGN_DATA_SKIP_VERSION_CHECK = "1";
  const mod = await import("@adobe/design-data-mcp/src/tools/design-data.js");
  const tools = Object.fromEntries(
    mod.createDesignDataTools().map((x) => [x.name, x]),
  );
  mcp = {
    call: (name, args = {}) => tools[name].handler(args),
    getDataset: mod.getDataset,
    compactToken: mod.compactToken,
    isDeprecated: mod.isDeprecated,
  };
  return mcp;
};

const sorted = (list) => [...list].sort();

parity(
  "parity: primer equals design-data-primer (minus the network status)",
  async (t) => {
    const { call } = await load();
    const expected = await call("design-data-primer");
    delete expected.provenance.datasetStatus;
    const actual = ok(t, "primer");
    for (const key of ["components", "properties"]) {
      t.deepEqual(actual[key], sorted(expected[key]), key);
    }
    for (const key of [
      "source",
      "tokenCount",
      "modeSets",
      "tokenTiers",
      "semanticSpecificity",
      "guidelines",
      "provenance",
    ]) {
      t.deepEqual(actual[key], expected[key], key);
    }
    t.deepEqual(
      actual.taxonomyFields.indexed,
      sorted(expected.taxonomyFields.indexed),
    );
    t.deepEqual(
      actual.taxonomyFields.advisory,
      sorted(expected.taxonomyFields.advisory),
    );
  },
);

parity(
  "parity: 20 tokens equal design-data-query for the same token",
  async (t) => {
    const { call, getDataset, compactToken, isDeprecated } = await load();
    const ds = await getDataset();
    const active = ds.query("").filter((x) => !isDeprecated(x));
    t.true(active.length > 2000);
    const step = Math.floor(active.length / 20);
    const sample = Array.from({ length: 20 }, (_, i) => active[i * step]);
    let checked = 0;
    for (const token of sample) {
      const expected = compactToken(ds, token);
      const viaTool = (
        await call("design-data-query", { filter: `uuid=${token.uuid}` })
      ).tokens[0];
      t.is(viaTool.name, expected.name);
      const found = ok(
        t,
        "token",
        expected.name,
        "--limit",
        "200",
      ).tokens.filter(
        (x) =>
          x.name === expected.name &&
          ["colorScheme", "scale", "contrast"].every(
            (m) => x[m] === expected[m],
          ),
      );
      t.is(found.length, 1, expected.name);
      t.deepEqual(found[0].value, expected.value, expected.name);
      t.deepEqual(found[0].values, expected.values, expected.name);
      checked++;
    }
    t.is(checked, 20);
  },
);

parity("parity: 5 components equal design-data-component", async (t) => {
  const { call } = await load();
  for (const id of [
    "button",
    "action-button",
    "text-field",
    "menu",
    "accordion",
  ]) {
    const { documentBlocks, $schema, $id, ...expected } = await call(
      "design-data-component",
      { id },
    );
    t.deepEqual(ok(t, "component", id), expected, id);
  }
});

parity(
  "parity: component search equals design-data-component-search when only names and descriptions match",
  async (t) => {
    const { call } = await load();
    for (const query of ["button", "date"]) {
      const expected = await call("design-data-component-search", { query });
      const actual = ok(t, "component", "search", query);
      t.deepEqual(
        actual.results.map((r) => r.id),
        expected.results.map((r) => r.id),
        query,
      );
    }
  },
);

parity(
  "parity: component search misses only the hits the MCP tool finds in doc text",
  async (t) => {
    const { call } = await load();
    const expected = (
      await call("design-data-component-search", { query: "menu" })
    ).results.map((r) => r.id);
    const actual = ok(t, "component", "search", "menu").results.map(
      (r) => r.id,
    );
    t.true(actual.length > 0);
    t.true(actual.every((id) => expected.includes(id)));
  },
);

parity(
  "parity: 3 bindings equal design-data-component-tokens (states view, light, desktop)",
  async (t) => {
    const { call } = await load();
    for (const id of ["button", "checkbox", "text-field"]) {
      const { note, ...expected } = await call("design-data-component-tokens", {
        component: id,
        view: "states",
        colorScheme: "light",
        scale: "desktop",
      });
      const { states, shown, hint, ...actual } = ok(
        t,
        "bindings",
        id,
        "--limit",
        "200",
      );
      t.deepEqual(actual, expected, id);
    }
  },
);

parity(
  "parity: guideline list equals design-data-guideline-list, with non-public urls withheld",
  async (t) => {
    const { call } = await load();
    const expected = await call("design-data-guideline-list");
    const actual = ok(t, "guideline", "list");
    t.is(actual.total, expected.total);
    t.deepEqual(
      actual.guidelines.map((g) => [g.slug, g.title, g.url]),
      expected.guidelines
        .map((g) => [
          g.slug,
          g.title,
          new URL(g.sourceUrl).hostname === "spectrum.adobe.com"
            ? g.sourceUrl
            : undefined,
        ])
        .sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    );
  },
);
