// Copyright 2026 Adobe. All rights reserved.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  a11yLines,
  blurStep,
  boundKeys,
  collectionAlt,
  collectionPlan,
  collectionRequest,
  hasFocus,
  blurSteps,
  keyDown,
  keyUp,
  paramIntents,
  spoken,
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

// The state graph is written by the site build (`behavior/<component>.graph.json`), not by the
// wasm module. Needs the CLI (DESIGN_DATA_CLI, or sdk/target/debug/design-data).
const cli =
  process.env.DESIGN_DATA_CLI ?? join(root, "sdk/target/debug/design-data");
const site = mkdtempSync(join(tmpdir(), "behavior-play-"));
execFileSync(
  cli,
  ["site", "--data-only", "--key-platform", "web", "--out", site],
  { cwd: root, stdio: "ignore" },
);
after(() => rmSync(site, { recursive: true, force: true }));
const prebuilt = (name) =>
  readJson(join(site, "behavior", `${name}.graph.json`));

test("the module draws no graph: the site build writes it", () => {
  const b = new Behavior(JSON.stringify(contractOf("checkbox")), JSON.stringify(patterns), "[]");
  assert.equal(b.graph, undefined);
  assert.equal(b.graphSvg, undefined);
  const svg = readFileSync(join(site, "behavior/checkbox.graph.svg"), "utf8");
  assert.match(svg, /^<svg[\s>]/);
  assert.match(svg, /data-node="unchecked"/);
});

test("the page's backend fetches the prebuilt graph of the open component", async () => {
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (u) => {
    const path = new URL(u).pathname;
    seen.push(path.slice(path.indexOf("/behavior/")));
    try {
      const body = readFileSync(join(site, path.slice(path.indexOf("behavior/"))), "utf8");
      return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body };
    } catch {
      return { ok: false, status: 404 };
    }
  };
  try {
    const { backend } = await import("../../../sdk/plugins/site/assets/backend.js");
    const got = await backend.behaviorGraph("checkbox");
    assert.deepEqual(got.graph, prebuilt("checkbox"));
    assert.equal(got.svg, readFileSync(join(site, "behavior/checkbox.graph.svg"), "utf8"));
    assert.deepEqual(seen.sort(), ["/behavior/checkbox.graph.json", "/behavior/checkbox.graph.svg"]);
    await assert.rejects(backend.behaviorGraph("no-such-component"), /HTTP 404/);
  } finally {
    globalThis.fetch = real;
  }
});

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

test("the current node and the last edge follow the snapshot", () => {
  const c = contractOf("checkbox");
  const b = new Behavior(JSON.stringify(c), JSON.stringify(patterns), "[]");
  const graph = prebuilt("checkbox");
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
  const graph = prebuilt("radio-group");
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

test("leaving the drive area mid-press cancels the press instead of leaving it down", () => {
  const file = fileOf("checkbox");
  const b = new Behavior(
    JSON.stringify(file.runner.contract),
    JSON.stringify(patterns),
    "[]",
  );
  const player = b.session("{}", JSON.stringify(bindings));
  const held = new Map();
  const send = (s) => player.step(JSON.stringify(s));
  const snap = () => JSON.parse(player.snapshot());
  send(focusStep(true));
  send(keyDown(held, { key: " ", code: "Space" }, keys));
  assert.equal(snap().facets.pressed, "true");
  const steps = blurSteps(held, false);
  assert.deepEqual(steps, [{ intent: "press-cancel" }, { intent: "blur" }]);
  steps.forEach(send);
  held.clear();
  assert.equal(snap().facets.pressed, "false");
  assert.equal(snap().options.isSelected ?? false, false);
  // Nothing held: only the blur.
  assert.deepEqual(blurSteps(new Map(), false), [{ intent: "blur" }]);
  assert.deepEqual(blurSteps(new Map(), true)[0], { intent: "press-cancel" });
});

test("a held key is released by its physical key, whatever the modifiers do", () => {
  const held = new Map();
  const down = keyDown(
    held,
    { key: "Home", code: "Home", ctrlKey: true },
    keys,
  );
  assert.deepEqual(down, { input: { key: "Control+Home", phase: "down" } });
  // The modifier was released first: the keyup names plain Home.
  assert.deepEqual(keyUp(held, { key: "Home", code: "Home" }), {
    input: { key: "Control+Home", phase: "up" },
  });
  assert.equal(keyUp(held, { key: "Home", code: "Home" }), null);
  assert.equal(keyDown(held, { key: "q", code: "KeyQ" }, keys), null);
});

test("intents that need a position or axis are found from the data", () => {
  assert.deepEqual([...paramIntents(contractOf("slider"), patterns)], ["move"]);
  assert.equal(paramIntents(contractOf("checkbox"), patterns).size, 0);
  // A contract with `ranges` (two axes) reads the step's axis for every adjust.
  const area = paramIntents(contractOf("color-area"), patterns);
  for (const i of ["increment", "decrement", "set-min", "set-max", "move"])
    assert.ok(area.has(i), i);
});

test("the live region says plain words", () => {
  const rows = keyRows(fileOf("checkbox"), bindings);
  const line = spoken(
    { input: { key: "Space", phase: "up" } },
    [{ change: { isSelected: true } }],
    rows,
    "checkbox, checked",
    "web",
  );
  assert.equal(line, "Space up, press-end, change, checkbox, checked");
  assert.doesNotMatch(line, /->|[{}]/);
});

// ---- collections drawn per item ---------------------------------------------------------
const component = (name) =>
  readJson(join(root, "packages/design-data/components", `${name}.json`));
const sessionOf = (name, start) => {
  const c = contractOf(name);
  const items = contracts.filter((x) => x.component === c.collection.item);
  const b = new Behavior(
    JSON.stringify(c),
    JSON.stringify(patterns),
    JSON.stringify(items),
  );
  const player = b.session(JSON.stringify(start), JSON.stringify(bindings));
  return {
    snap: () => JSON.parse(player.snapshot()),
    step: (s) => player.step(JSON.stringify(s)),
    file: { runner: { contract: c, items } },
  };
};
const itemsStart = {
  items: [{ isSelected: true }, {}, { isDisabled: true }],
  focused: 0,
};

test("a radio group's snapshot becomes slot fills of its item component", () => {
  const run = sessionOf("radio-group", itemsStart);
  const plan = collectionPlan(
    run.file.runner.contract,
    component("radio-group"),
    component("radio-button"),
  );
  assert.equal(plan.via, "slots");
  assert.deepEqual(collectionRequest(plan, run.snap()), {
    slots: {
      default: [
        {
          component: "radio-button",
          options: { label: "Radio button 1", isSelected: true },
        },
        { component: "radio-button", options: { label: "Radio button 2" } },
        {
          component: "radio-button",
          options: { label: "Radio button 3", isDisabled: true },
        },
      ],
    },
  });
  run.step({ intent: "navigate-next" });
  const fills = collectionRequest(plan, run.snap()).slots.default;
  assert.deepEqual(
    fills.map((f) => f.options.isSelected),
    [false, true, false],
  );
  assert.equal(
    collectionAlt("radio-group", plan, run.file, run.snap()),
    "radio group: Radio button 1; Radio button 2, checked, tab stop; Radio button 3, disabled",
  );
});

test("a tabs snapshot becomes the items option, with no interaction state", () => {
  const run = sessionOf("tabs", {
    items: [{ isSelected: true }, {}, { isDisabled: true }],
    focused: 0,
  });
  const plan = collectionPlan(run.file.runner.contract, component("tabs"));
  assert.equal(plan.via, "items");
  const req = collectionRequest(plan, run.snap());
  assert.deepEqual(req, {
    "opt.items": [
      { label: "Tab item 1", isSelected: true },
      { label: "Tab item 2" },
      { label: "Tab item 3", isDisabled: true },
    ],
  });
  assert.equal(
    collectionAlt("tabs", plan, run.file, run.snap()),
    "tabs: Tab item 1, selected, tab stop; Tab item 2; Tab item 3, disabled",
  );
  run.step({ intent: "navigate-next" });
  assert.equal(
    collectionAlt("tabs", plan, run.file, run.snap()),
    "tabs: Tab item 1; Tab item 2, selected, tab stop; Tab item 3, disabled",
  );
});

test("an item's own facets draw its state, limited to the allowed values", () => {
  const tabs = sessionOf("tabs", { items: [{}, {}, {}], focused: 0 });
  const plan = collectionPlan(tabs.file.runner.contract, component("tabs"));
  const states = () =>
    collectionRequest(plan, tabs.snap())["opt.items"].map((i) => i.state);
  assert.deepEqual(states(), [undefined, undefined, undefined]);
  tabs.step({ intent: "pointer-enter", item: 1 });
  assert.deepEqual(states(), [undefined, "hover", undefined]);
  tabs.step({ intent: "focus", via: "keyboard", item: 2 });
  assert.deepEqual(states(), [undefined, "hover", "keyboard-focus"]);
  // tabs has no `down`: the request must not carry a value the engine would reject
  tabs.step({ intent: "press-start", item: 1 });
  assert.equal(states()[1], undefined);
  const radio = sessionOf("radio-group", { items: [{}, {}], focused: 0 });
  const rplan = collectionPlan(
    radio.file.runner.contract,
    component("radio-group"),
    component("radio-button"),
  );
  radio.step({ intent: "press-start", item: 1 });
  const fills = collectionRequest(rplan, radio.snap()).slots.default;
  assert.deepEqual(
    fills.map((f) => f.state),
    [undefined, "down"],
  );
});

test("the roving item reads tab stop until a focus step, then focused", () => {
  const run = sessionOf("tabs", {
    items: [{ isSelected: true }, {}, {}],
    focused: 0,
  });
  const plan = collectionPlan(run.file.runner.contract, component("tabs"));
  const alt = (focused) =>
    collectionAlt("tabs", plan, run.file, run.snap(), focused);
  assert.equal(hasFocus([]), false);
  assert.equal(hasFocus([{ intent: "focus", via: "keyboard" }]), true);
  assert.equal(
    hasFocus([{ intent: "focus" }, { input: { key: "ArrowRight" } }]),
    true,
  );
  assert.equal(hasFocus([{ intent: "focus" }, { intent: "blur" }]), false);
  assert.equal(
    alt(hasFocus([])),
    "tabs: Tab item 1, selected, tab stop; Tab item 2; Tab item 3",
  );
  assert.equal(
    alt(hasFocus([{ intent: "focus" }])),
    "tabs: Tab item 1, selected, focused; Tab item 2; Tab item 3",
  );
});

test("item labels name the item, not the parent component", () => {
  const base = (name, item) =>
    collectionPlan(contractOf(name), component(name), item && component(item))
      .base;
  assert.equal(base("calendar"), "Day");
  assert.equal(base("breadcrumbs"), "Breadcrumb item");
  assert.equal(base("action-group", "action-button"), "Action button");
  assert.equal(base("radio-group", "radio-button"), "Radio button");
  assert.equal(base("accordion"), "Accordion item");
  assert.equal(base("side-navigation"), "Item");
});

test("a vector that starts with no items falls back to the plain drawing and text", () => {
  const run = sessionOf("tabs", {});
  const plan = collectionPlan(run.file.runner.contract, component("tabs"));
  assert.deepEqual(collectionRequest(plan, run.snap()), {});
  assert.equal(
    collectionAlt("tabs", plan, run.file, run.snap()),
    figureAlt("tabs", run.file, run.snap()),
  );
});

test("the drawing mechanism is read from the component's slots", () => {
  const how = (name, item) =>
    collectionPlan(contractOf(name), component(name), item && component(item))
      ?.via;
  assert.equal(how("accordion"), "items");
  assert.equal(how("side-navigation"), "items");
  assert.equal(how("segmented-control"), "items");
  assert.equal(how("radio-group", "radio-button"), "slots");
  assert.equal(how("radio-group"), undefined);
});
