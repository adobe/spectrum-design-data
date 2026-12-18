// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { mock } from "node:test";
import type { AnalysisRecord } from "../src/features/design-data/comparison";
import type {
  ColorOpacityConcept,
  ColorOpacityRow,
} from "../src/features/design-data/colorOpacityAssessment";
import {
  adoptionsBySource,
  planExactIdentityAdoptions,
} from "../src/features/design-data/exactIdentityAdoption";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import { upgradeCanonicalTokenIdentities } from "../src/features/edit-session/canonicalIdentityUpgrade";
import {
  displayValue,
  parseLinkApprovals,
  parseReviewDecisions,
  readableName,
  recommendation,
  renderTokenLinkAudit,
} from "../scripts/tokenLinkAudit";

const record = (
  side: string,
  conceptId: string,
  identity: string,
): AnalysisRecord => ({
  id: `${side}-${identity}`,
  category: "tokens",
  name: conceptId,
  source: side,
  pointer: "",
  classification: "generated",
  conceptId,
  identity,
});
const row = (
  app: AnalysisRecord | undefined,
  reference: AnalysisRecord,
  verdict: ColorOpacityRow["verdict"] = "pass",
): ColorOpacityRow => ({
  id: `${reference.identity}`,
  context: {},
  app,
  reference,
  verdict,
  issues: [],
  appChain: [],
  referenceChain: [],
});
const concept = (
  id: string,
  rows: ColorOpacityRow[],
  differences: ColorOpacityConcept["differences"] = [],
): ColorOpacityConcept => ({
  id,
  label: id,
  type: "spacing" as ColorOpacityConcept["type"],
  verdict: "pass",
  differences,
  rows,
});

// Every Studio mode row pairs one-to-one with an exactly equal design-data row.
const appExact = [record("app", "s1", "s1-a"), record("app", "s1", "s1-b")];
const refExact = [record("ref", "r1", "r1-a"), record("ref", "r1", "r1-b")];
// Values differ in one mode.
const appValue = [record("app", "s2", "s2-a")];
const refValue = [record("ref", "r2", "r2-a")];
// A name field differs.
const appName = [record("app", "s3", "s3-a")];
const refName = [record("ref", "r3", "r3-a")];
// Studio has a mode design-data lacks.
const appExtra = [record("app", "s4", "s4-a"), record("app", "s4", "s4-b")];
const refExtra = [record("ref", "r4", "r4-a")];
// design-data has a mode Studio lacks.
const appShort = [record("app", "s5", "s5-a")];
const refShort = [record("ref", "r5", "r5-a"), record("ref", "r5", "r5-b")];
// Two Studio tokens pair with the same design-data token.
const appClaimA = [record("app", "s6", "s6-a")];
const appClaimB = [record("app", "s7", "s7-a")];
const refClaim = [record("ref", "r6", "r6-a")];
// Already carries design-data's IDs.
const linked = [record("app", "r8", "r8-a")];
const refLinked = [record("ref", "r8", "r8-a")];
// Already linked, with an extra Studio-only mode and a close value.
const linkedExtra = [record("app", "r9", "r9-a"), record("app", "r9", "r9-b")];
const refLinkedExtra = [record("ref", "r9", "r9-a")];
// A color within tolerance in one mode is adopted and marked close.
const appClose = [record("app", "s10", "s10-a"), record("app", "s10", "s10-b")];
const refClose = [record("ref", "r10", "r10-a"), record("ref", "r10", "r10-b")];

const plan = planExactIdentityAdoptions(
  [
    concept("exact", [
      row(appExact[0], refExact[0]),
      row(appExact[1], refExact[1]),
    ]),
    concept("value", [row(appValue[0], refValue[0], "fail")]),
    concept(
      "name",
      [row(appName[0], refName[0])],
      [{ field: "property", app: "gap", reference: "spacing" }],
    ),
    concept("extra", [row(appExtra[0], refExtra[0])]),
    concept("short", [
      row(appShort[0], refShort[0]),
      row(undefined, refShort[1]),
    ]),
    concept("claim", [
      row(appClaimA[0], refClaim[0]),
      row(appClaimB[0], refClaim[0]),
    ]),
    concept("linked", [row(linked[0], refLinked[0])]),
    concept("linked-extra", [
      row(linkedExtra[0], refLinkedExtra[0], "acceptable"),
    ]),
    concept("close", [
      row(appClose[0], refClose[0], "acceptable"),
      row(appClose[1], refClose[1]),
    ]),
  ],
  [
    ...appExact,
    ...appValue,
    ...appName,
    ...appExtra,
    ...appShort,
    ...appClaimA,
    ...appClaimB,
    ...linked,
    ...linkedExtra,
    ...appClose,
  ],
  [
    ...refExact,
    ...refValue,
    ...refName,
    ...refExtra,
    ...refShort,
    ...refClaim,
    ...refLinked,
    ...refLinkedExtra,
    ...refClose,
  ],
);
assert.deepEqual(plan.adoptions, [
  {
    studioConceptId: "s1",
    conceptId: "r1",
    rows: { "s1-a": "r1-a", "s1-b": "r1-b" },
    label: "exact",
  },
  {
    studioConceptId: "s10",
    conceptId: "r10",
    rows: { "s10-a": "r10-a", "s10-b": "r10-b" },
    label: "close",
    close: true,
  },
]);
assert.deepEqual(plan.linked, [
  { conceptId: "r8", label: "linked" },
  {
    conceptId: "r9",
    label: "linked-extra",
    differences: "a value is close but not exact",
    rows: [
      {
        context: {},
        studioName: "r9",
        designDataName: "r9",
        studioValue: undefined,
        designDataValue: undefined,
        verdict: "acceptable",
        studioRowId: "r9-a",
        designDataRowId: "r9-a",
      },
    ],
  },
]);
const skipped = Object.fromEntries(
  plan.skipped.map((item) => [item.studioConceptId, item.reason]),
);
assert.match(skipped.s2, /value differs/);
assert.match(skipped.s3, /name differs \(property\)/);
assert.match(skipped.s4, /no row for one of Studio's modes/);
assert.match(skipped.s5, /Studio has no row/);
assert.match(skipped.s6, /same design-data token/);
assert.match(skipped.s7, /same design-data token/);
const approvable = Object.fromEntries(
  plan.skipped.map((item) => [item.studioConceptId, item.approvable === true]),
);
assert.deepEqual(approvable, {
  s2: true,
  s3: true,
  s4: true,
  s5: false,
  s6: false,
  s7: false,
});

// Reviewed approvals link tokens whose problems are name, value or mode-split
// differences. A Studio row takes a design-data row ID only when the two pair
// one-to-one; split rows keep their own IDs and the concept is linked.
const appSplit = [record("app", "s11", "s11-a"), record("app", "s11", "s11-b")];
const refSplit = [record("ref", "r11", "r11-a")];
const reviewed = planExactIdentityAdoptions(
  [
    concept("value", [row(appValue[0], refValue[0], "fail")]),
    concept(
      "name",
      [row(appName[0], refName[0])],
      [{ field: "property", app: "gap", reference: "spacing" }],
    ),
    concept("split", [
      row(appSplit[0], refSplit[0], "fail"),
      row(appSplit[1], refSplit[0], "fail"),
    ]),
    concept("extra", [row(appExtra[0], refExtra[0])]),
  ],
  [...appValue, ...appName, ...appSplit, ...appExtra],
  [...refValue, ...refName, ...refSplit, ...refExtra],
  new Set(["s2", "s11", "s4"]),
);
assert.deepEqual(reviewed.adoptions, [
  {
    studioConceptId: "s11",
    conceptId: "r11",
    rows: { "s11-a": "s11-a", "s11-b": "s11-b" },
    label: "split",
    approved: true,
  },
  {
    studioConceptId: "s2",
    conceptId: "r2",
    rows: { "s2-a": "r2-a" },
    label: "value",
    approved: true,
  },
  {
    studioConceptId: "s4",
    conceptId: "r4",
    rows: { "s4-a": "r4-a", "s4-b": "s4-b" },
    label: "extra",
    approved: true,
  },
]);
const reviewSkipped = Object.fromEntries(
  reviewed.skipped.map((item) => [item.studioConceptId, item]),
);
assert.match(
  reviewSkipped.s3.reason,
  /name differs/,
  "Unapproved stays skipped.",
);
const splitPlan = planExactIdentityAdoptions(
  [
    concept("split", [
      row(appSplit[0], refSplit[0], "fail"),
      row(appSplit[1], refSplit[0], "fail"),
    ]),
  ],
  appSplit,
  refSplit,
);
assert.match(splitPlan.skipped[0].reason, /split their modes differently/);
assert.equal(splitPlan.skipped[0].approvable, true);
assert.equal(splitPlan.skipped[0].rows?.length, 2);

// A linked token whose generated name differs keeps its evidence for the page.
const renamedPlan = planExactIdentityAdoptions(
  [
    concept(
      "renamed",
      [row(linked[0], refLinked[0])],
      [{ field: "scaleIndex", app: "100", reference: "50" }],
    ),
  ],
  linked,
  refLinked,
);
assert.equal(renamedPlan.linked[0].rows?.length, 1);
assert.match(renamedPlan.linked[0].differences!, /name differs \(scaleIndex\)/);
assert.match(
  renderTokenLinkAudit([], renamedPlan.linked),
  /Linked, but the generated name differs \(1\)/,
);
assert.doesNotMatch(
  renderTokenLinkAudit([], plan.linked),
  /generated name differs/,
);

// A linked token whose mode rows keep Studio's IDs lists the one-to-one row
// pairs to adopt; rows that share a design-data row are left out.
const rowIdPlan = planExactIdentityAdoptions(
  [
    concept("modes", [
      row(record("app", "r12", "r12-a"), record("ref", "r12", "r12-a")),
      row(record("app", "r12", "s12-dark"), record("ref", "r12", "r12-dark")),
      row(record("app", "r12", "s12-hc1"), record("ref", "r12", "r12-hc")),
      row(record("app", "r12", "s12-hc2"), record("ref", "r12", "r12-hc")),
    ]),
  ],
  [],
  [],
);
assert.deepEqual(rowIdPlan.linked[0].rowIds, { "s12-dark": "r12-dark" });
assert.match(rowIdPlan.linked[0].differences!, /row IDs differ/);
assert.equal(
  "rowIds" in plan.linked[0],
  false,
  "Matching row IDs need no change.",
);

// A design-data token without a concept ID links by row once approved: Studio
// keeps its concept ID, takes the row ID, and then counts as linked.
const conceptlessRef = {
  ...record("ref", "unused", "r13-a"),
  conceptId: undefined,
};
const conceptlessApp = [record("app", "s13", "s13-a")];
const conceptlessConcepts = [
  concept("conceptless", [row(conceptlessApp[0], conceptlessRef)]),
];
const unapprovedConceptless = planExactIdentityAdoptions(
  conceptlessConcepts,
  conceptlessApp,
  [conceptlessRef],
);
assert.match(
  unapprovedConceptless.skipped[0].reason,
  /design-data's token has no concept ID/,
);
assert.equal(unapprovedConceptless.skipped[0].approvable, true);
const approvedConceptless = planExactIdentityAdoptions(
  conceptlessConcepts,
  conceptlessApp,
  [conceptlessRef],
  new Set(["s13"]),
);
assert.deepEqual(approvedConceptless.adoptions[0], {
  studioConceptId: "s13",
  conceptId: "s13",
  rows: { "s13-a": "r13-a" },
  label: "conceptless",
  approved: true,
});
const linkedConceptless = planExactIdentityAdoptions(
  [
    concept("conceptless", [
      row(record("app", "s13", "r13-a"), conceptlessRef),
    ]),
  ],
  [record("app", "s13", "r13-a")],
  [conceptlessRef],
);
assert.equal(linkedConceptless.linked[0]?.conceptId, "s13");
// The review page offers that row as the match, so it can be accepted.
assert.match(
  renderTokenLinkAudit(unapprovedConceptless.skipped),
  /data-studio="s13"[^>]*data-kind="approvable"[^>]*data-candidate="r13-a"[\s\S]*Accept recommendation/,
);

// The review page groups tokens, recommends a decision, offers design-data
// tokens to link instead, and reads its pasted decisions back.
const page = renderTokenLinkAudit(
  [...reviewed.skipped, { ...splitPlan.skipped[0], approvable: undefined }],
  [],
  [{ conceptId: "r9", name: "size-100" }],
);
assert.match(page, /Not linked: can be linked \(1\)/);
assert.match(
  page,
  /data-studio="s3"[^>]*data-kind="approvable"[^>]*data-candidate="r3"/,
);
assert.match(page, /data-studio="s11"[^>]*data-kind="review-only"/);
assert.match(page, /Keep separate/);
assert.doesNotMatch(page, /Change Studio to match design-data/);
assert.match(page, /<option value="size-100">/);
assert.match(page, /"size-100":"r9"/);
assert.match(page, /id="text"/);
// A linked token whose value differs is reviewable too.
const valuePlan = planExactIdentityAdoptions(
  [concept("value", [row(linked[0], refLinked[0], "fail")])],
  linked,
  refLinked,
);
assert.equal(valuePlan.linked[0].rows?.length, 1);
assert.match(
  renderTokenLinkAudit([], valuePlan.linked),
  /Linked, but values or alias targets differ \(1\)[\s\S]*Change Studio to match design-data/,
);
// Aliases compare by the token they point to, not by resolved values.
const primitives = [
  record("app", "blue", "blue-a"),
  record("ref", "blue", "blue-a"),
  record("app", "red", "red-a"),
  record("ref", "red", "red-a"),
  record("app", "green", "green-a"),
];
const alias = (side: string, target: string) => ({
  ...record(side, "role", "role-a"),
  reference: target,
});
// design-data aliases a concept ID; Studio aliases one of its rows.
const aliasPlan = (studioTarget: string) =>
  planExactIdentityAdoptions(
    [
      concept("role", [
        row(alias("app", studioTarget), alias("ref", "blue"), "unassessable"),
      ]),
    ],
    [
      alias("app", studioTarget),
      ...primitives.filter((item) => item.source === "app"),
    ],
    [
      alias("ref", "blue"),
      ...primitives.filter((item) => item.source === "ref"),
    ],
  );
assert.deepEqual(
  aliasPlan("blue-a").linked,
  [{ conceptId: "role", label: "role" }],
  "Two aliases to the same token match even when values cannot be compared.",
);
const retargeted = aliasPlan("red-a").linked[0];
assert.equal(retargeted.differences, "the alias points to a different token");
assert.deepEqual(
  [retargeted.rows?.[0].studioAlias, retargeted.rows?.[0].designDataAlias],
  ["red", "blue"],
);
const aliasPage = renderTokenLinkAudit([], [retargeted]);
assert.match(
  aliasPage,
  /alias → <code>red<\/code>[\s\S]*alias → <code>blue<\/code>/,
);
assert.match(
  aliasPage,
  /point Studio&#39;s alias at the same token|point Studio's alias at the same token/,
);
assert.equal(
  aliasPlan("green-a").linked[0].differences,
  "the alias target isn't linked to design-data yet",
);
assert.equal(
  recommendation({
    kind: "linked-values",
    candidate: "r1",
    rows: [{ context: {}, designDataName: "x", verdict: "acceptable" }],
  }),
  "Keep the link and Studio's value; the difference is too small to see (ΔE under 2).",
);
const pasted = `Please apply these token link decisions:\n- a: accept\n\nDECISIONS ${JSON.stringify(
  {
    decisions: [
      {
        studio: "s3",
        label: "a",
        kind: "approvable",
        action: "accept",
        designData: "r3",
      },
      {
        studio: "s4",
        label: "b",
        kind: "review-only",
        action: "accept",
        designData: "r4",
      },
      {
        studio: "s5",
        label: "c",
        kind: "approvable",
        action: "other",
        designData: "r9",
        note: "use {size}",
      },
    ],
  },
)}`;
assert.equal(parseReviewDecisions(pasted)[2].note, "use {size}");
assert.deepEqual(
  parseLinkApprovals(pasted),
  [{ studio: "s3", designData: "r3" }],
  "Only accepted links of linkable tokens become approvals.",
);
assert.throws(() =>
  parseReviewDecisions(
    'DECISIONS {"decisions":[{"studio":"s","kind":"x","action":"accept"}]}',
  ),
);
assert.deepEqual(
  parseLinkApprovals(
    'Link a to b\n\nAPPROVALS {"approve":[{"studio":"s3","designData":"r3"}]}',
  ),
  [{ studio: "s3", designData: "r3" }],
);
assert.deepEqual(displayValue({ value: 8, unit: "px" }), { text: "8px" });
assert.equal(displayValue("#ff0000").css, "#ff0000");
assert.equal(
  readableName('{"property":"opacity","scaleIndex":100}'),
  "property: opacity · scaleIndex: 100",
);
assert.equal(readableName("size-50"), "size-50");

// Adopting IDs into the shipped defaults moves the identity, rewrites
// references to the old IDs and stays stable on the next reconciliation.
const snapshot = createDefaultSnapshot();
const edits = snapshot.browserTokenEdits ?? {};
const [key, edit] = Object.entries(edits).find(([, edit]) =>
  edit.authoring?.identity?.sourceId.startsWith("spacing-"),
)!;
const identity = edit.authoring!.identity!;
const conceptId = "00000000-0000-4000-8000-000000000001";
const rows = Object.fromEntries(
  Object.values(identity.rows).map((uuid, index) => [
    uuid,
    `00000000-0000-4000-8000-${String(index + 2).padStart(12, "0")}`,
  ]),
);
const sources = adoptionsBySource(edits, [
  { studioConceptId: identity.conceptId, conceptId, rows, label: "spacing" },
]);
assert.equal(sources.size, 1);
const oldIds = [identity.conceptId, ...Object.values(identity.rows)];
const referencesBefore = JSON.stringify({
  aliases: snapshot.aliases,
  components: snapshot.components,
});
const allocation = mock.method(crypto, "randomUUID");
try {
  const adopted = upgradeCanonicalTokenIdentities(snapshot, undefined, sources);
  assert.equal(allocation.mock.callCount(), 0);
  const adoptedEdits = adopted.browserTokenEdits ?? {};
  assert.equal(adoptedEdits[key], undefined);
  const moved = adoptedEdits[conceptId].authoring!.identity!;
  assert.equal(moved.sourceId, identity.sourceId);
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(identity.rows).map(([context, uuid]) => [
        context,
        rows[uuid],
      ]),
    ),
    moved.rows,
  );
  const referencesAfter = JSON.stringify({
    aliases: adopted.aliases,
    components: adopted.components,
  });
  for (const id of oldIds)
    if (referencesBefore.includes(id))
      assert.ok(!referencesAfter.includes(id), `Reference ${id} was rewritten`);
  assert.deepEqual(upgradeCanonicalTokenIdentities(adopted), adopted);
} finally {
  allocation.mock.restore();
}

// Without adoptions, existing identities are never replaced.
assert.deepEqual(
  upgradeCanonicalTokenIdentities(createDefaultSnapshot()),
  createDefaultSnapshot(),
);
console.log(
  "Exact identity adoption: only exact name, value and all-mode matches adopt design-data IDs; references follow and reconciliation stays stable.",
);
