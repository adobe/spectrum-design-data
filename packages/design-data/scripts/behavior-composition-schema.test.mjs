/*
Copyright 2026 Adobe. All rights reserved.
This file is licensed to you under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License. You may obtain a copy
of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.
*/

// The composition fields of a vector (`start.composed`, a step's `in`, `expect.composed`) as the
// behavior schema accepts and rejects them. The runner does not re-check these.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import Ajv2020 from "ajv/dist/2020.js";

const require = createRequire(import.meta.url);
const specDir = dirname(
  require.resolve("@adobe/design-data-spec/package.json"),
);
const read = (f) =>
  JSON.parse(readFileSync(join(specDir, "schemas", f), "utf-8"));
const ajv = new Ajv2020({ strict: false, allErrors: true });
ajv.addSchema(read("behavior-bindings.schema.json"));
const validate = ajv.compile(read("behavior.schema.json"));

const doc = (vector) => ({
  component: "date-picker",
  state: ["isOpen"],
  facets: { open: { from: "isOpen", values: { false: false, true: true } } },
  composes: { calendar: { component: "calendar" } },
  vectors: [{ name: "v", steps: [{ intent: "trigger" }], ...vector }],
});

test("a composing vector with start.composed, in steps (intent, input, tick) and composed expectations is valid", () => {
  const d = doc({
    start: {
      isOpen: true,
      composed: { calendar: { items: [{}, {}], focused: 1 } },
    },
    steps: [
      { intent: "navigate-next", in: "calendar" },
      { input: { key: "ArrowRight", phase: "down", in: "calendar" } },
      { tick: { ms: 500 }, in: "calendar" },
    ],
    expect: [{ after: 1, composed: { calendar: { focused: 1 } } }],
  });
  assert.ok(validate(d), JSON.stringify(validate.errors));
});

test("the schema rejects a non-object start.composed alias, a non-string in and a non-object composed expectation", () => {
  for (const v of [
    { start: { composed: { calendar: 5 } } },
    { steps: [{ intent: "navigate-next", in: 5 }] },
    { steps: [{ tick: { ms: 5 }, in: 5 }] },
    { expect: [{ after: 1, composed: { calendar: 5 } }] },
  ]) {
    assert.ok(!validate(doc(v)), JSON.stringify(v));
  }
});

test("a transition `on` is an intent or one `alias.event` with lowercase dash names", () => {
  const withOn = (on) => ({
    ...doc({}),
    vectors: [],
    transitions: [{ on, do: {}, emit: "e" }],
  });
  for (const on of ["activate", "calendar.change", "a-1.b2"]) {
    assert.ok(
      validate(withOn(on)),
      `${on}: ${JSON.stringify(validate.errors)}`,
    );
  }
  for (const on of [
    "a.b.c",
    "Calendar.change",
    "calendar.",
    ".change",
    "1a.b",
  ]) {
    assert.ok(!validate(withOn(on)), on);
  }
});

test("the top-level `intents` list takes unique names and nothing else", () => {
  const withIntents = (intents) => ({ component: "switch", intents });
  assert.equal(validate(withIntents(["choose"])), true);
  assert.equal(validate(withIntents([])), true);
  for (const bad of [["choose", "choose"], "choose", ["not a name"], ["Choose"], [1]]) {
    assert.equal(validate(withIntents(bad)), false, JSON.stringify(bad));
  }
});
