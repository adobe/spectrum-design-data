// Copyright 2026 Adobe. All rights reserved.
/// <reference lib="dom" />
/// <reference types="vite/client" />
import { resolve } from "node:path";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { compareDesignData } from "../src/features/design-data/comparison";
import { defaultsAnalysisInput } from "../src/features/design-data/projection";
import {
  adoptionsBySource,
  planExactIdentityAdoptions,
} from "../src/features/design-data/exactIdentityAdoption";
import { upgradeCanonicalTokenIdentities } from "../src/features/edit-session/canonicalIdentityUpgrade";
import type { CanonicalAuthoringDataset } from "../src/features/design-data/model";
import { designSystemDefaults } from "../src/data/defaults";
import {
  appRoot,
  loadReferenceInput,
  referenceRoot,
} from "./design-data-loader";
import { attachReferenceAssessment } from "./design-data-assessment";
import { resolveColorOpacityValues } from "./color-opacity-resolution";
import { readStudioDataset, writeStudioData } from "./studioDataFiles";
import { parseLinkApprovals, renderTokenLinkAudit } from "./tokenLinkAudit";

/**
 * Links shipped default tokens to design-data IDs when the name matches and
 * every mode's value passes (colors within tolerance). Prints the plan;
 * `--audit page.html` writes a review page for unlinked tokens;
 * `--approved approvals.json` adds the user's reviewed links; `--write` saves.
 */
const { values } = parseArgs({
  args: process.argv.slice(2).filter((value) => value !== "--"),
  options: {
    "design-data-path": { type: "string" },
    write: { type: "boolean" },
    audit: { type: "string" },
    approved: { type: "string" },
  },
});
const approvalsFile = values.approved ? resolve(values.approved) : undefined;
const approvals =
  approvalsFile && existsSync(approvalsFile)
    ? parseLinkApprovals(readFileSync(approvalsFile, "utf8"))
    : [];
if (approvalsFile)
  console.log(
    `Reviewed approvals: ${approvals.length} from ${approvalsFile}${existsSync(approvalsFile) ? "" : " (no file yet)"}.`,
  );
const root = resolve(appRoot, values["design-data-path"] ?? referenceRoot());
const reference = await resolveColorOpacityValues(
  await attachReferenceAssessment(await loadReferenceInput(root), root),
  root,
);
const app = defaultsAnalysisInput();
app.source.root = appRoot;
const resolvedApp = await resolveColorOpacityValues(
  app,
  root,
  undefined,
  reference,
);
for (const input of [reference, resolvedApp])
  if (input.valueResolution?.error) {
    console.error(input.valueResolution.error);
    process.exit(1);
  }
// Incomplete inputs make every mode mapping unassessable, so say why.
for (const [side, input] of [
  ["design-data", reference],
  ["Studio", resolvedApp],
] as const)
  if (input.errors.length || input.inventoryStatus === "partial")
    console.warn(
      `${side} input is incomplete (${input.errors.length} errors):\n  ${input.errors
        .slice(0, 10)
        .map((error) =>
          typeof error === "string" ? error : JSON.stringify(error),
        )
        .join("\n  ")}`,
    );
const concepts =
  compareDesignData(resolvedApp, reference).colorOpacity?.concepts ?? [];
const plan = planExactIdentityAdoptions(
  concepts,
  resolvedApp.records,
  reference.records,
  new Set(approvals.map((approval) => approval.studio)),
);
// An approval only counts when the token still pairs with the reviewed match.
for (const approval of approvals) {
  const adoption = plan.adoptions.find(
    (item) => item.studioConceptId === approval.studio,
  );
  if (adoption?.conceptId !== approval.designData) {
    const skipped = plan.skipped.find(
      (item) => item.studioConceptId === approval.studio,
    );
    console.error(
      `Approval no longer applies: ${skipped?.label ?? approval.studio} (${skipped?.reason ?? "match changed"}).`,
    );
    process.exit(1);
  }
}
const { foundations, ...system } = structuredClone(designSystemDefaults.system);
const { color, ...dimensions } = foundations;
const before = { ...system, ...dimensions, colorSystem: color };
// Only tokens with a saved identity can take an approved link; generated
// identities (such as color roles) have nowhere to store one yet.
const storedConcepts = new Set(
  Object.values(before.browserTokenEdits ?? {}).flatMap((edit) =>
    edit.authoring?.identity ? [edit.authoring.identity.conceptId] : [],
  ),
);
for (const item of plan.skipped)
  if (item.approvable && !storedConcepts.has(item.studioConceptId)) {
    delete item.approvable;
    item.reason +=
      "; Studio generates this token's ID, so a link can't be saved yet";
  }
if (values.audit) {
  const target = resolve(values.audit);
  writeFileSync(target, renderTokenLinkAudit(plan.skipped, plan.linked));
  console.log(`Audit page written: ${target}`);
}
const group = (items: { label: string; reason?: string }[]) => {
  const groups = new Map<string, string[]>();
  for (const item of items)
    if (item.reason)
      groups.set(item.reason, [...(groups.get(item.reason) ?? []), item.label]);
  return [...groups].sort((a, b) => b[1].length - a[1].length);
};
const print = (heading: string, groups: [string, string[]][]) => {
  for (const [reason, labels] of groups)
    console.log(
      `  ${heading} ${labels.length}: ${reason}\n    ${labels.slice(0, 40).join(", ")}${labels.length > 40 ? ", …" : ""}`,
    );
};
const exactLinked = plan.linked.filter((item) => !item.differences).length;
console.log(
  `Already linked to design-data: ${plan.linked.length} (${exactLinked} exact, ${plan.linked.length - exactLinked} with differences).`,
);
print(
  "linked, differs",
  group(plan.linked.map((item) => ({ ...item, reason: item.differences }))),
);
console.log(
  `Not linked yet: ${plan.adoptions.length} matches to adopt, ${plan.skipped.length} kept for review.`,
);
for (const adoption of plan.adoptions)
  console.log(
    `  adopt ${adoption.label} -> ${adoption.conceptId}${adoption.close ? " (close color)" : ""}${adoption.approved ? " (approved)" : ""}`,
  );
print("review", group(plan.skipped));

if (values.write) {
  const sources = adoptionsBySource(
    before.browserTokenEdits ?? {},
    plan.adoptions,
  );
  const saved = new Set([...sources.values()].map((item) => item.conceptId));
  const unsaved = plan.adoptions.filter(
    (item) => item.approved && !saved.has(item.conceptId),
  );
  if (unsaved.length) {
    console.error(
      `Approved links that can't be saved: ${unsaved.map((item) => item.label).join(", ")}.`,
    );
    process.exit(1);
  }
  const after = upgradeCanonicalTokenIdentities(before, undefined, sources);
  const dataset = readStudioDataset() as CanonicalAuthoringDataset;
  dataset.system.browserTokenEdits = after.browserTokenEdits;
  dataset.system.components = after.components;
  dataset.system.aliases = after.aliases;
  dataset.system.taxonomy = after.taxonomy;
  writeStudioData(dataset);
  console.log(`Adopted design-data IDs for ${sources.size} default tokens.`);
}
