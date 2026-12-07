// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAllowlist,
  batchCase,
  NODE_FIELDS,
  firstDiff,
  parseAllowlist,
  splitBlocks,
} from "./sheet-vs-batch.mjs";

const scene = (fill) => ({
  width: 10,
  height: 5,
  nodes: [{ part: "a", kind: "box", x: 0, y: 0, w: 10, h: 5, fill, tokens: [{ relationship: { uuid: fill } }] }],
});

test("firstDiff ignores token and relationship metadata, finds resolved values", () => {
  assert.equal(firstDiff(scene("red"), { ...scene("red"), nodes: [{ ...scene("red").nodes[0], tokens: [] }] }), null);
  assert.match(firstDiff(scene("red"), scene("blue")), /^nodes\[a\]\.fill: "red" -> "blue"$/);
});

test("batchCase flattens mode", () => {
  const c = batchCase({ component: "x", mode: { colorScheme: "dark", scale: "mobile" } }, "i");
  assert.deepEqual(c, { component: "x", id: "i", colorScheme: "dark", scale: "mobile" });
});

const d = (block, diff = "x") => ({ component: "menu", block, diff });
const allow = [{ component: "menu", block: "b1", diff: "x", reason: "known" }];

test("allowlisted divergence passes", () => {
  const r = applyAllowlist([d("b1")], new Set(["menu / b1"]), allow);
  assert.equal(r.fresh.length + r.stale.length, 0);
});

test("a new divergence fails", () => {
  const r = applyAllowlist([d("b1"), d("b2")], new Set(["menu / b1", "menu / b2"]), allow);
  assert.deepEqual(r.fresh.map((x) => x.block), ["b2"]);
});

test("a stale entry (checked, agrees) fails; an unchecked entry does not", () => {
  assert.equal(applyAllowlist([], new Set(["menu / b1"]), allow).stale.length, 1);
  assert.equal(applyAllowlist([], new Set(), allow).stale.length, 0);
});

test("parseAllowlist requires a reason", () => {
  assert.throws(() => parseAllowlist('[{"component":"a","block":"b","diff":"d","reason":""}]'));
});

test("an allowlisted block with a different first diff is a new divergence", () => {
  const r = applyAllowlist([d("b1", "width: 1 -> 2")], new Set(["menu / b1"]), allow);
  assert.equal(r.fresh.length, 1);
  assert.equal(r.stale.length, 0);
});

test("parseAllowlist requires a diff", () => {
  assert.throws(() => parseAllowlist('[{"component":"a","block":"b","reason":"r"}]'));
});

test("splitBlocks counts blocks without a request or scene", () => {
  const ok = { render: { request: {}, scene: {} } };
  const r = splitBlocks([ok, { render: { scene: {} } }, { id: "t" }, ok]);
  assert.equal(r.checkable.length, 2);
  assert.equal(r.skipped, 2);
});

test("NODE_FIELDS lists every resolved field and each one is compared", () => {
  assert.deepEqual(NODE_FIELDS, [
    "kind", "x", "y", "w", "h", "fill", "stroke", "stroke_width", "radius", "radii",
    "text", "font_size", "font_weight", "color",
  ]);
  const base = { part: "a", kind: "box", x: 0, y: 0, w: 1, h: 1, fill: "f", stroke: "s", stroke_width: 1, radius: 1, radii: [1], text: "t", font_size: 1, font_weight: 1, color: "c" };
  for (const f of NODE_FIELDS) {
    const other = { ...base, [f]: "changed" };
    const diff = firstDiff({ width: 1, height: 1, nodes: [base] }, { width: 1, height: 1, nodes: [other] });
    assert.match(diff, new RegExp(`^nodes\\[a\\]\\.${f}: `), f);
  }
});
