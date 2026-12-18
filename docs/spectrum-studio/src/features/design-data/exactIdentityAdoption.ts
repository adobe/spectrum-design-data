// Copyright 2026 Adobe. All rights reserved.
import type { AnalysisRecord } from "./comparison";
import type { ColorOpacityConcept } from "./colorOpacityAssessment";
import { isDeprecatedInventoryToken } from "./tokenInventory";
import type { BrowserTokenEdits } from "../tokens/browserEditTypes";

/**
 * Identity adoption. A Studio token takes design-data's concept ID and row
 * UUIDs only when the analysis paired every one of its mode rows, one-to-one,
 * with a single design-data concept whose name agrees exactly and whose value
 * passes in every mode. Colors may pass as close (Delta E 2000 below 2, same
 * alpha); every other type must be exact. When both rows are aliases, they
 * pass when they point to the same token, whatever that token resolves to.
 * Anything less stays for review.
 * A reviewer may approve a skipped token whose only problems are name or
 * value differences; it keeps Studio's value and the difference stays visible.
 */
export interface ExactAdoption {
  studioConceptId: string;
  conceptId: string;
  /** Studio row UUID -> design-data row UUID. */
  rows: Record<string, string>;
  label: string;
  /** At least one color value is close rather than exactly equal. */
  close?: boolean;
  /** The user approved this link despite name or value differences. */
  approved?: boolean;
}

export interface SkippedAdoption {
  studioConceptId: string;
  label: string;
  reason: string;
  /** The single design-data token every row pairs with, when there is one. */
  candidate?: string;
  /** Only name or value differences remain, so the user may approve the link. */
  approvable?: boolean;
  /** Per-mode evidence for side-by-side review. */
  rows?: ReviewRow[];
}

export interface ReviewRow {
  context: Record<string, string>;
  studioName?: string;
  designDataName: string;
  studioValue?: unknown;
  designDataValue?: unknown;
  verdict: string;
  deltaE2000?: number;
  /** Name of the token each side aliases, when it is an alias. */
  studioAlias?: string;
  designDataAlias?: string;
  /** Row IDs, so a reviewer can see how the modes pair up. */
  studioRowId?: string;
  designDataRowId?: string;
}

/** A Studio token that already uses design-data's concept ID. */
export interface LinkedToken {
  conceptId: string;
  label: string;
  /** Name, value or row-ID differences still open for review. */
  differences?: string;
  /** Per-mode evidence, present when the generated name or a value differs. */
  rows?: ReviewRow[];
  /** Studio row UUID -> design-data row UUID for one-to-one rows whose IDs still differ. */
  rowIds?: Record<string, string>;
}

/**
 * Studio row UUID -> design-data row UUID for rows that pair exactly
 * one-to-one. A row with several partners on either side is left out.
 */
export function oneToOneRowIds(
  pairs: Iterable<readonly [string, string]>,
): Record<string, string> {
  const byStudio = new Map<string, Set<string>>();
  const byReference = new Map<string, Set<string>>();
  for (const [studioRow, referenceRow] of pairs) {
    byStudio.set(
      studioRow,
      (byStudio.get(studioRow) ?? new Set()).add(referenceRow),
    );
    byReference.set(
      referenceRow,
      (byReference.get(referenceRow) ?? new Set()).add(studioRow),
    );
  }
  const rows: Record<string, string> = {};
  for (const [studioRow, referenceRows] of byStudio) {
    const [referenceRow, ...others] = referenceRows;
    if (!others.length && byReference.get(referenceRow)!.size === 1)
      rows[studioRow] = referenceRow;
  }
  return rows;
}

export interface ExactAdoptionPlan {
  adoptions: ExactAdoption[];
  skipped: SkippedAdoption[];
  linked: LinkedToken[];
}

const tokenRecords = (records: readonly AnalysisRecord[]) =>
  records.filter(
    (record) =>
      record.category === "tokens" &&
      record.conceptId &&
      record.identity &&
      !isDeprecatedInventoryToken(record),
  );

export function planExactIdentityAdoptions(
  concepts: readonly ColorOpacityConcept[],
  app: readonly AnalysisRecord[],
  reference: readonly AnalysisRecord[],
  /** Studio concept IDs the user approved despite name or value differences. */
  approved: ReadonlySet<string> = new Set(),
): ExactAdoptionPlan {
  const appRows = new Map<string, Set<string>>();
  for (const record of tokenRecords(app))
    appRows.set(
      record.conceptId!,
      (appRows.get(record.conceptId!) ?? new Set()).add(record.identity!),
    );
  const referenceRows = new Map<string, Set<string>>();
  for (const record of tokenRecords(reference))
    referenceRows.set(
      record.conceptId!,
      (referenceRows.get(record.conceptId!) ?? new Set()).add(record.identity!),
    );
  const byRow = (records: readonly AnalysisRecord[]) =>
    new Map(
      records
        .filter((record) => record.identity)
        .map((record) => [record.identity!, record]),
    );
  const byConcept = (records: readonly AnalysisRecord[]) =>
    new Map(
      records
        .filter((record) => record.conceptId)
        .map((record) => [record.conceptId!, record]),
    );
  const appByRow = byRow(app);
  const appByConcept = byConcept(app);
  const referenceByRow = byRow(reference);
  const referenceByConcept = byConcept(reference);
  /** A legacy name when design-data has one, else Studio's name for the same token. */
  const displayName = (record: AnalysisRecord, fromReference: boolean) => {
    if (record.structuredName?.legacyKey)
      return String(record.structuredName.legacyKey);
    if (fromReference && record.conceptId)
      return appByConcept.get(record.conceptId)?.name ?? record.name;
    return record.name;
  };
  /**
   * The token an alias points to. `$ref` holds either a row ID or a concept
   * ID; either way the target is compared by its concept ID.
   */
  const aliasTarget = (
    record: AnalysisRecord | undefined,
    fromReference: boolean,
  ) => {
    if (!record?.reference) return;
    const target = fromReference
      ? (referenceByRow.get(record.reference) ??
        referenceByConcept.get(record.reference))
      : (appByRow.get(record.reference) ?? appByConcept.get(record.reference));
    return {
      name: target ? displayName(target, fromReference) : record.reference,
      key: target?.conceptId ?? record.reference,
    };
  };
  interface Evidence {
    label: string;
    targets: Set<string>;
    pairs: [string, string][];
    /** Name or value differences a reviewer may accept. */
    problems: Set<string>;
    /** Problems no approval can override. */
    blockers: Set<string>;
    close: boolean;
    rows: ReviewRow[];
  }
  const evidence = new Map<string, Evidence>();
  for (const concept of concepts)
    for (const row of concept.rows) {
      const studioConceptId = row.app?.conceptId;
      if (!studioConceptId) continue;
      const entry = evidence.get(studioConceptId) ?? {
        label: concept.label,
        targets: new Set(),
        pairs: [],
        problems: new Set(),
        blockers: new Set(),
        close: false,
        rows: [],
      };
      evidence.set(studioConceptId, entry);
      const studioAlias = aliasTarget(row.app, false);
      const designDataAlias = aliasTarget(row.reference, true);
      // Two aliases match when they point to the same token; the resolved
      // values belong to that token's own review.
      const bothAliases = Boolean(studioAlias && designDataAlias);
      const verdict = bothAliases
        ? studioAlias!.key === designDataAlias!.key
          ? "pass"
          : "fail"
        : row.verdict;
      entry.rows.push({
        context: row.context,
        studioName: row.app?.name,
        designDataName: row.reference.name,
        studioValue: row.appValue,
        designDataValue: row.referenceValue,
        verdict,
        ...(row.deltaE2000 === undefined || bothAliases
          ? {}
          : { deltaE2000: row.deltaE2000 }),
        ...(studioAlias ? { studioAlias: studioAlias.name } : {}),
        ...(designDataAlias ? { designDataAlias: designDataAlias.name } : {}),
        ...(row.app?.identity ? { studioRowId: row.app.identity } : {}),
        ...(row.reference.identity
          ? { designDataRowId: row.reference.identity }
          : {}),
      });
      if (row.reference.conceptId) entry.targets.add(row.reference.conceptId);
      if (concept.differences.length)
        entry.problems.add(
          `name differs (${concept.differences.map((difference) => difference.field).join(", ")})`,
        );
      if (bothAliases) {
        if (verdict === "fail")
          entry.problems.add(
            referenceByConcept.has(studioAlias!.key)
              ? "the alias points to a different token"
              : "the alias target isn't linked to design-data yet",
          );
      }
      // "acceptable" is the color tolerance verdict; it never applies to other types.
      else if (row.verdict === "acceptable") entry.close = true;
      else if (row.verdict === "unassessable")
        entry.blockers.add(
          `a value could not be compared${row.issues[0] ? ` (${row.issues[0]})` : ""}`,
        );
      else if (row.verdict !== "pass") entry.problems.add("a value differs");
      if ((row.candidateIds?.length ?? 0) > 1)
        entry.blockers.add("several Studio rows could match");
      if (row.app?.identity && row.reference.identity)
        entry.pairs.push([row.app.identity, row.reference.identity]);
    }
  const claims = new Map<string, string[]>();
  for (const [studioConceptId, entry] of evidence)
    for (const target of entry.targets)
      claims.set(target, [...(claims.get(target) ?? []), studioConceptId]);
  const plan: ExactAdoptionPlan = { adoptions: [], skipped: [], linked: [] };
  for (const [studioConceptId, entry] of [...evidence].sort(([a], [b]) =>
    a.localeCompare(b, "en"),
  )) {
    // Already shares the concept: extra Studio modes are enhancements, not a mismatch.
    // A design-data token without a concept ID is linked once every paired row shares its ID.
    const rowLinked =
      entry.targets.size === 0 &&
      entry.pairs.length > 0 &&
      entry.pairs.every(([studioRow, uuid]) => studioRow === uuid);
    if (
      rowLinked ||
      (entry.targets.size === 1 && entry.targets.has(studioConceptId))
    ) {
      const problems = [...entry.problems, ...entry.blockers];
      if (entry.close) problems.push("a value is close but not exact");
      if (entry.pairs.some(([studioRow, uuid]) => studioRow !== uuid))
        problems.push("row IDs differ");
      const reviewRows =
        entry.problems.size > 0 ||
        entry.rows.some((row) => row.verdict === "acceptable");
      const rowIds = Object.fromEntries(
        Object.entries(oneToOneRowIds(entry.pairs)).filter(
          ([studioRow, uuid]) => studioRow !== uuid,
        ),
      );
      plan.linked.push({
        conceptId: studioConceptId,
        label: entry.label,
        ...(problems.length ? { differences: problems.sort().join("; ") } : {}),
        ...(reviewRows ? { rows: entry.rows } : {}),
        ...(Object.keys(rowIds).length ? { rowIds } : {}),
      });
      continue;
    }
    const pairing = pairRows(studioConceptId, entry);
    const reviewable = [
      ...entry.problems,
      ...(typeof pairing === "string" ? [] : pairing.mismatches),
    ].sort();
    const blocking = [...entry.blockers].sort();
    const candidate =
      entry.targets.size === 1 ? [...entry.targets][0] : undefined;
    if (
      typeof pairing === "string" ||
      blocking.length ||
      (reviewable.length && !approved.has(studioConceptId))
    ) {
      plan.skipped.push({
        studioConceptId,
        label: entry.label,
        reason: [
          ...reviewable,
          ...blocking,
          ...(typeof pairing === "string" ? [pairing] : []),
        ].join("; "),
        ...(candidate ? { candidate } : {}),
        ...(typeof pairing !== "string" && !blocking.length
          ? { approvable: true }
          : {}),
        rows: entry.rows,
      });
      continue;
    }
    plan.adoptions.push({
      studioConceptId,
      conceptId: pairing.conceptId,
      rows: pairing.rows,
      label: entry.label,
      ...(entry.close ? { close: true } : {}),
      ...(reviewable.length ? { approved: true } : {}),
    });
  }
  return plan;

  /**
   * Pairing with one unclaimed design-data token, or why no approval can link it.
   * A Studio row takes a design-data row ID only when the two pair exactly
   * one-to-one; any other Studio row keeps its own ID. Split or extra Studio
   * modes are reported as mismatches that a reviewer may approve.
   */
  function pairRows(
    studioConceptId: string,
    entry: Evidence,
  ):
    | { conceptId: string; rows: Record<string, string>; mismatches: string[] }
    | string {
    if (entry.targets.size > 1)
      return "rows pair with several design-data tokens";
    // A design-data token without a concept ID links by row only: Studio
    // keeps its own concept ID and takes design-data's row IDs.
    const conceptless = entry.targets.size === 0;
    if (conceptless && !entry.pairs.length)
      return "design-data's token has no concept ID or row to pair";
    const conceptId = conceptless ? studioConceptId : [...entry.targets][0];
    if (!conceptless && (claims.get(conceptId)?.length ?? 0) > 1)
      return "another Studio token pairs with the same design-data token";
    const byStudio = new Map<string, Set<string>>();
    const byReference = new Map<string, Set<string>>();
    for (const [studioRow, referenceRow] of entry.pairs) {
      byStudio.set(
        studioRow,
        (byStudio.get(studioRow) ?? new Set()).add(referenceRow),
      );
      byReference.set(
        referenceRow,
        (byReference.get(referenceRow) ?? new Set()).add(studioRow),
      );
    }
    const studio = appRows.get(studioConceptId) ?? new Set();
    const target = conceptless
      ? new Set(byReference.keys())
      : (referenceRows.get(conceptId) ?? new Set());
    if ([...target].some((uuid) => !byReference.has(uuid)))
      return "Studio has no row for one of design-data's modes";
    const mismatches: string[] = conceptless
      ? ["design-data's token has no concept ID"]
      : [];
    if (
      [...byStudio.values(), ...byReference.values()].some(
        (paired) => paired.size > 1,
      )
    )
      mismatches.push("Studio and design-data split their modes differently");
    if ([...studio].some((uuid) => !byStudio.has(uuid)))
      mismatches.push("design-data has no row for one of Studio's modes");
    const paired = oneToOneRowIds(entry.pairs);
    const rows: Record<string, string> = {};
    for (const uuid of studio) rows[uuid] = paired[uuid] ?? uuid;
    return { conceptId, rows, mismatches };
  }
}

/** Re-key adoptions by the Studio source coordinate that owns each identity. */
export function adoptionsBySource(
  edits: BrowserTokenEdits,
  adoptions: readonly ExactAdoption[],
): Map<string, { conceptId: string; rows: Record<string, string> }> {
  const byConcept = new Map(
    adoptions.map((adoption) => [adoption.studioConceptId, adoption]),
  );
  const result = new Map<
    string,
    { conceptId: string; rows: Record<string, string> }
  >();
  for (const edit of Object.values(edits)) {
    const identity = edit.authoring?.identity;
    const adoption = identity && byConcept.get(identity.conceptId);
    if (!identity || !adoption) continue;
    const rows: Record<string, string> = {};
    for (const [context, uuid] of Object.entries(identity.rows)) {
      const adopted = adoption.rows[uuid];
      if (!adopted) break;
      rows[context] = adopted;
    }
    if (Object.keys(rows).length !== Object.keys(identity.rows).length)
      continue;
    result.set(identity.sourceId, { conceptId: adoption.conceptId, rows });
  }
  return result;
}
