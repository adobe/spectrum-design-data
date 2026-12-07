// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Pure functions: no I/O, no clock. A history line is the compact form of one
// report. The docs-site page reads these lines only; it never recomputes.

export const HISTORY_SCHEMA_VERSION = 1;

const NOT_MEASURED = "not measured";
const NOT_COMPUTED = "not computed";

const byStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Deep copy with object keys sorted, so equal data serializes identically. */
export function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort(byStr)
        .map((k) => [k, sortKeys(v[k])])
    );
  }
  return v;
}

const numbers = (o) =>
  Object.fromEntries(
    Object.entries(o ?? {}).filter(([, x]) => typeof x === "number")
  );

/** The snapshot key: the explicit date when given, else the repo commit. */
export const snapshotKey = (asOf) => asOf.date ?? asOf.repoSha;

/** Compact, additive-friendly metrics of one report. */
export function compactReport(report) {
  const platforms = {};
  for (const [id, p] of Object.entries(report.platforms)) {
    const m = p.metrics;
    const ov = m.overriddenLive !== undefined ? m.overriddenLive : m.overridden;
    const overriddenLive = ov == null ? null : Math.min(ov, m.shippedLive);
    const v = p.valueDifferences ?? {};
    const k = p.keptLegacyNames;
    platforms[id] = {
      asOf: {
        foundationPin: p.asOf.foundationPin,
        sourceRef: p.asOf.sourceRef,
        sourceRefDetail: p.asOf.sourceRefDetail ?? null,
      },
      stale: Boolean(p.staleManifest),
      recordsUnstable: p.recordsUnstable ?? null,
      shipped: {
        live: m.shippedLive,
        share: m.shippedShare,
        unchanged:
          overriddenLive === null ? null : m.shippedLive - overriddenLive,
        overridden: overriddenLive,
        notShipped: m.liveFoundation - m.shippedLive,
        platformOnly: m.extension ?? null,
        ...(m.manifestShippedLive === undefined
          ? {}
          : {
              manifestLive: m.manifestShippedLive,
              manifestShare: m.manifestShippedShare,
            }),
      },
      ...(p.shippedSource
        ? {
            shippedSource: p.shippedSource,
            shippedNames: p.shippedNames ?? null,
            usedSource: p.usedSource ?? null,
          }
        : {}),
      wireframeApplied: m.wireframeApplied ?? null,
      used:
        p.used === NOT_MEASURED
          ? NOT_MEASURED
          : {
              liveRecords: p.used.liveRecordsUsed,
              share: p.used.liveRecordsUsedShare,
            },
      valueDifferences: {
        names: v.names ?? null,
        unstableNames: v.unstableNames ?? null,
      },
      deprecatedReliance: k === NOT_COMPUTED ? NOT_COMPUTED : numbers(k),
      recipeGaps: p.recipeGaps ?? null,
    };
  }
  const groups = {};
  for (const [g, v] of Object.entries(report.platformLevel?.groups ?? {})) {
    groups[g] = v.computed
      ? {
          computed: true,
          members: v.members,
          missing: v.missing,
          staleMembers: v.staleMembers,
          union: v.union,
          unionShare: v.unionShare,
          intersection: v.intersection,
          intersectionShare: v.intersectionShare,
        }
      : { computed: false, members: [], missing: v.missing };
  }
  return {
    schemaVersion: HISTORY_SCHEMA_VERSION,
    snapshot: snapshotKey(report.asOf),
    asOf: report.asOf,
    liveFoundationRecords: report.asOf.liveNonWireframeFoundationRecords,
    platforms,
    pairwise: {
      pairs: report.pairwise.pairs.map((p) => ({
        a: p.a,
        b: p.b,
        both: p.both,
        union: p.union,
        jaccard: p.jaccard,
      })),
      sharedByAll: report.pairwise.sharedByAll,
      sharedByNone: report.pairwise.sharedByNone,
    },
    platformLevel: groups,
    ...(hasFigma(report.figma) ? { figma: compactFigma(report.figma) } : {}),
  };
}

export const hasFigma = (f) =>
  f !== null && typeof f === "object" && Object.keys(f).length > 0;

/** Per Figma file: the counts, the share matched and the stamp of the file version. */
export function compactFigma(figma) {
  return Object.fromEntries(
    Object.entries(figma).map(([id, x]) => [
      id,
      {
        fileName: x.fileName,
        version: x.version,
        lastModified: x.lastModified,
        matched: x.counts.matched,
        valueMismatch: x.counts.valueMismatch,
        multiModeMismatch: x.counts.multiModeMismatch,
        figmaOnly: x.counts.figmaOnly,
        designDataOnly: x.counts.designDataOnly,
        skipped: x.counts.skipped,
        compared: x.compared,
        share: x.matchedShare,
      },
    ]),
  );
}

export const toLine = (entry) => JSON.stringify(sortKeys(entry));

/** Each non-blank line with its 1-based line number in the file. */
export function parseHistoryLines(text) {
  const out = [];
  text.split("\n").forEach((raw, i) => {
    if (!raw.trim()) return;
    const line = i + 1;
    let entry;
    try {
      entry = JSON.parse(raw);
    } catch (e) {
      throw new Error(`history line ${line} is not valid JSON (${e.name})`);
    }
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`history line ${line} is not a JSON object`);
    }
    out.push({ entry, line, raw });
  });
  return out;
}

export const parseHistory = (text) =>
  parseHistoryLines(text).map((l) => l.entry);

const sortKey = (e) => e.asOf?.date ?? "\uffff";

/** Stable sort by source date, oldest first; undated (commit-keyed) lines sort last. */
export const sortSnapshots = (lines) =>
  lines
    .map((l, i) => [l, i])
    .sort((x, y) => byStr(sortKey(x[0]), sortKey(y[0])) || x[1] - y[1])
    .map(([l]) => l);

/** The newest snapshot by source date; ties go to the later line. */
export const latestSnapshot = (lines) => sortSnapshots(lines).at(-1);

/**
 * Add `entry` to the history text. An entry with the same snapshot key replaces
 * the existing line; otherwise it is added. Lines end up sorted by source date,
 * so back-filling an older date never becomes the newest. Returns the new text.
 */
export function upsertHistory(text, entry) {
  const lines = parseHistory(text);
  const i = lines.findIndex((l) => l.snapshot === entry.snapshot);
  if (i >= 0) lines[i] = entry;
  else lines.push(entry);
  return `${sortSnapshots(lines).map(toLine).join("\n")}\n`;
}
