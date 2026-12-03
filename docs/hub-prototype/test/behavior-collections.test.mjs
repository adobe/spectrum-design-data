// Copyright 2026 Adobe. All rights reserved.

// The runner and the engine together: a snapshot of a collection is mapped to a render
// request (behavior-play.js) and the engine draws every item. Needs the CLI (DESIGN_DATA_CLI, or
// sdk/target/debug/design-data) to write the site data, and the wasm-behavior and wasm-visual
// node builds (`moon run sdk-wasm-behavior:build sdk-wasm-visual:build`).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  collectionAlt,
  collectionPlan,
  collectionRequest,
} from "../../../sdk/plugins/site/assets/behavior-play.js";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const cli =
  process.env.DESIGN_DATA_CLI ?? join(root, "sdk/target/debug/design-data");
const require = createRequire(import.meta.url);
const {
  Behavior,
} = require("../../../sdk/wasm-behavior/pkg/node/design_data_wasm_behavior.js");
const {
  Engine,
} = require("../../../sdk/wasm-visual/pkg/node/design_data_wasm_visual.js");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const behaviors = join(root, "packages/design-data/behaviors");
const jsonFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => join(dir, f));
const contracts = jsonFiles(behaviors).map(readJson);
const patterns = jsonFiles(join(behaviors, "patterns")).map(readJson);

const site = mkdtempSync(join(tmpdir(), "collections-"));
execFileSync(cli, ["site", "--data-only", "--out", site], {
  cwd: root,
  stdio: "ignore",
});
after(() => rmSync(site, { recursive: true, force: true }));
const data = readJson(join(site, "data.json"));
const metrics = readFileSync(join(site, "text-metrics.json"), "utf8").trim();

// What the page does for one snapshot: plan from the data, request, engine scene, svg.
const drawn = (name, snap) => {
  const contract = contracts.find((c) => c.component === name);
  const item = contract.collection.item;
  const plan = collectionPlan(
    contract,
    data.byName[name],
    typeof item === "string" ? data.byName[item] : undefined,
  );
  const extra = collectionRequest(plan, snap);
  const options = { ...(extra["opt.items"] && { items: extra["opt.items"] }) };
  const variant = readJson(
    join(site, "variants", name, "m-light-desktop.json"),
  );
  const request = JSON.stringify({
    component: name,
    size: "m",
    states: [],
    options,
    mode: { colorScheme: "light", scale: "desktop" },
    label: "Label",
    slots: extra.slots ?? {},
  });
  const full = `${request.slice(0, -1)},"textMetrics":${metrics}}`;
  const engine = new Engine(JSON.stringify(variant));
  return { plan, svg: engine.svg(full), scene: JSON.parse(engine.scene(full)) };
};
const session = (name, start) => {
  const contract = contracts.find((c) => c.component === name);
  const items = contracts.filter(
    (c) => c.component === contract.collection.item,
  );
  const b = new Behavior(
    JSON.stringify(contract),
    JSON.stringify(patterns),
    JSON.stringify(items),
  );
  const player = b.session(JSON.stringify(start), "{}");
  return {
    file: { runner: { contract, items } },
    snap: () => JSON.parse(player.snapshot()),
    step: (s) => player.step(JSON.stringify(s)),
  };
};
const parts = (svg) =>
  [...svg.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]);
const start = {
  items: [{ isSelected: true }, {}, { isDisabled: true }],
  focused: 0,
};

test("navigate-next on a radio group moves the selected item in the drawing", () => {
  const run = session("radio-group", start);
  const before = drawn("radio-group", run.snap());
  assert.deepEqual(
    [1, 2, 3].map((i) =>
      parts(before.svg).includes(`options-${i}.selection-indicator`),
    ),
    [true, false, false],
  );
  run.step({ intent: "navigate-next" });
  const after = drawn("radio-group", run.snap());
  assert.deepEqual(
    [1, 2, 3].map((i) =>
      parts(after.svg).includes(`options-${i}.selection-indicator`),
    ),
    [false, true, false],
  );
  assert.notEqual(before.svg, after.svg);
  assert.deepEqual(after.scene.diagnostics ?? [], []);
  assert.match(
    collectionAlt("radio-group", after.plan, run.file, run.snap()),
    /Radio button 2, checked, tab stop/,
  );
});

test("navigate-next on tabs moves the selection indicator", () => {
  const run = session("tabs", start);
  const at = (svg) =>
    [1, 2, 3].filter((i) =>
      parts(svg).includes(`tab-item-${i}.selection-indicator`),
    );
  assert.deepEqual(at(drawn("tabs", run.snap()).svg), [1]);
  run.step({ intent: "navigate-next" });
  assert.deepEqual(at(drawn("tabs", run.snap()).svg), [2]);
});
