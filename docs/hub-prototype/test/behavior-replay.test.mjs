// Copyright 2026 Adobe. All rights reserved.

import test from "node:test";
import assert from "node:assert/strict";
import {
  altText,
  announcement,
  stepOptions,
  stepRows,
  stepStates,
  stepText,
} from "../../../sdk/plugins/site/assets/behavior-replay.js";

const file = {
  stateNames: {
    hovered: "hover",
    pressed: "down",
    focusVisible: "keyboard-focus",
  },
};
const step = {
  step: { input: { key: "Space", phase: "down" } },
  options: { isSelected: true, direction: "ltr" },
  interaction: { hovered: true, pressed: false, focusVisible: true },
  facets: {
    checked: "checked",
    disabled: "false",
    hovered: "true",
    focusVisible: "true",
  },
  aria: { box: { "aria-checked": "true" } },
  raised: [{ change: { isSelected: true } }],
  expect: [
    {
      after: 1,
      facets: { checked: "checked" },
      aria: { "aria-checked": "true" },
      emit: [{ change: { isSelected: true } }],
    },
  ],
};

test("states are the flags that are on, named by the registry mapping", () => {
  assert.deepEqual(stepStates(file, step), ["hover", "keyboard-focus"]);
});

test("only options the recipe has become request keys", () => {
  assert.deepEqual(stepOptions(step, { options: { isSelected: {} } }), {
    "opt.isSelected": true,
  });
});

test("keys carry their platform", () => {
  assert.equal(stepText(step, "web"), "Space (web) key down");
  assert.equal(
    stepText({ step: { intent: "focus", via: "keyboard" } }),
    "focus (keyboard)",
  );
});

test("the text alternative names the facets and the shown states", () => {
  assert.equal(
    altText("checkbox", file, step),
    "checkbox, checked, hover, keyboard focus",
  );
});

test("rows pair expected with actual and mark a mismatch", () => {
  assert.ok(stepRows(step).every((r) => r.ok));
  const bad = { ...step, facets: { ...step.facets, checked: "unchecked" } };
  assert.deepEqual(
    stepRows(bad)
      .filter((r) => !r.ok)
      .map((r) => r.what),
    ["facet checked"],
  );
});

test("a passing vector's rows all pass, even where the emit lists fewer options", () => {
  const listed = { ...step, raised: [{ change: {} }] };
  assert.ok(stepRows(listed).some((r) => !r.ok));
  assert.ok(stepRows(listed, true).every((r) => r.ok));
});

test("the live region says what the step did, the state it left and the status", () => {
  const vector = { status: "pass", platform: "web", steps: [step, step] };
  assert.equal(announcement("checkbox", file, vector, 0), "Start: pass");
  assert.equal(
    announcement("checkbox", file, vector, 1),
    "Step 1 of 2: Space (web) key down. checkbox, checked, hover, keyboard focus. pass.",
  );
  assert.equal(
    announcement("checkbox", file, { ...vector, status: "not-applicable" }, 2),
    "Step 2 of 2: Space (web) key down. not-applicable.",
  );
});
