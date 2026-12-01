// Copyright 2026 Adobe. All rights reserved.

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBehaviorMap } from "../behavior-map.mjs";
import {
  ADAPTER_OWNED,
  coverageCounts,
  renderCoverage,
  renderMap,
} from "../specs/behavior-view.js";

const data = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../packages/design-data",
);
const count = (dir) =>
  readdirSync(join(data, dir)).filter((f) => f.endsWith(".json")).length;
const hub = [
  { id: "react-spectrum", label: "React Spectrum", bindings: "web" },
  { id: "ios", label: "Spectrum iOS" },
];
const map = buildBehaviorMap(data, hub, [
  { component: "button", visual: true },
]);
const find = (c) => map.contracts.find((x) => x.component === c);
const KEY_NAMES =
  /\b(Space|Enter|Escape|Arrow(Up|Down|Left|Right)|PageUp|PageDown|Home|End)\b/;

test("counts equal the data on disk", () => {
  const k = coverageCounts(map);
  const exempt = JSON.parse(
    readFileSync(join(data, "registry/behavior-exemptions.json"), "utf8"),
  ).values;
  assert.equal(k.total, count("components"));
  assert.equal(k.contract.length, count("behaviors"));
  assert.equal(map.contracts.length, count("behaviors"));
  assert.equal(k.exempt.length, exempt.length);
  assert.equal(k.contract.length + k.exempt.length + k.neither.length, k.total);
});

test("an exempt component never appears under neither, and keeps its reason", () => {
  const k = coverageCounts(map);
  const neither = new Set(k.neither.map((c) => c.component));
  for (const c of k.exempt) {
    assert.ok(!neither.has(c.component), c.component);
    assert.ok(map.reasons[c.reason], `${c.component}: ${c.reason}`);
  }
  const html = renderCoverage(map).html;
  const section = html.slice(
    html.indexOf("<h2>No contract yet</h2>"),
    html.indexOf("<h2>Exempt</h2>"),
  );
  for (const c of k.exempt)
    assert.ok(!section.includes(`>${c.displayName}<`), c.component);
  for (const c of k.neither)
    assert.ok(section.includes(`>${c.displayName}<`), c.component);
});

test("the summary states the live numbers", () => {
  const k = coverageCounts(map);
  const { summary } = renderCoverage(map);
  assert.ok(summary.includes(`${k.total} components`));
  assert.ok(summary.includes(`${k.contract.length} with a behavior contract`));
  assert.ok(summary.includes(`${k.neither.length} with neither`));
});

test("the web view gives keys from the bindings, labeled with the platform", () => {
  assert.deepEqual(find("checkbox").keys["react-spectrum"].activate, [
    { role: "checkbox", keys: ["Space"] },
  ]);
  const { html } = renderMap(map, "react-spectrum");
  assert.match(html, /Keys on web \(React Spectrum\)/);
});

test("web shows adapter-owned for an intent with no binding, never a default key", () => {
  // swatch has no part role, so the web bindings give `activate` no key.
  assert.deepEqual(find("swatch").keys["react-spectrum"].activate, []);
  const { html } = renderMap(map, "react-spectrum");
  const from = html.indexOf('<h2 id="swatch">');
  const swatch = html.slice(from, html.indexOf("</section>", from));
  assert.ok(swatch.includes(ADAPTER_OWNED));
  assert.doesNotMatch(swatch, KEY_NAMES);
});

test("a platform without a bindings file lists intents only", () => {
  assert.ok(map.contracts.every((c) => !c.keys.ios));
  const { html, summary, platform } = renderMap(map, "ios");
  assert.equal(platform.hasKeys, false);
  assert.ok(summary.includes(ADAPTER_OWNED));
  assert.match(html, /<th scope="col">Intent<\/th>/);
  assert.doesNotMatch(html, /Keys on/);
  assert.doesNotMatch(html, KEY_NAMES);
});

test("semantics are listed as accessibility attributes", () => {
  const s = find("checkbox").semantics.find(
    (x) => x.ariaState === "aria-checked",
  );
  assert.deepEqual(s.map, {
    unchecked: "false",
    checked: "true",
    indeterminate: "mixed",
  });
  assert.match(renderMap(map, "ios").html, /aria-checked/);
});

test("tables have captions and column and row headers", () => {
  for (const html of [
    renderMap(map, "react-spectrum").html,
    renderCoverage(map).html,
  ]) {
    const tables = html.match(/<table/g).length;
    assert.equal(html.match(/<caption>/g).length, tables);
    assert.ok(html.match(/<th scope="row">/g).length > 0);
  }
});
