// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { mock } from "node:test";
import Color from "colorjs.io";
import { createStore } from "jotai";
import type {
  AnalysisInput,
  AnalysisRecord,
} from "../src/features/design-data/comparison";
import type {
  BrowserToken,
  BrowserTokenEdits,
} from "../src/features/tokens/browserModel";
import {
  aggregateReleaseStatuses,
  browserReleaseRecord,
  browserReleaseContext,
  createReleaseReference,
  releaseStatusLabels,
  tokenReleaseStatus,
} from "../src/features/tokens/releaseStatus";
import { compareTokenValue } from "../src/features/design-data/colorOpacityAssessment";
import { withReportValues } from "../src/features/design-data/analysisReport";
import { aliasBrowserTokens } from "../src/features/tokens/aliasBrowser";
import { aliasRowId } from "../src/features/tokens/aliases";
import { allModeTokenTableRows } from "../src/features/tokens/view/allModeTokenTable";
import {
  analysisReferenceStateAtom,
  releaseReferenceAtom,
  reloadAnalysisReferenceAtom,
} from "../src/features/design-data/referenceState";

const uuid = "e021cae8-0f47-4c54-866e-c442da7ebd34";
const darkUuid = "f7980fd1-1b70-43cb-b521-aec424975fcc";
const modeKey = '[["scheme","light"]]';
const app: AnalysisRecord = {
  id: "studio-positive",
  identity: uuid,
  conceptId: "positive",
  category: "tokens",
  name: "positive-color-500",
  tokenType: "colors",
  tokenStatus: "draft",
  source: "fixture",
  pointer: "",
  classification: "generated",
  value: "#42cf84",
};
const released = {
  ...app,
  id: "main-positive",
  tokenType: undefined,
  structuredName: { property: "color" },
};
const input: AnalysisInput = {
  source: {
    kind: "reference",
    referenceOrigin: "fetched-main",
    root: "Fetched origin/main",
    hash: "main-data",
    revision: "a".repeat(40),
    dirty: false,
    version: "fixture",
    validator: "fixture",
  },
  records: [released],
  categories: ["tokens"],
  schemas: [],
  errors: [],
  limitations: [],
  inventoryStatus: "complete",
};
const reference = createReleaseReference(input);
const assess = (record = app) => tokenReleaseStatus(record, reference, {});
const exact = assess();
const axes = [
  {
    id: "scheme",
    key: "colorScheme",
    name: "Color scheme",
    description: "",
    defaultModeId: "light",
    modes: [
      {
        id: "light",
        key: "light",
        name: "Light",
        description: "",
        iconId: "none" as const,
        platformIds: [],
        foundations: {},
      },
      {
        id: "dark",
        key: "dark",
        name: "Dark",
        description: "",
        iconId: "none" as const,
        platformIds: [],
        foundations: {},
      },
    ],
  },
];
assert.deepEqual(
  browserReleaseContext("colors", modeKey, axes),
  { colorScheme: "light" },
  "Mode translation must not inject token classification defaults such as property.",
);
assert.deepEqual(browserReleaseContext("colors", '[["scheme","dark"]]', axes), {
  colorScheme: "dark",
});
assert.deepEqual(releaseStatusLabels(exact), ["Released"]);
assert.equal(
  assess({ ...app, name: "a-completely-different-name" }).lifecycle,
  "released",
);
assert.deepEqual(releaseStatusLabels(assess({ ...app, value: "#43cf84" })), [
  "Released",
  "Acceptable",
]);
assert.deepEqual(releaseStatusLabels(assess({ ...app, value: "#ff0000" })), [
  "Released",
  "Different",
]);
assert.deepEqual(
  releaseStatusLabels(assess({ ...app, identity: "a-new-uuid" })),
  ["Draft", "Unassigned"],
  "Equal names, concepts and values without the row UUID never establish release.",
);
assert.equal(assess({ ...app, identity: undefined }).assignment, "unassigned");
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference({
      ...input,
      records: [{ ...released, identity: "different" }],
    }),
    {},
  ).assignment,
  "unassigned",
  "Shipped/default membership is irrelevant.",
);
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference({
      ...input,
      source: { ...input.source, referenceOrigin: "live-checkout" },
    }),
    {},
  ).assignment,
  "unknown",
  "A branch checkout cannot masquerade as main.",
);

const opaque = compareTokenValue("color", "#42cf84", "#42cf84");
assert.equal(opaque.verdict, "pass");
assert.equal(
  compareTokenValue("color", "#42cf84", "rgb(66 207 132 / 0.9)").verdict,
  "fail",
);
const distance = mock.method(Color.prototype, "deltaE", () => 2);
try {
  assert.equal(
    assess({ ...app, value: "#43cf84" }).verdict,
    "fail",
    "The threshold is exclusive.",
  );
  distance.mock.mockImplementation(() => 2 - Number.EPSILON);
  assert.equal(assess({ ...app, value: "#43cf84" }).verdict, "acceptable");
  distance.mock.mockImplementation(() => 2 + Number.EPSILON * 2);
  assert.equal(assess({ ...app, value: "#43cf84" }).verdict, "fail");
} finally {
  distance.mock.restore();
}
assert.equal(compareTokenValue("opacity", "50%", 0.5).verdict, "pass");
assert.equal(
  compareTokenValue("spacing", "1pt", "1.3333333333333333px").verdict,
  "pass",
);
assert.equal(
  compareTokenValue("spacing", "1rem", "16px").verdict,
  "unassessable",
);
assert.equal(
  assess({ ...app, tokenStatus: "deprecated" }).lifecycle,
  "deprecated",
);
const deprecated = tokenReleaseStatus(
  app,
  createReleaseReference({
    ...input,
    records: [
      { ...released, lifecycle: { introduced: "1.0", deprecatedIn: "2.0" } },
    ],
  }),
  {},
);
assert.equal(deprecated.lifecycle, "deprecated");
assert.equal(deprecated.deprecatedIn, "2.0");
assert.equal(deprecated.deprecation, "published");
assert.equal(
  assess({ ...app, tokenStatus: "deprecated" }).deprecation,
  "pending",
);
assert(
  releaseStatusLabels(aggregateReleaseStatuses([exact, deprecated])).includes(
    "1 deprecated mode",
  ),
);
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference({
      ...input,
      records: [released, { ...released, id: "duplicate" }],
    }),
    {},
  ).assignment,
  "ambiguous",
);
assert.equal(
  tokenReleaseStatus(
    { ...app, identity: "new" },
    createReleaseReference({
      ...input,
      inventoryStatus: "partial",
      errors: ["incomplete inventory"],
    }),
    {},
  ).assignment,
  "unknown",
);
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference(undefined, { pending: true }),
    {},
  ).pending,
  true,
);
assert.deepEqual(
  releaseStatusLabels(
    tokenReleaseStatus(app, createReleaseReference(input, { stale: true }), {}),
  ),
  ["Released", "Stale"],
);
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference({
      ...input,
      valueResolution: {
        datasetHash: "fixture",
        engine: "unavailable",
        error: "WASM failed",
      },
    }),
    {},
  ).lifecycle,
  "released",
);
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference({
      ...input,
      valueResolution: {
        datasetHash: "fixture",
        engine: "unavailable",
        error: "WASM failed",
      },
    }),
    {},
  ).verdict,
  "unassessable",
);
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference({
      ...input,
      valueResolution: { datasetHash: "an-older-main", engine: "wasm" },
    }),
    {},
  ).verdict,
  "unassessable",
);
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference({
      ...input,
      records: [{ ...released, reference: "target", value: undefined }],
    }),
    {},
  ).verdict,
  "unassessable",
);
const modeReference = createReleaseReference({
  ...input,
  records: [{ ...released, context: { colorScheme: "dark" } }],
});
assert.equal(
  tokenReleaseStatus(app, modeReference, {}).verdict,
  "unassessable",
);
assert.equal(
  tokenReleaseStatus(app, modeReference, { colorScheme: "light" }).verdict,
  "unassessable",
);
assert.equal(
  tokenReleaseStatus(app, modeReference, { colorScheme: "dark" }).verdict,
  "pass",
);
assert.equal(assess({ ...app, tokenType: "motion" }).verdict, "unassessable");
assert.equal(assess({ ...app, value: "invalid" }).lifecycle, "released");

const token: BrowserToken = {
  id: "positive",
  sourceId: "generated-positive",
  type: "colors",
  groupId: "positive",
  groupLabel: "Positive color",
  name: "positive-color-500",
  value: "#42cf84",
  generatedName: "positive-color-500",
  generatedValue: "#42cf84",
  unit: "",
  status: "draft",
  description: "",
  nameOverridden: false,
  valueOverridden: false,
  stale: false,
};
const edits: BrowserTokenEdits = {
  positive: {
    values: {},
    authoring: {
      assignments: {},
      identity: {
        sourceId: "generated-positive",
        conceptId: "positive",
        rows: { [modeKey]: uuid, '[["scheme","dark"]]': darkUuid },
      },
    },
  },
};
const shadowToken: BrowserToken = {
  ...token,
  type: "elevation",
  rowId: uuid,
  shadows: [
    {
      layerId: "shadow",
      offsetX: 0,
      offsetY: 2,
      blur: 4,
      spread: 0,
      color: "#000000",
      opacity: 1,
      inset: false,
    },
  ],
};
assert.equal(
  tokenReleaseStatus(
    browserReleaseRecord(shadowToken, {}, "[]"),
    createReleaseReference({
      ...input,
      records: [
        {
          ...released,
          structuredName: { property: "shadow" },
          value: [
            {
              x: "0px",
              y: "2px",
              blur: "4px",
              spread: "0px",
              color: "#000000",
            },
          ],
        },
      ],
    }),
    {},
  ).verdict,
  "pass",
  "Live shadows use the canonical literal-value adapter.",
);
assert.equal(browserReleaseRecord(token, edits, modeKey).identity, uuid);
assert.equal(
  browserReleaseRecord(token, edits, '[["scheme","dark"]]').identity,
  darkUuid,
);
assert.equal(
  browserReleaseRecord(token, {}, modeKey).identity,
  undefined,
  "A concept/source ID is not a published row UUID.",
);
const alias = browserReleaseRecord(
  {
    ...token,
    id: "alias",
    alias: {
      id: "alias",
      name: "alias",
      $ref: "positive",
      contexts: [modeKey],
      targetName: token.name,
    },
  },
  edits,
  modeKey,
);
assert.equal(
  alias.identity,
  undefined,
  "Aliases cannot inherit their target's UUID.",
);
const canonicalRow = {
  id: token.id,
  rowId: uuid,
  name: token.name,
  context: modeKey,
  token: { ...token, status: "deprecated" as const },
};
const compatibility = aliasBrowserTokens(
  {
    schemaVersion: 1,
    tokens: [
      {
        id: "compatibility",
        name: "old-positive-name",
        $ref: token.id,
        contexts: [modeKey],
      },
    ],
  },
  [canonicalRow],
  { scheme: "light" },
)[0];
assert.equal(compatibility.rowId, aliasRowId("compatibility", modeKey));
assert.equal(
  compatibility.status,
  "draft",
  "An alias does not inherit target deprecation.",
);
assert.equal(
  assess(browserReleaseRecord(compatibility, edits, modeKey)).assignment,
  "unassigned",
);
const aliasRecord = browserReleaseRecord(compatibility, edits, modeKey);
assert.equal(
  tokenReleaseStatus(
    aliasRecord,
    createReleaseReference({
      ...input,
      records: [
        {
          ...released,
          id: "main-alias",
          identity: aliasRecord.identity,
          category: "compatibility-aliases",
        },
      ],
    }),
    {},
  ).lifecycle,
  "released",
  "An alias is released by its own emitted UUID.",
);
const allModes = allModeTokenTableRows([{ ...canonicalRow, token }], axes);
const tableToken = allModes[0].children[0].token!;
assert.equal(tableToken.rowId, uuid);
assert.equal(
  token.rowId,
  undefined,
  "Attaching presentation identity does not mutate catalog values.",
);
assert.deepEqual(
  assess(browserReleaseRecord(tableToken, edits, modeKey)),
  assess(browserReleaseRecord({ ...token, rowId: uuid }, edits, modeKey)),
  "All-mode table and inspector adapters agree on the emitted row UUID.",
);
const roundTrip = JSON.parse(JSON.stringify(edits)) as BrowserTokenEdits;
assert.equal(browserReleaseRecord(token, roundTrip, modeKey).identity, uuid);
const before = structuredClone(edits);
const changed = { ...token, value: "#ff0000" };
assert.equal(
  assess(browserReleaseRecord(changed, edits, modeKey)).verdict,
  "fail",
);
assert.equal(
  assess(browserReleaseRecord(token, edits, modeKey)).verdict,
  "pass",
);
assert.deepEqual(
  edits,
  before,
  "Comparing and restoring values never mutates authored identities.",
);

const failed = assess({ ...app, value: "#ff0000" });
const acceptable = assess({ ...app, value: "#43cf84" });
assert.equal(aggregateReleaseStatuses([exact, failed]).verdict, "fail");
assert.equal(
  aggregateReleaseStatuses([acceptable, exact]).verdict,
  "acceptable",
);
const unassigned = assess({ ...app, identity: "new" });
for (const modes of [
  [exact, unassigned],
  [unassigned, exact],
]) {
  const summary = aggregateReleaseStatuses(modes);
  assert.notEqual(summary.lifecycle, "released");
  assert.equal(summary.incompleteModes, 1);
  assert.equal(summary.verdict, "unassessable");
}
assert.equal(
  aggregateReleaseStatuses([exact, { ...exact, verdict: "unassessable" }])
    .verdict,
  "unassessable",
);
assert.equal(aggregateReleaseStatuses([]).lifecycle, "unknown");
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference({
      ...input,
      records: [{ ...released, reference: "target", value: undefined }],
      resolvedValues: [
        {
          id: released.id,
          context: {},
          value: app.value,
          chain: ["target"],
          issue: null,
        },
      ],
    }),
    {},
  ).verdict,
  "pass",
  "Resolved main aliases use the shared value evidence.",
);
const missingMode = aggregateReleaseStatuses(
  [exact],
  createReleaseReference({
    ...input,
    records: [
      released,
      {
        ...released,
        id: "dark-main",
        identity: darkUuid,
        context: { colorScheme: "dark" },
      },
    ],
  }),
);
assert.equal(
  missingMode.incompleteModes,
  1,
  "A missing required reference mode cannot disappear.",
);
assert.notEqual(missingMode.lifecycle, "released");
assert.equal(missingMode.verdict, "unassessable");
assert.deepEqual(
  tokenReleaseStatus(
    app,
    reference,
    {},
    { appValue: app.value, referenceValue: released.value },
  ),
  exact,
  "Migration's resolved comparison and live token presentation use the same policy.",
);

const store = createStore();
store.set(analysisReferenceStateAtom, {
  reference: input,
  generation: 0,
  status: "live",
  error: "",
});
assert.equal(
  tokenReleaseStatus(app, store.get(releaseReferenceAtom), {}).lifecycle,
  "released",
);
store.set(reloadAnalysisReferenceAtom);
assert.equal(store.get(releaseReferenceAtom).stale, true);
store.set(analysisReferenceStateAtom, {
  reference: { ...input, records: [] },
  generation: 1,
  status: "live",
  error: "",
});
assert.equal(
  tokenReleaseStatus(app, store.get(releaseReferenceAtom), {}).assignment,
  "unassigned",
);
assert.deepEqual(
  edits,
  before,
  "A reference refresh does not create token edits.",
);
const aliasMain = {
  ...input,
  records: [{ ...released, reference: "target", value: undefined }],
};
const reportResolved = [
  {
    id: released.id,
    context: {},
    value: app.value,
    chain: ["target"],
    issue: null,
  },
];
const reportFor = (hash: string, error?: string) => ({
  reference: {
    ...aliasMain,
    source: { ...input.source, hash },
    resolvedValues: reportResolved,
    valueResolution: { datasetHash: hash, engine: "cli", error },
  },
});
assert.equal(
  tokenReleaseStatus(
    app,
    createReleaseReference(withReportValues(aliasMain, reportFor("main-data"))),
    {},
  ).verdict,
  "pass",
  "The report's CLI-resolved values reach release status for the same main.",
);
for (const report of [
  reportFor("an-older-main"),
  reportFor("main-data", "resolve-values failed"),
  undefined,
])
  assert.equal(
    withReportValues(aliasMain, report),
    aliasMain,
    "Report values from another main, a failed resolution or no report are not used.",
  );
console.log(
  "Token release status: UUID identity, lifecycle, tolerance, modes, consumers, report values and refresh passed.",
);
