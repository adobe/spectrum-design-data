// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "../src/config.js";
import { createReadTools } from "../src/tools/read.js";

// These tests call the real `primer` handler, which does a best-effort
// registry.npmjs.org freshness check. Disable it here so this file stays
// hermetic (no real network call, no flakiness in air-gapped CI) — the check
// itself is covered by test/dataset-freshness.test.js.
process.env.DESIGN_DATA_SKIP_VERSION_CHECK = "1";

// ── helpers ────────────────────────────────────────────────────────────────────

function getHandler(name) {
  const tools = createReadTools();
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw new Error(`tool "${name}" not found`);
  return tool.handler.bind(tool);
}

// ── primer ─────────────────────────────────────────────────────────────────────

test("primer returns expected top-level keys", async (t) => {
  const primer = getHandler("primer");
  const result = await primer();
  t.is(typeof result.tokenCount, "number");
  t.true(result.tokenCount > 0, "tokenCount should be positive");
  t.truthy(result.modeSets, "modeSets should be present");
  t.true(
    Array.isArray(result.modeSets.colorScheme),
    "modeSets.colorScheme is an array",
  );
  t.true(Array.isArray(result.modeSets.scale), "modeSets.scale is an array");
  t.true(
    Array.isArray(result.modeSets.contrast),
    "modeSets.contrast is an array",
  );
  // Mode-set dimensions are sourced from ds.primer()'s modeSets array (graph.mode_sets),
  // not the field-catalog registry — regression coverage for spectrum-design-data-v9bb.
  t.deepEqual(
    [...result.modeSets.colorScheme].sort(),
    ["dark", "light", "wireframe"],
    "modeSets.colorScheme is populated",
  );
  t.deepEqual(
    [...result.modeSets.scale].sort(),
    ["desktop", "mobile"],
    "modeSets.scale is populated",
  );
  t.deepEqual(
    [...result.modeSets.contrast].sort(),
    ["high", "regular"],
    "modeSets.contrast is populated",
  );
  t.truthy(result.taxonomyFields, "taxonomyFields should be present");
  t.true(Array.isArray(result.components), "components is an array");
  t.true(result.components.length > 0, "components should be non-empty");
  t.true(Array.isArray(result.properties), "properties is an array");
  t.is(result.source, "embedded");
  // provenance carries designDataVersion for metrics (the @adobe/spectrum-design-data
  // version baked into the wasm at build time)
  t.truthy(result.provenance, "provenance should be present");
  t.is(
    result.provenance.source,
    "embedded",
    "provenance.source should be 'embedded'",
  );
  t.is(
    typeof result.provenance.designDataVersion,
    "string",
    "provenance.designDataVersion should be a string",
  );
  t.regex(
    result.provenance.designDataVersion,
    /^\d+\.\d+\.\d+/,
    "provenance.designDataVersion should look like a semver",
  );
});

test("primer does not require a CLI binary (no runCli import)", async (t) => {
  // Structural check: the compiled source of read.js must not import cli.js
  const src = await import("fs").then((fs) =>
    fs.promises.readFile(
      new URL("../src/tools/read.js", import.meta.url),
      "utf-8",
    ),
  );
  t.false(src.includes("runCli"), "read.js must not reference runCli");
  t.false(src.includes('../cli.js"'), "read.js must not import cli.js");
});

// ── suggest_token ─────────────────────────────────────────────────────────────

test("suggest_token returns ranked results", async (t) => {
  const suggest = getHandler("suggest_token");
  const results = await suggest({
    intent: "accent background color",
    limit: 5,
  });
  t.true(Array.isArray(results));
  t.true(results.length > 0);
  for (const result of results) {
    t.true(Object.hasOwn(result, "tokenName"), "result has tokenName");
    t.true(Object.hasOwn(result, "confidence"), "result has confidence");
    t.true(Object.hasOwn(result, "layer"), "result has layer");
    t.is(typeof result.confidence, "number");
    t.true(
      result.confidence > 0 && result.confidence <= 1,
      "confidence is between 0 and 1",
    );
    t.false(
      /\.json:\d+$/.test(result.tokenName),
      `tokenName "${result.tokenName}" is not a raw graph key`,
    );
  }
});

test("suggest_token respects limit", async (t) => {
  const suggest = getHandler("suggest_token");
  const results = await suggest({ intent: "color", limit: 3 });
  t.true(results.length <= 3);
});

test("suggest_token returns an empty array for unrecognized intent", async (t) => {
  const suggest = getHandler("suggest_token");
  const results = await suggest({
    intent: "zzz-no-match-xyzzy",
    limit: 5,
  });
  t.deepEqual(results, []);
});

// ── describe_component ─────────────────────────────────────────────────────────

test("describe_component returns component data for a known ID", async (t) => {
  const describe = getHandler("describe_component");
  const result = await describe({ id: "button" });
  t.is(typeof result, "object", "result should be an object");
  t.truthy(result, "result should be non-null");
  // All component files have at least a name/id field
  t.true(
    typeof result.id === "string" || typeof result.name === "string",
    "result should have an id or name field",
  );
});

test("describe_component rejects path-traversal ID (../foo)", async (t) => {
  const describe = getHandler("describe_component");
  const err = await t.throwsAsync(() => describe({ id: "../foo" }));
  t.true(err.message.includes("Invalid component ID"), `got: ${err.message}`);
});

test("describe_component rejects ID with uppercase letters", async (t) => {
  const describe = getHandler("describe_component");
  const err = await t.throwsAsync(() => describe({ id: "Button" }));
  t.true(err.message.includes("Invalid component ID"), `got: ${err.message}`);
});

test("describe_component rejects empty ID", async (t) => {
  const describe = getHandler("describe_component");
  const err = await t.throwsAsync(() => describe({ id: "" }));
  t.true(err.message.includes("Invalid component ID"), `got: ${err.message}`);
});

test("describe_component rejects ID with path separator", async (t) => {
  const describe = getHandler("describe_component");
  const err = await t.throwsAsync(() => describe({ id: "a/b" }));
  t.true(err.message.includes("Invalid component ID"), `got: ${err.message}`);
});

test("describe_component not-found error lists available component IDs", async (t) => {
  const describe = getHandler("describe_component");
  const err = await t.throwsAsync(() =>
    describe({ id: "zzz-nonexistent-xyz" }),
  );
  t.true(err.message.includes("not found"), `got: ${err.message}`);
  // Should list real available components or fall back to a hint
  t.true(
    err.message.includes("button") || err.message.includes("primer"),
    `error should list available components or suggest primer, got: ${err.message}`,
  );
});

test("describe_component throws helpful error when componentsDir is null", async (t) => {
  // Simulates a zero-config install where @adobe/spectrum-design-data is absent.
  const saved = config.componentsDir;
  t.teardown(() => {
    config.componentsDir = saved;
  });
  config.componentsDir = null;

  const describe = getHandler("describe_component");
  const err = await t.throwsAsync(() => describe({ id: "button" }));
  t.true(
    err.message.includes("not installed"),
    `expected 'not installed', got: ${err.message}`,
  );
});

// ── describe_guideline ───────────────────────────────────────────────────────────

test("describe_guideline returns a guideline document with documentBlocks", async (t) => {
  const describe = getHandler("describe_guideline");
  const result = await describe({ id: "colors" });
  t.is(typeof result, "object", "result should be an object");
  t.truthy(result, "result should be non-null");
  t.true(
    Array.isArray(result.documentBlocks),
    "result.documentBlocks should be an array",
  );
});

test("describe_guideline rejects path-traversal ID (../foo)", async (t) => {
  const describe = getHandler("describe_guideline");
  const err = await t.throwsAsync(() => describe({ id: "../foo" }));
  t.true(err.message.includes("Invalid guideline ID"), `got: ${err.message}`);
});

test("describe_guideline rejects ID with uppercase letters", async (t) => {
  const describe = getHandler("describe_guideline");
  const err = await t.throwsAsync(() => describe({ id: "Colors" }));
  t.true(err.message.includes("Invalid guideline ID"), `got: ${err.message}`);
});

test("describe_guideline rejects empty ID", async (t) => {
  const describe = getHandler("describe_guideline");
  const err = await t.throwsAsync(() => describe({ id: "" }));
  t.true(err.message.includes("Invalid guideline ID"), `got: ${err.message}`);
});

test("describe_guideline rejects ID with path separator", async (t) => {
  const describe = getHandler("describe_guideline");
  const err = await t.throwsAsync(() => describe({ id: "a/b" }));
  t.true(err.message.includes("Invalid guideline ID"), `got: ${err.message}`);
});

test("describe_guideline not-found error lists available guideline IDs", async (t) => {
  const describe = getHandler("describe_guideline");
  const err = await t.throwsAsync(() =>
    describe({ id: "zzz-nonexistent-xyz" }),
  );
  t.true(err.message.includes("not found"), `got: ${err.message}`);
  t.true(
    err.message.includes("colors") || err.message.includes("manifest.json"),
    `error should list available guidelines or point at manifest.json, got: ${err.message}`,
  );
});

test("describe_guideline throws helpful error when guidelinesDir is null", async (t) => {
  // Simulates a zero-config install where @adobe/spectrum-design-data is absent.
  const saved = config.guidelinesDir;
  config.guidelinesDir = null;

  const describe = getHandler("describe_guideline");
  const promise = describe({ id: "colors" });
  config.guidelinesDir = saved;
  const err = await t.throwsAsync(promise);
  t.true(
    err.message.includes("not installed"),
    `expected 'not installed', got: ${err.message}`,
  );
});

// ── list_guidelines ─────────────────────────────────────────────────────────────

test.serial(
  "list_guidelines returns available guideline metadata",
  async (t) => {
    const list = getHandler("list_guidelines");
    const result = await list();
    const manifest = JSON.parse(
      readFileSync(join(config.guidelinesDir, "manifest.json"), "utf8"),
    );
    t.true(Array.isArray(result));
    t.true(result.length > 0);
    t.deepEqual(result, manifest.guidelines);
    t.truthy(result[0].title);
    t.truthy(result[0].category);
  },
);

test.serial("list_guidelines filters by category", async (t) => {
  const list = getHandler("list_guidelines");
  const result = await list({ category: "designing" });
  t.true(result.length > 0);
  t.true(result.every((guideline) => guideline.category === "designing"));
});

test.serial(
  "list_guidelines throws helpful error when guidelinesDir is null",
  async (t) => {
    const saved = config.guidelinesDir;
    config.guidelinesDir = null;

    const list = getHandler("list_guidelines");
    const promise = list();
    config.guidelinesDir = saved;
    const err = await t.throwsAsync(promise);
    t.true(
      err.message.includes("not installed"),
      `expected 'not installed', got: ${err.message}`,
    );
  },
);

test("primer shape contract: SKILL.md fields are all present", async (t) => {
  // Guards the contract described in SKILL.md: "returns the active dimensions,
  // component list, taxonomy fields, and token count". If this shape changes,
  // update the SKILL.md prompt accordingly.
  const primer = getHandler("primer");
  const result = await primer();
  // active dimensions
  t.true("colorScheme" in result.modeSets, "modeSets.colorScheme");
  t.true("scale" in result.modeSets, "modeSets.scale");
  t.true("contrast" in result.modeSets, "modeSets.contrast");
  // component list
  t.true(
    result.components.includes("button"),
    "components[] includes 'button'",
  );
  // taxonomy fields
  t.true("indexed" in result.taxonomyFields, "taxonomyFields.indexed");
  t.true("advisory" in result.taxonomyFields, "taxonomyFields.advisory");
  // token count
  t.is(typeof result.tokenCount, "number");
});

// ── token_refinements ─────────────────────────────────────────────────────────

test("token_refinements returns specificity and neighbors", async (t) => {
  const refinements = getHandler("token_refinements");
  const result = await refinements({
    token: "neutral-subdued-content-color-hover",
  });
  t.is(result.specificity.tier, "semantic");
  t.is(result.broader[0].name, "neutral-content-color-hover");
  await t.throwsAsync(() => refinements({ token: "no-such-token" }));
});

// ── alias values ──────────────────────────────────────────────────────────────

const CONTAINER_PADDING_SMALL = "4c8d7d30-f0fb-4306-b78a-09ec0f2ffd97";

test("query_tokens adds the final value of an alias", async (t) => {
  const [token] = await getHandler("query_tokens")({
    filter: `uuid=${CONTAINER_PADDING_SMALL}`,
  });
  t.is(token.value, "12px");
  t.false(Object.hasOwn(token, "chain"));
});

test("query_tokens view=full adds the alias chain", async (t) => {
  const [token] = await getHandler("query_tokens")({
    filter: `uuid=${CONTAINER_PADDING_SMALL}`,
    view: "full",
  });
  t.is(token.value, "12px");
  t.true(token.chain.includes("{spacing-200}"));
});

test("suggest_token adds a value, and a chain in the full view", async (t) => {
  const suggest = getHandler("suggest_token");
  const intent = "container padding small";
  const hit = (rs) => rs.find((r) => r.tokenUuid === CONTAINER_PADDING_SMALL);
  const compact = hit(await suggest({ intent, limit: 20 }));
  t.is(compact.value, "12px");
  t.false(Object.hasOwn(compact, "chain"));
  const full = hit(await suggest({ intent, limit: 20, view: "full" }));
  t.true(full.chain.includes("{spacing-200}"));
});

// Light and dark twins share a name: each must show its own value (uuid, not name, lookup).
const TWINS = [
  [
    "d9d8488d-9b38-47e0-9660-dcad040f3ca8",
    "rgb(59, 99, 251)",
    "accent-background-color-default",
  ],
  [
    "f24eb871-6419-4cef-88a2-cca8548ae31e",
    "rgb(64, 105, 253)",
    "accent-background-color-default",
  ],
  [
    "3b09b2fd-cbf9-4933-9655-27a75d984f06",
    "rgb(80, 80, 80)",
    "neutral-subdued-background-color-default",
  ],
  [
    "bc9979cb-e7c6-45b2-be4d-0ba3c817e2ef",
    "rgb(109, 109, 109)",
    "neutral-subdued-background-color-default",
  ],
];

test("query_tokens and suggest_token show each light/dark twin's own value", async (t) => {
  const suggest = getHandler("suggest_token");
  const query = getHandler("query_tokens");
  const found = new Map();
  for (const name of new Set(TWINS.map((x) => x[2]))) {
    for (const r of await suggest({
      intent: name.replaceAll("-", " "),
      limit: 30,
    }))
      found.set(r.tokenUuid, r.value);
  }
  for (const [uuid, value] of TWINS) {
    const [q] = await query({ filter: `uuid=${uuid}` });
    t.is(q.value, value, `query ${uuid}`);
    t.is(found.get(uuid), value, `suggest ${uuid}`);
  }
});

test("query_tokens drops duplicated schema and uuid fields from raw", async (t) => {
  const [q] = await getHandler("query_tokens")({
    filter: `uuid=${TWINS[0][0]}`,
  });
  t.false("schemaUrl" in q);
  t.false("$schema" in q.raw);
  t.false("uuid" in q.raw);
  t.is(q.uuid, TWINS[0][0]);
});
