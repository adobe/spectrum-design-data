// Copyright 2026 Adobe. All rights reserved.
// A clamped Auto padding reads as one plain message for the padding group, not one per field.
import assert from "node:assert/strict";
import { dividedErrors } from "../src/components/fields/dividedErrors";
import { centerInMinHeight } from "../src/features/structures/resolution";

assert.equal(
  centerInMinHeight(12, 18, "Medium").issue,
  "Content (18px) is taller than Min height (12px), so Auto padding is 0 at Medium.",
);
assert.equal(centerInMinHeight(32, 18, "Medium").issue, undefined);

const clamp = centerInMinHeight(12, 18, "Medium").issue;
// Top and bottom share the clamp; left and right are fine.
const same = dividedErrors([clamp, undefined, clamp, undefined]);
assert.equal(same.shared, clamp);
assert.deepEqual(
  same.individual,
  [undefined, undefined, undefined, undefined],
  "The shared field already says it, so no field repeats it",
);
const visible = [same.shared, ...same.individual].filter(Boolean);
assert.equal(visible.length, 1, "Exactly one visible message");

// A different problem on one field is still shown on that field.
const other =
  "The linked token is unavailable or belongs to another foundation.";
const mixed = dividedErrors([clamp, other, clamp, undefined]);
assert.equal(mixed.shared, clamp);
assert.deepEqual(mixed.individual, [undefined, other, undefined, undefined]);

assert.deepEqual(dividedErrors([undefined, undefined, undefined, undefined]), {
  shared: undefined,
  individual: [undefined, undefined, undefined, undefined],
});

console.log("divided-padding-errors passed");
