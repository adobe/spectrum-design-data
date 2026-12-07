// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { summarize } from "../lib/figma-report.mjs";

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

const usageSource = (repo, ref) => ({
  repo,
  ref,
  sha: "0123456789abcdef0123456789abcdef01234567",
  kind: "release",
  date: "2026-01-02",
});

export const usedSwc = {
  tokenNames: ["n-f1", "n-f2", "n-f5", "gone-1", "missing-tok"],
  varNames: ["n-f3", "local-x"],
};

// Parsed usage.json (see parseUsage). The web-components names ship the same
// records its manifest applies; the ios names ship one record more.
export const usages = {
  "web-components": {
    source: usageSource("example/swc", "gen2-1.0.0"),
    names: ["gone-1", "n-f1", "n-f2", "n-f3", "n-f5", "own-x"],
    referenced: usedSwc,
  },
  ios: {
    source: usageSource("example/ios", "2.0.0"),
    names: ["n-f1", "n-f2", "n-f4"],
    referenced: null,
  },
  android: {
    source: usageSource("example/android", "v1.0.0"),
    names: ["n-f1", "n-f4", "android-own"],
    referenced: null,
  },
};

export const platforms = {
  "web-components": {
    usage: usages["web-components"],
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
    sourceRefDetail: "tag v1, 2026-01-02",
    dtcg2: modes({ a: c("#000008"), b: c("#202020") }, { a: c("#ffffff") }),
    legacyNames: ["old-same", "old-value", "old-none"],
    recipeGaps: 3,
  },
  "react-spectrum": {
    foundationPin: "foundation@1.0.0",
    records: [foundation[0], foundation[1]],
    dtcg: modes({ a: c("#000000") }, {}),
    legacyNames: ["old-none"],
    recipeGaps: 5,
  },
  ios: {
    usage: usages.ios,
    foundationPin: "foundation@0.9.0",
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
  ...["f1", "f2", "f3", "f4", "f5"].map((u) => ({
    legacyKey: `n-${u}`,
    uuid: u,
    source: "token",
    deprecated: false,
  })),
  { legacyKey: "gone-1", uuid: "g1", source: "token", deprecated: true },
  { legacyKey: "old-same", uuid: "d1", deprecated: true },
  { legacyKey: "old-value", uuid: "d2", deprecated: true },
  { legacyKey: "old-none", uuid: "d3", deprecated: true },
  { legacyKey: "new-same", uuid: "r1", deprecated: false },
];
export const byUuid = new Map(legacyRecords.map((r) => [r.uuid, r]));

const figmaFile = (name, key, version, rule) => ({
  fileName: name,
  fileKey: key,
  version,
  rule,
  lastModified: "2026-12-03T16:03:50.522Z",
});

/** The Figma section for the web and iOS files (Android has no snapshot in this fixture). */
export const figma = {
  ios: summarize(
    figmaFile("S2 / iOS", "iosKey", "111", "codesyntax-web"),
    {
      matched: 90,
      valueMismatch: 0,
      multiModeMismatch: 15,
      figmaOnly: 7,
      designDataOnly: 0,
      skipped: 0,
    },
    null,
  ),
  web: summarize(
    figmaFile("S2 / Web", "webKey", "222", "strip-first-segment"),
    {
      matched: 80,
      valueMismatch: 10,
      multiModeMismatch: 5,
      figmaOnly: 3,
      designDataOnly: 4,
      skipped: 2,
    },
    2,
  ),
};

export const input = {
  figma,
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
  asOf: {
    repoSha: "0123456",
    datasetVersion: "1.1.0",
    cliVersion: "design-data 0.0.0",
  },
};

/** The fixture plus android, which has a usage.json and no manifest. */
export const inputWithAndroid = {
  ...input,
  platforms: { ...platforms, android: { usage: usages.android } },
  skipped: [],
};
