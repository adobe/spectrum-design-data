// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  buildCheckLimits,
  ciCheckLimits,
  heavyCheckLimits,
  localCheckClass,
  localCheckLimits,
  reportCheckLimits,
  selectChecks,
  withApprovedTimeout,
  type CheckCommand,
} from "../scripts/checkRunner";
import {
  checkInventory,
  fileCheckInventory,
  runnerTypeCheck,
  studioRoot,
} from "../scripts/checkInventory";

const element: CheckCommand = {
  id: "element",
  command: process.execPath,
  args: [],
  scope: "element",
  resources: "small",
};
const broad: CheckCommand = {
  ...element,
  id: "broad",
  scope: "project",
  resources: "heavy",
};
assert.equal(localCheckClass([element]), "small");
assert.throws(() => localCheckClass([]), /at least one/);
assert.throws(() => localCheckClass([broad]), /scope approval/);
assert.throws(
  () => localCheckClass([broad], { projectApproved: true }),
  /--heavy-approved/,
);
assert.equal(
  localCheckClass([broad], { projectApproved: true, heavyApproved: true }),
  "heavy",
);
assert.throws(
  () => localCheckClass([{ ...element, resources: undefined }]),
  /unclassified/,
);
assert.throws(
  () =>
    localCheckClass(
      selectChecks([{ ...element, requires: ["broad"] }, broad], ["element"]),
    ),
  /scope approval/,
  "A prerequisite cannot smuggle broad work into an element selection.",
);
assert.equal(localCheckLimits.maxRssBytes, 512 * 1024 ** 2);
assert.equal(localCheckLimits.runTimeoutMs, 30_000);
assert.equal(heavyCheckLimits.maxRssBytes, 4 * 1024 ** 3);
assert.equal(heavyCheckLimits.runTimeoutMs, 180_000);
assert.equal(ciCheckLimits.runTimeoutMs, 3_600_000);
assert.equal(
  withApprovedTimeout(heavyCheckLimits, "heavy", undefined),
  heavyCheckLimits,
);
const longer = withApprovedTimeout(heavyCheckLimits, "heavy", 6);
assert.equal(longer.timeoutMs, 360_000);
assert.equal(longer.runTimeoutMs, 360_000);
assert.equal(longer.maxRssBytes, heavyCheckLimits.maxRssBytes);
assert.equal(heavyCheckLimits.timeoutMs, 180_000, "Defaults stay unchanged.");
assert.throws(
  () => withApprovedTimeout(localCheckLimits, "small", 6),
  /--heavy-approved/,
);
assert.throws(
  () => withApprovedTimeout(heavyCheckLimits, "heavy", 11),
  /1 to 10 minutes/,
);
assert.throws(
  () => withApprovedTimeout(heavyCheckLimits, "heavy", Number.NaN),
  /1 to 10 minutes/,
);

const buildSelection = selectChecks(
  [
    { ...broad, id: "analysis-wasm-build-sdk" },
    {
      ...broad,
      id: "package-build",
      requires: ["analysis-wasm-build-sdk"],
    },
  ],
  ["package-build"],
);
const buildApproval = {
  heavyApproved: true,
  projectApproved: true,
  buildMemoryApproved: true,
};
assert.equal(localCheckClass(buildSelection, buildApproval), "build");
assert.equal(
  localCheckClass(buildSelection, {
    heavyApproved: true,
    projectApproved: true,
  }),
  "heavy",
  "Production builds keep the ordinary budget without the explicit flag.",
);
assert.throws(
  () =>
    localCheckClass(buildSelection, {
      ...buildApproval,
      heavyApproved: false,
    }),
  /--heavy-approved/,
);
assert.throws(
  () =>
    localCheckClass(buildSelection, {
      ...buildApproval,
      projectApproved: false,
    }),
  /scope approval/,
);
for (const selection of [
  [element],
  [broad],
  [buildSelection[1]],
  [...buildSelection, element],
])
  assert.throws(
    () => localCheckClass(selection, buildApproval),
    /requires only package-build/,
  );
assert.throws(
  () => withApprovedTimeout(buildCheckLimits, "build", 6),
  /keeps its 180-second deadline/,
);
const reportApproval = {
  heavyApproved: true,
  projectApproved: true,
  reportMemoryApproved: true,
};
for (const id of ["analysis-snapshot-write", "analysis-snapshot-check"]) {
  const selection = [{ ...broad, id }];
  assert.equal(localCheckClass(selection, reportApproval), "report");
  assert.equal(
    localCheckClass(selection, {
      heavyApproved: true,
      projectApproved: true,
    }),
    "heavy",
  );
  assert.throws(
    () =>
      localCheckClass(selection, { ...reportApproval, heavyApproved: false }),
    /--heavy-approved/,
  );
  assert.throws(
    () =>
      localCheckClass(selection, { ...reportApproval, projectApproved: false }),
    /scope approval/,
  );
}
for (const selection of [
  [element],
  [broad],
  [{ ...broad, id: "analysis-snapshot-write" }, element],
])
  assert.throws(
    () => localCheckClass(selection, reportApproval),
    /requires only analysis-snapshot/,
  );
assert.equal(reportCheckLimits.maxRssBytes, 6 * 1024 ** 3);
assert.equal(reportCheckLimits.runTimeoutMs, 180_000);
assert.throws(
  () => withApprovedTimeout(reportCheckLimits, "report", 6),
  /heavy local checks/,
);
const ciReport = spawnSync(
  process.execPath,
  [
    "--import",
    import.meta.resolve("tsx"),
    "scripts/checks.ts",
    "--profile",
    "ci",
    "--list",
    "--report-memory-approved",
  ],
  {
    cwd: studioRoot,
    env: { ...process.env, CI: "true" },
    encoding: "utf8",
    timeout: 5000,
  },
);
assert.equal(ciReport.status, 1, ciReport.stderr);
assert.match(ciReport.stderr, /only for local analysis reports/);
const ciBuild = spawnSync(
  process.execPath,
  [
    "--import",
    import.meta.resolve("tsx"),
    "scripts/checks.ts",
    "--profile",
    "ci",
    "--list",
    "--build-memory-approved",
  ],
  {
    cwd: studioRoot,
    env: { ...process.env, CI: "true" },
    encoding: "utf8",
    timeout: 5000,
  },
);
assert.equal(ciBuild.status, 1, ciBuild.stderr);
assert.match(ciBuild.stderr, /only for local package builds/);

const files = fileCheckInventory([
  "scripts/checkRunner.ts",
  "tests/check-selection.ts",
]);
const lint = files.find((check) => check.id === "lint-files")!;
assert.deepEqual(lint.args, [
  "exec",
  "eslint",
  "scripts/checkRunner.ts",
  "tests/check-selection.ts",
  "--max-warnings",
  "0",
]);
const types = files.find((check) => check.id === "types-files")!;
assert(types.args.includes("--focused"));
assert.deepEqual(types.args.slice(-2), [
  "scripts/checkRunner.ts",
  "tests/check-selection.ts",
]);
assert.throws(() => fileCheckInventory([]), /one to sixteen/);
for (const path of [
  "../package.json",
  "src/**/*.ts",
  "node_modules/typescript/package.json",
  "reports/a.ts",
])
  assert.throws(() => fileCheckInventory([path]), /supported focused input/);
const inventory = checkInventory("/unused-output");
assert(inventory.every((check) => check.scope && check.resources));
assert.equal(
  inventory.find((check) => check.id === "scoped-style-acceptance")?.resources,
  "heavy",
);
assert.equal(
  inventory.find((check) => check.id === "app-types")?.scope,
  "project",
);
assert.equal(
  inventory.find((check) => check.id === "check-selection")?.resources,
  "small",
);
assert(
  !inventory.some((check) => check.id === "runner-types"),
  "Local typing does not duplicate comprehensive CI typing.",
);
assert(!runnerTypeCheck.args.includes("tsconfig.node.json"));
console.log(
  "Focused roots, explicit costs, prerequisite approval and separate local/CI budgets passed.",
);
