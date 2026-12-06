// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

const rec = (uuid, extra = {}) => ({
  uuid,
  name: { legacyKey: `n-${uuid}` },
  ...extra,
});

export const foundation = [
  rec("f1"),
  rec("f2"),
  rec("f3", { value: "1px" }),
  rec("f4"),
  rec("f5", { name: { colorScheme: "wireframe", legacyKey: "n-f5" } }),
  rec("f6", { lifecycle: { deprecatedIn: "1.0.0" } }),
];

const modes = (light, dark) => ({
  "light-desktop": light,
  "dark-desktop": dark,
});
const c = (v) => ({ $value: v, $type: "color" });

export const foundationDtcg = modes(
  { a: c("#000000"), b: c("#101010") },
  { a: c("#ffffff") },
);

export const platforms = {
  "web-components": {
    records: [
      foundation[0],
      foundation[1],
      { ...foundation[2], value: "2px" },
      foundation[4],
      rec("x1"),
    ],
    dtcg: modes({ a: c("#000008"), b: c("#101010") }, { a: c("#ffffff") }),
    foundationPin: "foundation@1.0.0",
    sourceRef: "swc@abc123def",
    legacyNames: ["old-same", "old-value", "old-none"],
    recipeGaps: 3,
  },
  "react-spectrum": {
    records: [foundation[0], foundation[1]],
    dtcg: modes({ a: c("#000000") }, {}),
    legacyNames: ["old-none"],
    recipeGaps: 5,
  },
  ios: {
    records: [foundation[0], foundation[3]],
    dtcg: modes({}, {}),
    legacyNames: null,
  },
};

const dep = (uuid, key, scale, value, replacedBy) => ({
  uuid,
  legacyKey: key,
  name: { property: key, scale },
  value,
  lifecycle: { deprecatedIn: "1.0.0", ...(replacedBy ? { replacedBy } : {}) },
});

export const legacyRecords = [
  dep("d1", "old-same", "desktop", "4px", "r1"),
  dep("d2", "old-value", "desktop", "4px", "r2"),
  dep("d3", "old-none", "desktop", "4px", null),
  {
    uuid: "r1",
    name: { property: "new-same", scale: "desktop" },
    value: "4px",
  },
  {
    uuid: "r2",
    name: { property: "new-value", scale: "desktop" },
    value: "8px",
  },
];
export const legacyEntries = [
  { legacyKey: "old-same", uuid: "d1", deprecated: true },
  { legacyKey: "old-value", uuid: "d2", deprecated: true },
  { legacyKey: "old-none", uuid: "d3", deprecated: true },
  { legacyKey: "new-same", uuid: "r1", deprecated: false },
];
export const byUuid = new Map(legacyRecords.map((r) => [r.uuid, r]));

export const input = {
  foundation,
  foundationDtcg,
  legacyEntries,
  byUuid,
  groups: {
    web: ["web-components", "react-spectrum"],
    mobile: ["ios", "android"],
  },
  platforms,
  skipped: ["android (no manifest)"],
  usedSwc: ["n-f1", "n-f2", "missing-name"],
  asOf: { repoSha: "0123456", cliVersion: "design-data 0.0.0" },
};
