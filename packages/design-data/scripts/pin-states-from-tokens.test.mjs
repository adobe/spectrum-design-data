// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import assert from "node:assert/strict";
import { test } from "node:test";
import { plan, planFile, stateIds } from "./pin-states-from-tokens.mjs";

const component = {
  name: "switch",
  states: [{ name: "hover" }, { name: "down" }, { name: "keyboard-focus" }],
};
const tok = (state) => ({ name: { property: "content-color", state } });
const tokens = new Map([
  ["t-hover", tok(["hover"])],
  ["t-down", tok(["down"])],
  ["t-default", tok(["default"])],
  ["t-none", { name: { property: "content-color" } }],
  ["t-disabled", tok(["disabled"])],
  ["t-sel-hover", tok(["selected", "hover"])],
  ["t-sel-key", tok(["selected-key-focus"])],
  ["t-focus", tok(["focus"])],
  ["t-fvis", tok(["focus-visible"])],
  ["t-pressed", tok(["pressed"])],
  ["t-active", tok(["active"])],
  ["t-drag", tok(["dragged"])],
]);
const ctx = { component, tokens, legacyKey: false };
const rec = (ref, options, over = {}) => ({
  uuid: "u1",
  scope: { component: "switch", property: "content-color", options },
  $ref: ref,
  ...over,
});

test("stateIds splits like visual.rs state_ids", () => {
  assert.deepEqual(stateIds("hover"), ["hover"]);
  assert.deepEqual(stateIds("selected-key-focus"), [
    "selected",
    "keyboard-focus",
  ]);
  assert.deepEqual(stateIds("focus"), ["focus"]);
  assert.deepEqual(stateIds("focus-visible"), ["keyboard-focus"]);
  assert.deepEqual(stateIds("key-focus"), ["keyboard-focus"]);
  assert.deepEqual(stateIds("pressed"), ["down"]);
  assert.deepEqual(stateIds("active"), ["down"]);
});

test("a declared non-default state is pinned as an array", () => {
  const r = plan(rec("t-hover", undefined), ctx);
  assert.equal(r.status, "mechanical");
  assert.deepEqual(r.next[0].scope.options, { state: ["hover"] });
  assert.equal(r.next[0].uuid, "u1");
  const k = plan(rec("t-fvis", { size: "m" }), ctx);
  assert.deepEqual(k.next[0].scope.options, {
    size: "m",
    state: ["keyboard-focus"],
  });
  assert.deepEqual(plan(rec("t-pressed"), ctx).next[0].scope.options.state, [
    "down",
  ]);
});

test("focus stays focus: pinned when declared, reported when not", () => {
  const declares = {
    ...ctx,
    component: {
      ...component,
      states: [...component.states, { name: "focus" }],
    },
  };
  const r = plan(rec("t-focus"), declares);
  assert.equal(r.status, "mechanical");
  assert.deepEqual(r.next[0].scope.options.state, ["focus"]);
  const no = plan(rec("t-focus"), ctx);
  assert.equal(no.status, "judgement");
  assert.equal(no.rule, "undeclared state");
});

test("default and stateless tokens are never pinned", () => {
  assert.equal(plan(rec("t-default"), ctx).status, "ok");
  assert.equal(plan(rec("t-none"), ctx).status, "ok");
});

test("an undeclared state is reported", () => {
  const r = plan(rec("t-drag"), ctx);
  assert.equal(r.status, "judgement");
  assert.equal(r.rule, "undeclared state");
});

test("disabled pins isDisabled when declared; selected with other states is reported", () => {
  assert.equal(plan(rec("t-disabled"), ctx).rule, "undeclared option");
  const withOpt = {
    ...ctx,
    component: { ...component, options: { isDisabled: {} } },
  };
  const d = plan(rec("t-disabled"), withOpt);
  assert.equal(d.status, "mechanical");
  assert.equal(d.next[0].scope.options.isDisabled, true);
  assert.equal(
    plan(rec("t-disabled", { isDisabled: true }), withOpt).status,
    "ok",
  );
  assert.equal(
    plan(rec("t-disabled", { isDisabled: false }), withOpt).rule,
    "boolean differs",
  );
  const sel = plan(rec("t-sel-hover"), ctx);
  assert.equal(sel.status, "judgement");
  assert.equal(sel.rule, "partial");
  assert.equal(sel.next, null);
  assert.equal(plan(rec("t-sel-key"), ctx).status, "judgement");
});

test("a record pinning isSelected or isDisabled is reported", () => {
  const r = plan(rec("t-hover", { isSelected: true }), ctx);
  assert.equal(r.status, "judgement");
  assert.equal(r.rule, "pins selected/disabled");
});

test("a record whose state differs from the token is reported; a matching one is ok", () => {
  assert.equal(
    plan(rec("t-hover", { state: ["down"] }), ctx).status,
    "judgement",
  );
  assert.equal(plan(rec("t-hover", { state: ["hover"] }), ctx).status, "ok");
  assert.equal(plan(rec("t-hover", { state: "hover" }), ctx).status, "ok");
});

test("legacyKey, own-value and deprecated records are left alone", () => {
  assert.equal(
    plan(rec("t-hover", undefined, { legacyKey: "x" }), ctx).status,
    "skipped",
  );
  const own = { uuid: "u", scope: { component: "switch" }, value: 1 };
  assert.equal(plan(own, ctx).status, "skipped");
  const rows = planFile(
    [rec("t-hover", undefined, { lifecycle: { deprecatedIn: "1.0.0" } })],
    "switch",
    { components: new Map([["switch", component]]), tokens },
  );
  assert.equal(rows[0].status, "deprecated");
});

test("the plan is idempotent", () => {
  const first = plan(rec("t-hover"), ctx).next[0];
  assert.equal(plan(first, ctx).status, "ok");
});

test("staticColor comes only from a static variant with colorFamily white or black", () => {
  const sctx = {
    ...ctx,
    component: { ...component, options: { staticColor: {} } },
    tokens: new Map([
      ["s-white", { name: { variant: "static", colorFamily: "white" } }],
      ["s-black", { name: { variant: "static", colorFamily: "black" } }],
      [
        "s-tw",
        { name: { variant: "static", colorFamily: "transparent-white" } },
      ],
      ["s-tsw", { name: { colorFamily: "transparent-static-white" } }],
      ["n-white", { name: { colorFamily: "white" } }],
      ["n-var", { name: { variant: "accent", colorFamily: "white" } }],
    ]),
  };
  const pinned = (ref) => plan(rec(ref), sctx).next?.[0].scope.options;
  assert.deepEqual(pinned("s-white"), { staticColor: "white" });
  assert.deepEqual(pinned("s-black"), { staticColor: "black" });
  for (const ref of ["s-tw", "s-tsw", "n-white", "n-var"])
    assert.equal(plan(rec(ref), sctx).status, "ok", ref);
  assert.equal(
    plan(rec("s-white", { staticColor: "black" }), sctx).rule,
    "staticColor differs",
  );
  assert.equal(
    plan(rec("s-white", { staticColor: "white" }), sctx).status,
    "ok",
  );
});
