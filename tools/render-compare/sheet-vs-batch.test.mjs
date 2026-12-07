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
  firstDiff,
  parseAllowlist,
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

const d = (block) => ({ component: "menu", block, diff: "x" });
const allow = [{ component: "menu", block: "b1", reason: "known" }];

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
  assert.throws(() => parseAllowlist('[{"component":"a","block":"b","reason":""}]'));
});
