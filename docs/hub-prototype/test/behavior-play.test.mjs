// Copyright 2026 Adobe. All rights reserved.

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  a11yLines,
  blurStep,
  boundKeys,
  diagramIndex,
  edgeOf,
  figureAlt,
  focusStep,
  intentButtons,
  intentsOf,
  keyName,
  keyRows,
  keyStep,
  logLine,
  nodeOf,
  pointerStep,
} from "../../../sdk/plugins/site/assets/behavior-play.js";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const data = join(root, "packages/design-data/behaviors");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const jsonFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => join(dir, f));
const contracts = jsonFiles(data).map(readJson);
const patterns = jsonFiles(join(data, "patterns")).map(readJson);
const bindings = readJson(join(data, "bindings/web.json"));
const { Behavior } = createRequire(import.meta.url)(
  "../../../sdk/wasm-behavior/pkg/node/design_data_wasm_behavior.js",
);

const contractOf = (name) => contracts.find((c) => c.component === name);
const fileOf = (name) => {
  const contract = contractOf(name);
  const items = contracts.filter(
    (c) => c.component === contract.collection?.item,
  );
  return {
    parts: Object.fromEntries(
      Object.entries(contract.parts).map(([k, p]) => [k, p.role ?? null]),
    ),
    stateNames: {
      hovered: "hover",
      pressed: "down",
      focusVisible: "keyboard-focus",
    },
    runner: { contract, items, start: {} },
  };
};

const keys = boundKeys(bindings);

test("key events become input steps only for keys the platform binds", () => {
  assert.equal(keyName({ key: " " }), "Space");
  assert.equal(keyName({ key: "Home", ctrlKey: true }), "Control+Home");
  assert.equal(keyName({ key: "PageUp", shiftKey: true }), "Shift+PageUp");
  assert.deepEqual(keyStep({ key: " " }, "down", keys), {
    input: { key: "Space", phase: "down" },
  });
  assert.equal(keyStep({ key: "q" }, "down", keys), null);
  assert.equal(keyStep({ key: " " }, "down", boundKeys(null)), null);
});

test("pointer and focus gestures map to intent steps", () => {
  assert.deepEqual(pointerStep("enter"), { intent: "pointer-enter" });
  assert.deepEqual(pointerStep("down"), { intent: "press-start" });
  assert.deepEqual(pointerStep("up"), { intent: "press-end" });
  assert.deepEqual(pointerStep("cancel"), { intent: "press-cancel" });
  assert.deepEqual(pointerStep("leave"), { intent: "pointer-leave" });
  assert.deepEqual(focusStep(true), { intent: "focus", via: "keyboard" });
  assert.deepEqual(focusStep(false), { intent: "focus" });
  assert.deepEqual(blurStep(), { intent: "blur" });
});

test("intents come from the contract and the patterns it extends", () => {
  const got = intentsOf(contractOf("checkbox"), patterns);
  for (const i of [
    "activate",
    "press-start",
    "press-end",
    "pointer-enter",
    "focus",
    "blur",
  ])
    assert.ok(got.includes(i), i);
  const labels = intentButtons(["focus", "activate"]).map((b) => b.label);
  assert.deepEqual(labels, ["focus (keyboard)", "focus (pointer)", "activate"]);
});

test("the keyboard map labels each key with its platform", () => {
  const rows = keyRows(fileOf("checkbox"), bindings);
  assert.deepEqual(
    rows.map((r) => [r.label, r.down, r.up]),
    [["Space (web)", ["press-start"], ["press-end"]]],
  );
  assert.deepEqual(keyRows(fileOf("checkbox"), null), []);
});

test("driving a checkbox with Space toggles it, and the panels match the runner snapshot", () => {
  const file = fileOf("checkbox");
  const b = new Behavior(
    JSON.stringify(file.runner.contract),
    JSON.stringify(patterns),
    "[]",
  );
  const player = b.session("{}", JSON.stringify(bindings));
  const rows = keyRows(file, bindings);
  const snap = () => JSON.parse(player.snapshot());
  const step = (s) => {
    const raised = JSON.parse(player.step(JSON.stringify(s)));
    return { raised, log: logLine(s, raised, rows, "web") };
  };

  assert.equal(snap().facets.checked, "unchecked");
  step(focusStep(true));
  const down = step(keyStep({ key: " " }, "down", keys));
  assert.equal(down.log, "Space (web) key down -> press-start");
  assert.equal(snap().facets.pressed, "true");
  const up = step(keyStep({ key: " " }, "up", keys));
  assert.equal(
    up.log,
    "Space (web) key up -> press-end -> change {isSelected: true, isIndeterminate: false}",
  );
  const after = snap();
  assert.equal(after.facets.checked, "checked");
  assert.equal(after.options.isSelected, true);
  assert.ok(
    a11yLines(file, after).some(
      (l) =>
        l.startsWith("box (role checkbox):") &&
        l.includes('aria-checked="true"'),
    ),
  );
  assert.ok(
    a11yLines(file, after).some((l) => /box is focusable \(tab stop\)/.test(l)),
  );
  assert.equal(
    figureAlt("checkbox", file, after),
    "checkbox, checked, keyboard focus",
  );
  assert.equal(step(blurStep()).log, "blur");
  assert.equal(figureAlt("checkbox", file, snap()), "checkbox, checked");
});

test("an unbound key reaches no step and an unhandled intent is an error the page can name", () => {
  const b = new Behavior(
    JSON.stringify(contractOf("checkbox")),
    JSON.stringify(patterns),
    "[]",
  );
  const player = b.session("{}", JSON.stringify(bindings));
  assert.throws(
    () => player.step(JSON.stringify({ intent: "nope" })),
    /does not handle intent 'nope'/,
  );
});

// Rewrites the svg's drawn children (no title, no defs) as the page sees them.
const tagsOf = (svg) =>
  [
    ...svg
      .replace(/<title>.*?<\/title>/, "")
      .replace(/<defs>.*<\/defs>/, "")
      .matchAll(/<(path|rect|text|circle)\b/g),
  ].map((m) => m[1]);

// The drawn children with the text of each `text`, to check labels against their edges.
const textsOf = (svg) =>
  [
    ...svg
      .replace(/<title>.*?<\/title>/, "")
      .replace(/<defs>.*<\/defs>/, "")
      .matchAll(/<(path|rect|text|circle)\b[^>]*?(?:\/>|>([^<]*)<\/text>)/g),
  ].map((m) => m[2] ?? "");

test("every contract's graphSvg pairs node by node and edge by edge with graph()", () => {
  let checked = 0;
  for (const c of contracts) {
    const items = contracts.filter((x) => x.component === c.collection?.item);
    let b;
    try {
      b = new Behavior(
        JSON.stringify(c),
        JSON.stringify(patterns),
        JSON.stringify(items),
      );
    } catch {
      continue;
    }
    const graph = JSON.parse(b.graph(200, 12));
    const index = diagramIndex(graph, tagsOf(b.graphSvg(200, 12)));
    assert.ok(index, `${c.component}: the svg does not follow the graph order`);
    assert.equal(index.nodes.length, graph.nodes.length);
    const texts = textsOf(b.graphSvg(200, 12)).map((t) =>
      t.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&"),
    );
    graph.nodes.forEach((n, i) =>
      assert.equal(
        texts[index.nodes[i] + 1],
        n.label,
        `${c.component} node ${i}`,
      ),
    );
    graph.edges.forEach((e, i) => {
      const [first, second] = index.edges[i].labels.map((l) => texts[l]);
      assert.ok(first.includes(e.intent), `${c.component} edge ${i}: ${first}`);
      if (second !== undefined) assert.equal(second, `[${e.guard}]`);
    });
    checked++;
  }
  assert.ok(checked > 20, `only ${checked} contracts checked`);
});

test("the current node and the last edge follow the snapshot", () => {
  const c = contractOf("checkbox");
  const b = new Behavior(JSON.stringify(c), JSON.stringify(patterns), "[]");
  const graph = JSON.parse(b.graph(200, 12));
  const player = b.session("{}", JSON.stringify(bindings));
  const at = () => nodeOf(graph, JSON.parse(player.snapshot()));
  const first = at();
  assert.equal(graph.nodes[first].id, "unchecked");
  const s = { intent: "activate" };
  const raised = JSON.parse(player.step(JSON.stringify(s)));
  const edge = edgeOf(graph, first, at(), s, raised);
  assert.equal(graph.nodes[at()].id, "checked");
  assert.deepEqual(
    [graph.edges[edge].from, graph.edges[edge].to, graph.edges[edge].intent],
    ["unchecked", "checked", "activate"],
  );
  assert.equal(edgeOf(graph, -1, at(), s, raised), -1);
});

test("a switch snapshot is a text alternative and ARIA lines", () => {
  const file = fileOf("switch");
  const b = new Behavior(
    JSON.stringify(file.runner.contract),
    JSON.stringify(patterns),
    "[]",
  );
  const player = b.session("{}", JSON.stringify(bindings));
  player.step(JSON.stringify({ intent: "activate" }));
  const snap = JSON.parse(player.snapshot());
  assert.equal(figureAlt("switch", file, snap), "switch, checked");
  assert.ok(
    a11yLines(file, snap).some((l) => l.includes('aria-checked="true"')),
  );
});

test("an inline collection item's intents and roles count, and absent attributes are not listed", () => {
  const tabs = contractOf("tabs");
  assert.ok(intentsOf(tabs, patterns).includes("activate"));
  const inline = {
    collection: { item: { parts: { box: { role: "checkbox" } } } },
  };
  assert.deepEqual(
    keyRows({ runner: { contract: inline } }, bindings).map((r) => r.key),
    ["Space"],
  );
  const lines = a11yLines(
    { parts: { thumb: "slider" }, runner: { contract: { parts: {} } } },
    { aria: { thumb: { "aria-valuenow": "50", "aria-orientation": null } } },
  );
  assert.deepEqual(lines, ['thumb (role slider): aria-valuenow="50"']);
});

test("a collection's node follows its per-item facets", () => {
  const file = fileOf("radio-group");
  const b = new Behavior(
    JSON.stringify(file.runner.contract),
    JSON.stringify(patterns),
    JSON.stringify(file.runner.items),
  );
  const graph = JSON.parse(b.graph(200, 12));
  const start = {
    orientation: "vertical",
    items: [{ isSelected: true }, {}, {}],
  };
  const player = b.session(JSON.stringify(start), JSON.stringify(bindings));
  const at = () => nodeOf(graph, JSON.parse(player.snapshot()));
  const first = at();
  assert.ok(first >= 0);
  player.step(JSON.stringify(keyStep({ key: "ArrowDown" }, "down", keys)));
  const second = at();
  assert.ok(second >= 0 && second !== first);
  assert.notDeepEqual(graph.nodes[first].items, graph.nodes[second].items);
});
