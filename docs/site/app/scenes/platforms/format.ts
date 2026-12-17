// Copyright 2026 Adobe. All rights reserved.
import type { PlatformFigures, PlatformSnapshot } from "../../types";

const PLATFORM_NAMES: Record<string, string> = {
  "web-components": "Web Components",
  "react-spectrum": "React Spectrum",
  ios: "iOS",
  android: "Android",
};

const GROUP_NAMES: Record<string, string> = {
  web: "Web",
  mobile: "Mobile",
};

export const platformName = (id: string) => PLATFORM_NAMES[id] ?? id;
export const groupName = (id: string) => GROUP_NAMES[id] ?? id;

export const formatInt = (n: number | null | undefined) =>
  typeof n === "number" && Number.isFinite(n)
    ? n.toLocaleString("en-US")
    : "n/a";

export const percentOneDecimal = (numerator: number, denominator: number) =>
  denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : 0;

export const snapshotStamp = (snap: PlatformSnapshot) =>
  snap.asOf?.date ?? snap.snapshot ?? "";

export const platformIds = (snap: PlatformSnapshot) =>
  Object.keys(snap.platforms).sort();

export function sortSnapshots(
  snapshots: readonly PlatformSnapshot[],
): PlatformSnapshot[] {
  return [...snapshots].sort((a, b) =>
    snapshotStamp(a).localeCompare(snapshotStamp(b)),
  );
}

export function hasShippedCounts(figures: PlatformFigures): boolean {
  const s = figures.shipped;
  return (
    typeof s.unchanged === "number" &&
    typeof s.overridden === "number" &&
    typeof s.notShipped === "number" &&
    typeof s.platformOnly === "number"
  );
}

export interface CautionItem {
  kind: "Stale" | "Not stable";
  text: string;
}

export function cautionsFor(
  figures: PlatformFigures,
  latest: PlatformSnapshot,
): CautionItem[] {
  const out: CautionItem[] = [];
  if (figures.stale) {
    const others = platformIds(latest)
      .filter((other) => !latest.platforms[other].stale)
      .map((other) => latest.platforms[other].asOf.foundationPin);
    const uniqueOthers = [...new Set(others)];
    out.push({
      kind: "Stale",
      text: `Its foundation version (${figures.asOf.foundationPin}) differs from the version the other platforms use${uniqueOthers.length ? ` (${uniqueOthers.join(", ")})` : ""}, so its figures are not comparable until its foundation version is refreshed.`,
    });
  }
  if (figures.valueDifferences?.unstableNames > 0 || figures.recordsUnstable) {
    out.push({
      kind: "Not stable",
      text: figures.recordsUnstable
        ? "The tooling returned different records on two runs, so these figures are not reproducible."
        : `The tooling resolved ${formatInt(figures.valueDifferences.unstableNames)} values differently on repeat runs; the value-difference count leaves them out and varies from run to run.`,
    });
  }
  return out;
}

export function legacyRelianceCount(figures: PlatformFigures): number | null {
  const d = figures.deprecatedReliance;
  if (!d || typeof d !== "object") return null;
  return typeof d.deprecatedOnly === "number" ? d.deprecatedOnly : null;
}

export const LEGACY_BUCKETS = [
  { key: "valueChanging", label: "Replacement has a different value" },
  { key: "sameValueRename", label: "Same value, renamed" },
  { key: "noReplacement", label: "No replacement" },
  { key: "replacementDeprecated", label: "Replacement is also retired" },
  { key: "unresolved", label: "Replacement not found" },
] as const;

export type LegacyBucketKey = (typeof LEGACY_BUCKETS)[number]["key"];

export function splitLegacyBuckets(
  d: NonNullable<PlatformFigures["deprecatedReliance"]>,
) {
  const total = d.deprecatedOnly;
  const values: Record<LegacyBucketKey, number> = {
    valueChanging: typeof d.valueChanging === "number" ? d.valueChanging : 0,
    sameValueRename:
      typeof d.sameValueRename === "number" ? d.sameValueRename : 0,
    noReplacement: typeof d.noReplacement === "number" ? d.noReplacement : 0,
    replacementDeprecated:
      typeof d.replacementDeprecated === "number" ? d.replacementDeprecated : 0,
    unresolved: typeof d.unresolved === "number" ? d.unresolved : 0,
  };
  const sum = Object.values(values).reduce((acc, n) => acc + n, 0);
  return { total, values, other: total - sum };
}

export function missingMembersText(
  snap: PlatformSnapshot,
  missing: readonly string[],
  lead = false,
): string {
  const per = missing.filter((id) => Boolean(snap.platforms[id]));
  const none = missing.filter((id) => !snap.platforms[id]);
  return [
    per.length
      ? `${per.map(platformName).join(", ")} ${per.length === 1 ? "is" : "are"} shown per platform only (no manifest yet) and not in these figures`
      : "",
    none.length
      ? lead
        ? `no ${none.map(platformName).join(", ")} data yet`
        : `${none.map(platformName).join(", ")} has no data yet`
      : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function heatLevel(jaccard: number): 0 | 1 | 2 | 3 | 4 {
  return Math.min(4, Math.max(0, Math.floor(jaccard * 5))) as 0 | 1 | 2 | 3 | 4;
}

export function splitSourceRef(sourceRef: string | null | undefined): {
  repo: string;
  commit: string;
} {
  if (!sourceRef) return { repo: "Not recorded", commit: "" };
  const at = sourceRef.lastIndexOf("@");
  if (at <= 0) return { repo: sourceRef, commit: "" };
  return { repo: sourceRef.slice(0, at), commit: sourceRef.slice(at + 1) };
}
