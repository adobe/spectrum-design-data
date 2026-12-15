// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  branchNameError,
  formatBranchName,
  trimBranchName,
} from "../src/state/view/branchName";

// Straightforward swaps happen while typing.
assert.equal(formatBranchName("My New Branch"), "my-new-branch");
assert.equal(formatBranchName("Café  Crème"), "cafe-creme");
assert.equal(formatBranchName("snake_case name"), "snake-case-name");
assert.equal(formatBranchName("a - b"), "a-b");
assert.equal(formatBranchName("feature//x..y"), "feature/x.y");
assert.equal(formatBranchName("fix/#12+more"), "fix/#12+more");

// Ends Git rejects are trimmed on Create, not reported.
assert.equal(trimBranchName("-/.feature/x./-"), "feature/x");
assert.equal(branchNameError("feature/", []), null);
assert.equal(branchNameError("-feature.", []), null);

// Characters with no obvious replacement are reported, and each only once.
assert.equal(
  branchNameError("what?is~this?", []),
  "Branch names can't include “?”, “~”.",
);
assert.match(branchNameError("tab\u0007", []) ?? "", /control characters/);
assert.match(branchNameError("a@{b", []) ?? "", /“@\{”/);
assert.match(branchNameError("@", []) ?? "", /on its own/);
assert.match(branchNameError("feature/.hidden", []) ?? "", /start with a dot/);
assert.match(branchNameError("feature/x.lock", []) ?? "", /\.lock/);
assert.match(branchNameError("main/", ["main"]) ?? "", /already exists/);
assert.equal(branchNameError("feature/new-work", ["main"]), null);

console.log("branch-name: ok");
