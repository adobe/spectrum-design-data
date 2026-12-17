// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Makes docs/studio-manifest-mapping.md executable: the section 2 worked example is extracted into a
// scratch platforms/studio (outside the repo), run through the commands the guide states, and every row
// of the section 5 limits table has a probe asserting today's documented outcome. Needs
// `moon run sdk:build` first (or DESIGN_DATA_CLI=<path>).

import assert from "node:assert/strict";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const cli =
  process.env.DESIGN_DATA_CLI || join(repo, "sdk/target/debug/design-data");
const guide = readFileSync(
  join(repo, "docs/studio-manifest-mapping.md"),
  "utf8"
);
const FOUNDATION_UUID = "bf24d15e-ad86-4b6a-a9e0-e8fd49a5ae30";

// A backticked path on its own line, then the fenced json block right below it.
const examples = {};
const layoutHint =
  "docs/studio-manifest-mapping.md section 2: each example must be a backticked file name on its own line, a blank line, then a ```json fenced block";
for (const m of guide.matchAll(
  /^`([^`\n]+\.json)`\n\n```json\n([\s\S]*?)\n```/gm
)) {
  try {
    examples[m[1]] = JSON.parse(m[2]);
  } catch (e) {
    throw new Error(
      `${layoutHint}. The block for ${m[1]} is not valid JSON: ${e.message}`
    );
  }
}
if (Object.keys(examples).length === 0) {
  throw new Error(`No example blocks found in ${layoutHint}.`);
}

// First cell of each row of the "5. Open limits" table.
const limitRows = (guide.split(/^## 5\. Open limits[^\n]*\n/m)[1] ?? "")
  .split("\n")
  .filter((l) => l.startsWith("|"))
  .slice(2)
  .map((l) => l.split("|")[1].trim());

const run = (args, cwd) =>
  new Promise((resolve) => {
    execFile(
      cli,
      args,
      { cwd, encoding: "utf8", maxBuffer: 1 << 28 },
      (error, stdout, stderr) =>
        resolve({ status: error ? error.code : 0, out: stdout + stderr })
    );
  });

// A scratch repo root with the guide's example written to platforms/studio and registered.
function makeTree(mutate = () => {}) {
  const root = mkdtempSync(join(tmpdir(), "studio-guide-"));
  cpSync(
    join(repo, "packages/design-data"),
    join(root, "packages/design-data"),
    { recursive: true }
  );
  cpSync(
    join(repo, "packages/design-data-spec/schemas"),
    join(root, "packages/design-data-spec/schemas"),
    { recursive: true }
  );
  writeFileSync(
    join(root, ".design-data.toml"),
    '[platforms]\nstudio = "platforms/studio/manifest.json"\n'
  );
  const files = structuredClone(examples);
  mutate(files);
  for (const [name, body] of Object.entries(files)) {
    const path = join(root, "platforms/studio", name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(body, null, 2));
  }
  return root;
}

const validate = (root) =>
  run(
    ["validate-manifest", "--manifest", "platforms/studio/manifest.json"],
    root
  );
const ACTION_BUTTON_UUID = "53312f10-12fd-4d95-a70d-28a010d53474";
const T = "extensions/tokens/studio-new.tokens.json";
const C = "extensions/components/rating-studio.json";

// Each probe: the limit row it covers, a mutation of the worked example, and today's outcome.
// `fails` true means a non-zero exit whose output contains `text`; false means exit 0 with `text`.
const probes = [
  {
    limit: "Collision is an error",
    fails: true,
    text: "MANIFEST-008",
    mutate: (f) => {
      f[T].push({
        ...f[T][0],
        name: { property: "studio-dup" },
        uuid: FOUNDATION_UUID,
      });
    },
  },
  {
    limit: "Duplicate target warns",
    fails: false,
    text: "MANIFEST-012",
    mutate: (f) => {
      f["manifest.json"].overrides.push({
        target: FOUNDATION_UUID,
        value: "7px",
      });
    },
  },
  {
    limit: "`reason` is accepted",
    fails: false,
    text: "is valid",
    variants: [
      (f) => {
        f["manifest.json"].overrides[0].reason = "why";
      },
      (f) => {
        f[T][0].reason = "why";
      },
      (f) => {
        f["extensions/relationships/rating-studio.json"][0].reason = "why";
      },
      (f) => {
        f[C].reason = "why";
      },
      (f) => {
        f["extensions/mode-sets/interface-level.json"].reason = "why";
      },
    ],
  },
  {
    limit: "Rename is accepted",
    fails: false,
    text: "is valid",
    variants: [
      (f) => {
        f["manifest.json"].overrides[0].name = {
          property: "corner-radius",
          shape: "studio-pill",
        };
      },
      (f) => {
        const o = f["manifest.json"].overrides[0];
        o.name = { property: "corner-radius", shape: "studio-pill" };
        o.value = "9px";
      },
    ],
  },
  {
    limit: "Rename to a taken name is an error",
    fails: true,
    text: "MANIFEST-013",
    mutate: (f) => {
      f["manifest.json"].overrides[0].name = {
        property: "corner-radius",
        scaleIndex: 200,
      };
    },
  },
  {
    limit: "New registry terms are accepted",
    fails: false,
    text: "is valid",
    mutate: (f) => {
      f["extensions/registry/states.json"] = {
        values: [{ id: "long-pressed", label: "Long pressed" }],
      };
    },
  },
  {
    limit: "Unknown mode value warns",
    fails: false,
    text: "MANIFEST-014",
    mutate: (f) => {
      f[T][1].name.interfaceLevel = "nope";
    },
  },
  {
    limit: "Replace without `op` warns",
    fails: false,
    text: "MANIFEST-016",
    variants: [
      (f) => {
        f["extensions/components/action-button.json"] = {
          ...f[C],
          name: "action-button",
        };
      },
    ],
  },
  {
    limit: "A real foundation field needs `op: replace`",
    fails: false,
    text: "MANIFEST-016",
    mutate: (f) => {
      f["extensions/fields/alignment.json"] = {
        ...JSON.parse(
          readFileSync(
            join(repo, "packages/design-data/fields/alignment.json"),
            "utf8"
          )
        ),
        description: "Studio alignment",
      };
    },
  },
  {
    limit: "`op: replace` is accepted",
    fails: false,
    text: "is valid",
    absent: "MANIFEST-016",
    mutate: (f) => {
      f["extensions/components/action-button.json"] = {
        ...f[C],
        name: "action-button",
        op: "replace",
      };
    },
  },
  {
    limit: "Same-name component warns",
    fails: false,
    text: "MANIFEST-012",
    mutate: (f) => {
      f["extensions/components/rating-studio-copy.json"] = f[C];
    },
  },
  {
    limit: "Component rename is accepted",
    fails: false,
    text: "is valid",
    absent: "MANIFEST-01",
    mutate: (f) => {
      f["extensions/components/action-button.json"] = {
        op: "rename",
        uuid: ACTION_BUTTON_UUID,
        name: "studio-action-button",
        basis: { name: "action-button" },
        reason: "Studio ships it under this name",
      };
    },
  },
  {
    limit: "Component rename needs a foundation uuid",
    fails: true,
    text: "MANIFEST-013",
    variants: [
      (f) => {
        f["extensions/components/action-button.json"] = {
          op: "rename",
          uuid: "00000000-0000-4000-8000-000000000000",
          name: "studio-action-button",
        };
      },
      (f) => {
        f["extensions/components/action-button.json"] = {
          op: "rename",
          uuid: ACTION_BUTTON_UUID,
          name: "button",
        };
      },
    ],
  },
  {
    limit: "Foundation mode-set rename is refused",
    fails: true,
    text: "MANIFEST-013",
    mutate: (f) => {
      f["extensions/mode-sets/color-scheme.json"] = {
        op: "rename",
        uuid: "b611028c-2f56-4ffd-9a56-38eefb60673d",
        name: "colorMode",
      };
    },
  },
  {
    limit: "Platform id not registered",
    fails: false,
    text: "platform-implementations",
    mutate: (f) => {
      f["manifest.json"].platform = "unregistered-x";
    },
  },
];

describe("studio mapping guide", { concurrency: true }, () => {
  test("worked example validates, passes doctor and queries back", async () => {
    assert.deepEqual(Object.keys(examples).sort(), [
      "extensions/components/rating-studio.json",
      "extensions/mode-sets/interface-level.json",
      "extensions/relationships/rating-studio.json",
      T,
      "manifest.json",
    ]);
    const root = makeTree();
    try {
      const v = await validate(root);
      assert.equal(v.status, 0, v.out);
      assert.match(v.out, /manifest\.json is valid/);
      const d = await run(["platform", "doctor", "--platform", "studio"], root);
      assert.equal(d.status, 0, d.out);
      assert.match(d.out, /ok/);
      const q = await run(
        [
          "query",
          "--platform",
          "studio",
          "--filter",
          "property=studio-accent-radius",
          "--detail",
          "full",
          "--format",
          "json",
        ],
        root
      );
      assert.equal(q.status, 0, q.out);
      assert.ok(q.out.includes(examples[T][0].uuid), q.out);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("every limits row has a probe and every probe has a row", () => {
    const covered = probes.map((p) => p.limit);
    const notProbed = [];
    assert.deepEqual(
      [...covered, ...notProbed].sort(),
      [...limitRows].sort(),
      "section 5 of docs/studio-manifest-mapping.md and the probes in this file disagree: add or remove the probe for the changed row"
    );
  });

  for (const p of probes) {
    const variants = p.variants ?? [p.mutate];
    variants.forEach((mutate, i) =>
      test(`limit: ${p.limit}${
        variants.length > 1 ? ` (variant ${i + 1})` : ""
      }`, async () => {
        const root = makeTree(mutate);
        try {
          const r = await validate(root);
          const got = `exit ${r.status}: ${r.out.trim().slice(0, 600)}`;
          const guidance = `Limit "${p.limit}" changed (expected ${
            p.fails ? "failure" : "valid"
          } containing "${
            p.text
          }", got ${got}). Update docs/studio-manifest-mapping.md section 5 and this probe.`;
          assert.equal(r.status !== 0, p.fails, guidance);
          assert.ok(r.out.includes(p.text), guidance);
          if (p.absent) assert.ok(!r.out.includes(p.absent), guidance);
        } finally {
          rmSync(root, { recursive: true, force: true });
        }
      })
    );
  }
});
