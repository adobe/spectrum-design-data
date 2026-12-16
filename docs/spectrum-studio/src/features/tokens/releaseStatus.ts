// Copyright 2026 Adobe. All rights reserved.
import type { AnalysisInput, AnalysisRecord } from "../design-data/comparison";
import { canonicalJson } from "../design-data/canonicalJson";
import {
  compareTokenValue,
  contextMatches,
  type ValueVerdict,
} from "../design-data/colorOpacityAssessment";
import { declaredDefaultMode } from "../design-data/mappings";
import {
  foundationProperty,
  foundationValueType,
} from "../design-data/foundationValues";
import type {
  BrowserToken,
  BrowserTokenEdits,
  TokenLifecycle,
} from "./browserModel";
import { tokenIdentity } from "./canonicalIdentity";
import {
  assignmentForMode,
  literalAssignment,
  modePairs,
} from "./tokenAssignments";
import { blockingProjectionIssues } from "../taxonomy/model";
import {
  crosswalkNameFields,
  toComparisonName,
} from "../design-data/taxonomyCrosswalk";
import type { ModeSet } from "../modes/model";

export interface TokenReleaseStatus {
  lifecycle: TokenLifecycle | "unknown";
  assignment: "assigned" | "unassigned" | "unknown" | "ambiguous";
  verdict?: ValueVerdict;
  stale: boolean;
  pending: boolean;
  issues: string[];
  introduced?: string;
  deprecatedIn?: string;
  deprecation?: "published" | "pending";
  identity?: string;
  conceptId?: string;
  deprecatedModes?: number;
  incompleteModes?: number;
}

export function createReleaseReference(
  input?: AnalysisInput,
  { stale = false, pending = false, error = "" } = {},
) {
  const trusted = input?.source.referenceOrigin === "fetched-main";
  const records = new Map<string, AnalysisRecord[]>();
  const concepts = new Map<string, AnalysisRecord[]>();
  const values = new Map<
    string,
    NonNullable<AnalysisInput["resolvedValues"]>
  >();
  for (const row of trusted ? input.records : []) {
    if (
      !row.identity ||
      !["tokens", "compatibility-aliases"].includes(row.category)
    )
      continue;
    const matches = records.get(row.identity) ?? [];
    matches.push(row);
    records.set(row.identity, matches);
    if (row.conceptId) {
      const members = concepts.get(row.conceptId) ?? [];
      members.push(row);
      concepts.set(row.conceptId, members);
    }
  }
  for (const row of input?.resolvedValues ?? []) {
    const matches = values.get(row.id) ?? [];
    matches.push(row);
    values.set(row.id, matches);
  }
  return {
    input,
    records,
    concepts,
    values,
    stale,
    pending,
    trusted,
    error:
      input && !trusted
        ? "Release evidence must come from fetched origin/main."
        : error,
  };
}

export type ReleaseReference = ReturnType<typeof createReleaseReference>;

export function browserReleaseContext(
  tokenType: BrowserToken["type"],
  modeKey: string,
  modeSets: readonly ModeSet[],
): Record<string, string> {
  const selected = new Map(modePairs(modeKey));
  const authored = Object.fromEntries(
    modeSets.flatMap((axis) => {
      const mode = axis.modes.find(
        (item) => item.id === (selected.get(axis.id) ?? axis.defaultModeId),
      );
      return mode ? [[axis.key, mode.key]] : [];
    }),
  );
  const mapping = crosswalkNameFields(authored, { tokenType });
  const axes = new Set(
    Object.keys(authored).map((key) => mapping[key]?.reference ?? key),
  );
  return Object.fromEntries(
    Object.entries(toComparisonName(authored, { tokenType })).filter(
      (entry): entry is [string, string] =>
        axes.has(entry[0]) && typeof entry[1] === "string",
    ),
  );
}

export function tokenReleaseStatus(
  app: AnalysisRecord,
  reference: ReleaseReference,
  context: Record<string, string>,
  comparison?: { appValue: unknown; referenceValue: unknown; issue?: string },
): TokenReleaseStatus {
  const localDeprecated =
    app.tokenStatus === "deprecated" || !!app.lifecycle?.deprecatedIn;
  const result: TokenReleaseStatus = {
    lifecycle: localDeprecated ? "deprecated" : "unknown",
    assignment: "unknown",
    stale: reference.stale,
    pending: reference.pending,
    issues: [],
    identity: app.identity,
    ...(localDeprecated && { deprecation: "pending" }),
  };
  const matches = app.identity
    ? (reference.records.get(app.identity) ?? [])
    : [];
  if (matches.length > 1) {
    result.assignment = "ambiguous";
    result.issues.push(
      "The reference repeats this UUID; release identity is ambiguous.",
    );
    return result;
  }
  const record = matches[0];
  if (!record) {
    if (
      reference.trusted &&
      reference.input?.inventoryStatus === "complete" &&
      !reference.input.errors.length &&
      !reference.stale
    ) {
      result.assignment = "unassigned";
      result.lifecycle = localDeprecated ? "deprecated" : "draft";
    } else
      result.issues.push(
        reference.error || "A complete main reference is not available.",
      );
    return result;
  }
  result.assignment = "assigned";
  result.lifecycle =
    localDeprecated || record.lifecycle?.deprecatedIn
      ? "deprecated"
      : "released";
  result.introduced = record.lifecycle?.introduced;
  result.deprecatedIn = record.lifecycle?.deprecatedIn;
  result.conceptId = record.conceptId;
  if (record.lifecycle?.deprecatedIn) result.deprecation = "published";
  if (reference.error) result.issues.push(reference.error);
  if (reference.stale)
    result.issues.push("Release evidence is stale or refreshing.");
  const projectionIssues = app.taxonomy
    ? blockingProjectionIssues(app.taxonomy)
    : [];
  if (projectionIssues.length) {
    result.verdict = "unassessable";
    result.issues.push(...projectionIssues);
    return result;
  }
  const input = reference.input!;
  const publicContext = Object.fromEntries(
    [
      ...new Set([
        ...Object.keys(context),
        ...Object.keys(record.context ?? {}),
      ]),
    ].map((axis) => [
      axis,
      context[axis] || declaredDefaultMode(input, axis) || "",
    ]),
  );
  const missingContext = Object.keys(publicContext).find(
    (axis) => !publicContext[axis],
  );
  const candidates = (reference.values.get(record.id) ?? [])
    .filter((row) =>
      Object.entries(row.context).every(
        ([axis, mode]) =>
          mode === (publicContext[axis] ?? declaredDefaultMode(input, axis)),
      ),
    )
    .sort(
      (a, b) => Object.keys(b.context).length - Object.keys(a.context).length,
    );
  const resolved = candidates[0];
  const ambiguous =
    candidates.length > 1 &&
    Object.keys(candidates[0].context).length ===
      Object.keys(candidates[1].context).length &&
    canonicalJson(candidates[0]) !== canonicalJson(candidates[1]);
  const issue =
    comparison?.issue ||
    input.valueResolution?.error ||
    (missingContext
      ? `The reference mode ${missingContext} has no selected or declared default.`
      : undefined) ||
    (input.valueResolution &&
    input.valueResolution.datasetHash !== input.source.hash
      ? "Resolved value evidence belongs to an older main snapshot."
      : undefined) ||
    (ambiguous ? "Reference value resolution is ambiguous." : undefined) ||
    (comparison ? undefined : resolved?.issue) ||
    (!contextMatches(record, publicContext, input, false)
      ? "The released row does not apply to these modes."
      : undefined);
  if (issue || (!comparison && !resolved && record.reference)) {
    result.verdict = "unassessable";
    result.issues.push(
      issue || "The reference alias value has not been resolved.",
    );
    return result;
  }
  const type = foundationValueType(app) ?? foundationValueType(record);
  if (!type) {
    result.verdict = "unassessable";
    result.issues.push(
      "Value comparison is not supported for this token type.",
    );
    return result;
  }
  const assessment = compareTokenValue(
    type,
    comparison ? comparison.appValue : app.value,
    comparison
      ? comparison.referenceValue
      : resolved
        ? resolved.value
        : record.value,
    app.unit,
    record.unit,
    foundationProperty(app) || foundationProperty(record),
  );
  result.verdict = assessment.verdict;
  if (assessment.issue) result.issues.push(assessment.issue);
  return result;
}

export function browserReleaseRecord(
  token: BrowserToken,
  edits: BrowserTokenEdits,
  modeKey: string,
): AnalysisRecord {
  const identity = tokenIdentity(edits, token.sourceId ?? token.id);
  const uuid = token.alias
    ? token.rowId
    : (token.rowId ??
      (identity && assignmentForMode(identity.rows, modeKey)) ??
      token.semantic?.token.uuid ??
      token.style?.token.uuid);
  return {
    id: token.id,
    identity: uuid,
    conceptId: token.id,
    browserTokenId: token.id,
    category: token.alias ? "compatibility-aliases" : "tokens",
    name: token.name,
    tokenType: token.type,
    tokenStatus: token.status,
    taxonomy: token.projection,
    structuredName: token.projection?.flat,
    value: literalAssignment(token).shadows ?? token.value,
    unit: token.displayUnit ? "px" : token.unit,
    classification: token.manual ? "authored" : "generated",
    source: "Studio",
    pointer: "",
  };
}

export function aggregateReleaseStatuses(
  provided: readonly TokenReleaseStatus[],
  reference?: ReleaseReference,
): TokenReleaseStatus {
  const identities = new Set(provided.map((status) => status.identity));
  const concepts = new Set(
    provided.flatMap((status) => (status.conceptId ? [status.conceptId] : [])),
  );
  const missing = reference
    ? [...concepts].flatMap((conceptId) =>
        (reference.concepts.get(conceptId) ?? []).filter(
          (row) =>
            !row.lifecycle?.deprecatedIn && !identities.has(row.identity),
        ),
      )
    : [];
  const statuses: readonly TokenReleaseStatus[] = [
    ...provided,
    ...missing.map(
      (row): TokenReleaseStatus => ({
        lifecycle: "unknown",
        assignment: "unknown",
        stale: reference?.stale ?? false,
        pending: reference?.pending ?? false,
        identity: row.identity,
        conceptId: row.conceptId,
        verdict: "unassessable",
        issues: [`The released mode ${row.name} is missing from this token.`],
      }),
    ),
  ];
  if (!statuses.length)
    return {
      lifecycle: "unknown",
      assignment: "unknown",
      stale: false,
      pending: false,
      issues: ["No token modes are available."],
    };
  const incompleteModes = statuses.filter(
    (status) =>
      status.assignment !== "assigned" ||
      status.verdict === "unassessable" ||
      !status.verdict,
  ).length;
  const allAssigned = statuses.every(
    (status) => status.assignment === "assigned",
  );
  const deprecatedModes = statuses.filter(
    (status) => status.lifecycle === "deprecated",
  ).length;
  return {
    lifecycle: statuses.every((status) => status.lifecycle === "deprecated")
      ? "deprecated"
      : allAssigned
        ? "released"
        : statuses.every((status) => status.lifecycle === "draft")
          ? "draft"
          : "unknown",
    assignment: allAssigned
      ? "assigned"
      : statuses.every((status) => status.assignment === "unassigned")
        ? "unassigned"
        : statuses.some((status) => status.assignment === "ambiguous")
          ? "ambiguous"
          : "unknown",
    verdict: statuses.some((status) => status.verdict === "fail")
      ? "fail"
      : statuses.some((status) => status.verdict === "acceptable")
        ? "acceptable"
        : incompleteModes
          ? "unassessable"
          : "pass",
    stale: statuses.some((status) => status.stale),
    pending: statuses.some((status) => status.pending),
    deprecation: statuses.every((status) => status.deprecation === "published")
      ? "published"
      : statuses.every((status) => status.deprecation === "pending")
        ? "pending"
        : undefined,
    issues: [...new Set(statuses.flatMap((status) => status.issues))],
    ...(incompleteModes && { incompleteModes }),
    ...(deprecatedModes > 0 &&
      deprecatedModes < statuses.length && { deprecatedModes }),
  };
}

export function releaseStatusLabels(status: TokenReleaseStatus): string[] {
  const labels: string[] = [];
  if (status.lifecycle !== "unknown")
    labels.push(
      { draft: "Draft", released: "Released", deprecated: "Deprecated" }[
        status.lifecycle
      ],
    );
  if (status.assignment === "unassigned") labels.push("Unassigned");
  else if (status.assignment === "ambiguous") labels.push("Ambiguous");
  else if (status.assignment === "unknown" || status.verdict === "unassessable")
    labels.push(status.pending ? "Loading" : "Unable to evaluate");
  if (status.verdict === "acceptable") labels.push("Acceptable");
  else if (status.verdict === "fail") labels.push("Different");
  if (status.stale) labels.push("Stale");
  if (status.deprecation === "pending") labels.push("Pending deprecation");
  if (status.deprecatedModes)
    labels.push(
      `${status.deprecatedModes} deprecated ${status.deprecatedModes === 1 ? "mode" : "modes"}`,
    );
  if (status.incompleteModes)
    labels.push(
      `${status.incompleteModes} incomplete ${status.incompleteModes === 1 ? "mode" : "modes"}`,
    );
  return labels;
}
