// Copyright 2026 Adobe. All rights reserved.
import { useId } from "react";
import { InfoTip } from "../../components/InfoTip";
import { Schedule, type ScheduleColumn } from "../../components/Schedule";
import { Caption, Cell } from "../../components/Sheet";
import { useWidth } from "../../components/useWidth";
import s from "../../site.module.css";
import type {
  PlatformFigures,
  PlatformGroup,
  PlatformSnapshot,
} from "../../types";
import p from "../PlatformsScene.module.css";
import {
  LEGACY_BUCKETS,
  cautionsFor,
  formatInt,
  groupName,
  hasShippedCounts,
  heatLevel,
  legacyRelianceCount,
  missingMembersText,
  percentOneDecimal,
  platformIds,
  platformName,
  snapshotStamp,
  sortSnapshots,
  splitLegacyBuckets,
  splitSourceRef,
} from "./format";

interface PlatformRow {
  id: string;
  figures: PlatformFigures;
}

interface GroupRow {
  id: string;
  group: PlatformGroup;
}

const HEAT_CLASS = [p.heat0, p.heat1, p.heat2, p.heat3, p.heat4] as const;

function LegendSwatch({
  kind,
}: {
  kind: "unchanged" | "overridden" | "notShipped" | "platformOnly";
}) {
  if (kind === "unchanged") {
    return (
      <svg
        className={p.legendSwatch}
        viewBox="0 0 18 12"
        aria-hidden="true"
        focusable="false"
      >
        <rect
          className={p.segUnchanged}
          x="0"
          y="0"
          width="18"
          height="12"
          rx="1"
        />
      </svg>
    );
  }
  if (kind === "overridden") {
    return (
      <svg
        className={p.legendSwatch}
        viewBox="0 0 18 12"
        aria-hidden="true"
        focusable="false"
      >
        <rect
          className={p.segOverriddenBg}
          x="0.5"
          y="0.5"
          width="17"
          height="11"
          rx="1"
        />
        <path
          className={p.segOverriddenLine}
          d="M-2 10L8 0M4 12L16 0M12 12L20 4"
        />
        <rect
          className={p.segOverriddenBorder}
          fill="none"
          x="0.5"
          y="0.5"
          width="17"
          height="11"
          rx="1"
        />
      </svg>
    );
  }
  if (kind === "notShipped") {
    return (
      <svg
        className={p.legendSwatch}
        viewBox="0 0 18 12"
        aria-hidden="true"
        focusable="false"
      >
        <rect
          className={p.segNotShipped}
          x="0.5"
          y="0.5"
          width="17"
          height="11"
          rx="1"
        />
      </svg>
    );
  }
  return (
    <svg
      className={p.legendSwatch}
      viewBox="0 0 18 12"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        className={p.segPlatformOnlyBg}
        x="0.5"
        y="0.5"
        width="17"
        height="11"
        rx="1"
      />
      <path
        className={p.segPlatformOnlyLine}
        d="M0 10L10 0M6 12L18 0M14 12L18 8M0 2L10 12M6 0L18 12M14 0L18 4"
      />
      <rect
        className={p.segPlatformOnlyBorder}
        fill="none"
        x="0.5"
        y="0.5"
        width="17"
        height="11"
        rx="1"
      />
    </svg>
  );
}

function StackedBarsChart({
  snap,
  rows,
}: {
  snap: PlatformSnapshot;
  rows: readonly PlatformRow[];
}) {
  const uid = useId();
  const hatchId = `${uid}-overridden`;
  const crossId = `${uid}-platform-only`;
  const [wrapRef, measuredWidth] = useWidth<HTMLDivElement>();

  const maxTotal = Math.max(
    snap.liveFoundationRecords,
    1,
    ...rows
      .filter((r) => hasShippedCounts(r.figures))
      .map((r) => {
        const x = r.figures.shipped;
        return x.unchanged + x.overridden + x.notShipped + x.platformOnly;
      }),
  );

  const W = measuredWidth > 0 ? measuredWidth : 760;
  const narrow = W < 480;
  const labelX = narrow ? 0 : 124;
  const rightPad = narrow ? 46 : 56;
  const barW = Math.max(120, W - labelX - rightPad);
  const topPad = 24;
  const rowH = narrow ? 50 : 38;
  const barH = 22;
  const chartH = topPad + rows.length * rowH + 8;
  const foundationX = labelX + (snap.liveFoundationRecords / maxTotal) * barW;

  const ariaSummary = rows
    .map((r) => {
      const x = r.figures.shipped;
      if (!hasShippedCounts(r.figures)) return `${platformName(r.id)}: n/a`;
      return `${platformName(r.id)}: ${formatInt(x.unchanged)} same as foundation, ${formatInt(x.overridden)} overridden, ${formatInt(x.notShipped)} not shipped, ${formatInt(x.platformOnly)} platform-only`;
    })
    .join(". ");

  const numbersColumns: readonly ScheduleColumn<PlatformRow>[] = [
    { key: "platform", label: "Platform", render: (r) => platformName(r.id) },
    {
      key: "unchanged",
      label: "Same as foundation",
      kind: "num",
      render: (r) => formatInt(r.figures.shipped.unchanged),
    },
    {
      key: "overridden",
      label: "Overridden",
      kind: "num",
      render: (r) => formatInt(r.figures.shipped.overridden),
    },
    {
      key: "notShipped",
      label: "Not shipped",
      kind: "num",
      render: (r) => formatInt(r.figures.shipped.notShipped),
    },
    {
      key: "platformOnly",
      label: "Platform-only",
      kind: "num",
      render: (r) => formatInt(r.figures.shipped.platformOnly),
    },
  ];

  const platformOnlyLeaders = rows.filter(
    (r) => r.figures.shipped.platformOnly > snap.liveFoundationRecords / 2,
  );
  const captionFact =
    platformOnlyLeaders.length > 0
      ? platformOnlyLeaders
          .map(
            (r) =>
              `${platformName(r.id)} defines ${formatInt(r.figures.shipped.platformOnly)} platform-only records outside the ${formatInt(snap.liveFoundationRecords)} foundation records.`,
          )
          .join(" ")
      : `Measured against ${formatInt(snap.liveFoundationRecords)} live non-wireframe foundation records.`;

  return (
    <Cell as="figure" className={p.figureCell} order={8}>
      <div className={p.figureBody}>
        <div className={p.figureHead}>
          <h2 className={p.subHeading}>
            <span>What each platform ships</span>
            <InfoTip id="platforms.ships" label="What each platform ships" />
          </h2>
          <span className={p.metaMono}>
            Records, as of {snapshotStamp(snap)}
          </span>
        </div>

        <div className={p.chartWrap} ref={wrapRef}>
          <svg
            className={p.chartSvg}
            viewBox={`0 0 ${W} ${chartH}`}
            role="img"
            aria-label={ariaSummary}
          >
            <defs>
              <pattern
                id={hatchId}
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="6" height="6" className={p.segOverriddenBg} />
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  className={p.segOverriddenLine}
                />
              </pattern>
              <pattern
                id={crossId}
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="6" height="6" className={p.segPlatformOnlyBg} />
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  className={p.segPlatformOnlyLine}
                />
                <line
                  x1="0"
                  y1="0"
                  x2="6"
                  y2="0"
                  className={p.segPlatformOnlyLine}
                />
              </pattern>
            </defs>

            <line
              className={p.chartRefLine}
              x1={foundationX}
              y1={topPad - 6}
              x2={foundationX}
              y2={chartH - 4}
            />
            <text
              className={p.chartMono}
              x={foundationX}
              y={13}
              textAnchor="middle"
            >
              {formatInt(snap.liveFoundationRecords)} foundation
            </text>

            {rows.map((r, index) => {
              const rowTop = topPad + index * rowH;
              const y = narrow ? rowTop + 18 : rowTop;
              const x = r.figures.shipped;
              const countsOk = hasShippedCounts(r.figures);
              const total = countsOk
                ? x.unchanged + x.overridden + x.notShipped + x.platformOnly
                : 0;
              const wUnchanged = countsOk ? (x.unchanged / maxTotal) * barW : 0;
              const wOverridden = countsOk
                ? (x.overridden / maxTotal) * barW
                : 0;
              const wNotShipped = countsOk
                ? (x.notShipped / maxTotal) * barW
                : 0;
              const wPlatformOnly = countsOk
                ? (x.platformOnly / maxTotal) * barW
                : 0;
              const xOverridden = labelX + wUnchanged;
              const xNotShipped = xOverridden + wOverridden;
              const xPlatformOnly = xNotShipped + wNotShipped;
              const endX =
                labelX + wUnchanged + wOverridden + wNotShipped + wPlatformOnly;

              return (
                <g key={r.id}>
                  <text
                    className={p.chartLabel}
                    x={narrow ? 0 : labelX - 10}
                    y={narrow ? rowTop + 12 : y + 15}
                    textAnchor={narrow ? "start" : "end"}
                  >
                    {platformName(r.id)}
                  </text>
                  {countsOk ? (
                    <>
                      {wUnchanged > 0 ? (
                        <rect
                          className={p.segUnchanged}
                          x={labelX}
                          y={y}
                          width={wUnchanged}
                          height={barH}
                        >
                          <title>{`${platformName(r.id)}, same as foundation: ${formatInt(x.unchanged)}`}</title>
                        </rect>
                      ) : null}
                      {wOverridden > 0 ? (
                        <rect
                          fill={`url(#${hatchId})`}
                          className={p.segOverriddenBorder}
                          x={xOverridden}
                          y={y + 0.5}
                          width={wOverridden}
                          height={barH - 1}
                        >
                          <title>{`${platformName(r.id)}, overridden: ${formatInt(x.overridden)}`}</title>
                        </rect>
                      ) : null}
                      {wNotShipped > 0 ? (
                        <rect
                          className={p.segNotShipped}
                          x={xNotShipped + 0.5}
                          y={y + 0.5}
                          width={Math.max(0, wNotShipped - 1)}
                          height={barH - 1}
                        >
                          <title>{`${platformName(r.id)}, not shipped: ${formatInt(x.notShipped)}`}</title>
                        </rect>
                      ) : null}
                      {wPlatformOnly > 0 ? (
                        <rect
                          fill={`url(#${crossId})`}
                          className={p.segPlatformOnlyBorder}
                          x={xPlatformOnly + 0.5}
                          y={y + 0.5}
                          width={Math.max(0, wPlatformOnly - 1)}
                          height={barH - 1}
                        >
                          <title>{`${platformName(r.id)}, platform-only: ${formatInt(x.platformOnly)}`}</title>
                        </rect>
                      ) : null}
                      <text
                        className={p.chartMono}
                        x={endX + 8}
                        y={y + 15}
                        textAnchor="start"
                      >
                        {formatInt(total)}
                      </text>
                    </>
                  ) : (
                    <text className={p.chartMono} x={labelX} y={y + 15}>
                      n/a: no manifest, so the split is not computed
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <ul className={p.legend}>
          <li className={p.legendItem}>
            <LegendSwatch kind="unchanged" />
            <span>Same as foundation</span>
          </li>
          <li className={p.legendItem}>
            <LegendSwatch kind="overridden" />
            <span>Overridden</span>
            <InfoTip id="platforms.overridden" label="Overridden" />
          </li>
          <li className={p.legendItem}>
            <LegendSwatch kind="notShipped" />
            <span>Not shipped</span>
          </li>
          <li className={p.legendItem}>
            <LegendSwatch kind="platformOnly" />
            <span>Platform-only</span>
            <InfoTip id="platforms.platformOnly" label="Platform-only" />
          </li>
        </ul>

        <swc-accordion quiet size="s" className={p.disclosure}>
          <swc-accordion-item>
            <span slot="label">Show the numbers</span>
            <Schedule
              caption={`Records by platform, as of ${snapshotStamp(snap)}`}
              captionHidden
              columns={numbersColumns}
              rows={rows}
              rowKey={(r) => r.id}
            />
          </swc-accordion-item>
        </swc-accordion>
      </div>
      <Caption
        title="Foundation and platform-only records by platform"
        meta={captionFact}
      />
    </Cell>
  );
}

function ShareCell({ share, detail }: { share: number; detail: string }) {
  const clamped = Math.max(0, Math.min(100, share));
  return (
    <div className={p.shareCell}>
      <div className={p.shareTop}>
        <span className={p.cellValueStrong}>{clamped.toFixed(1)}%</span>
        <span className={p.cellValueSub}>{detail}</span>
      </div>
      <div className={p.shareTrack} aria-hidden="true">
        <div className={p.shareFill} style={{ inlineSize: `${clamped}%` }} />
      </div>
    </div>
  );
}

function LegacyCountCell({ count, max }: { count: number; max: number }) {
  const pct =
    max > 0
      ? Math.max(count > 0 ? 2 : 0, Math.min(100, (count / max) * 100))
      : 0;
  return (
    <div className={p.legacyCell}>
      <span className={p.cellValueStrong}>{formatInt(count)}</span>
      <div className={p.legacyTrack} aria-hidden="true">
        <div className={p.legacyFill} style={{ inlineSize: `${pct}%` }} />
      </div>
    </div>
  );
}

function EmptyDash() {
  return (
    <span className={p.emptyDash} aria-label="None">
      —
    </span>
  );
}

export function AlignmentView({
  snapshots,
}: {
  snapshots: readonly PlatformSnapshot[];
}) {
  const history = sortSnapshots(snapshots);
  const latest = history[history.length - 1];
  if (!latest) return null;

  const ids = platformIds(latest);
  const rows: PlatformRow[] = ids.map((id) => ({
    id,
    figures: latest.platforms[id],
  }));
  const live = latest.liveFoundationRecords;

  const missingIds = [
    ...new Set(
      Object.values(latest.platformLevel ?? {}).flatMap((g) => g.missing ?? []),
    ),
  ];
  const pendingIds = missingIds.filter((id) => !latest.platforms[id]);
  const perOnlyIds = missingIds.filter((id) => Boolean(latest.platforms[id]));

  const measuredUsedPlatforms = ids
    .filter((id) => typeof latest.platforms[id].used === "object")
    .map(platformName);

  const maxLegacy = Math.max(
    1,
    ...rows.map((r) => legacyRelianceCount(r.figures) ?? 0),
  );

  const headlineColumns: readonly ScheduleColumn<PlatformRow>[] = [
    {
      key: "platform",
      label: "Platform",
      width: "15%",
      render: (r) => <span className={p.rowName}>{platformName(r.id)}</span>,
    },
    {
      key: "shipped",
      label: "Shipped",
      info: "platforms.shipped",
      width: "22%",
      render: (r) => (
        <ShareCell
          share={r.figures.shipped.share}
          detail={`${formatInt(r.figures.shipped.live)} of ${formatInt(live)}`}
        />
      ),
    },
    {
      key: "used",
      label: "Used",
      info: "platforms.used",
      width: "21%",
      render: (r) =>
        typeof r.figures.used === "object" ? (
          <ShareCell
            share={r.figures.used.share}
            detail={`${formatInt(r.figures.used.liveRecords)} records`}
          />
        ) : (
          <span className={p.notMeasuredCell}>
            <span className={p.emptyDash} aria-hidden="true">
              —
            </span>
            <span>Not measured</span>
          </span>
        ),
    },
    {
      key: "legacy",
      label: "Legacy names still relied on",
      info: "platforms.legacy",
      width: "19%",
      render: (r) => {
        const count = legacyRelianceCount(r.figures);
        return count === null ? (
          <span className={p.notMeasuredCell}>
            <span className={p.emptyDash} aria-hidden="true">
              —
            </span>
            <span>Not computed</span>
          </span>
        ) : (
          <LegacyCountCell count={count} max={maxLegacy} />
        );
      },
    },
    {
      key: "caution",
      label: "Caution",
      info: "platforms.caution",
      kind: "prose",
      width: "23%",
      render: (r) => {
        const items = cautionsFor(r.figures, latest);
        if (items.length === 0) return <EmptyDash />;
        return (
          <div className={p.cautionList}>
            {items.map((item) => {
              const shortText =
                item.kind === "Not stable"
                  ? r.figures.recordsUnstable
                    ? "Records vary across runs"
                    : `${formatInt(r.figures.valueDifferences.unstableNames)} values vary across runs`
                  : "Older snapshot";
              return (
                <div key={item.kind} className={p.cautionItem}>
                  <swc-badge
                    size="s"
                    variant={item.kind === "Stale" ? "notice" : "negative"}
                    subtle
                  >
                    {item.kind}
                  </swc-badge>
                  <span className={p.cautionShort}>{shortText}</span>
                  <InfoTip
                    label={`${platformName(r.id)} ${item.kind} details`}
                    explainer={{
                      title: `${platformName(r.id)} · ${item.kind}`,
                      body: item.text,
                      source: "platforms/metrics/history.jsonl",
                    }}
                  />
                </div>
              );
            })}
          </div>
        );
      },
    },
  ];

  const groupRows: GroupRow[] = Object.entries(latest.platformLevel ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, group]) => ({ id, group }));

  const groupColumns: readonly ScheduleColumn<GroupRow>[] = [
    {
      key: "group",
      label: "Group",
      width: "15%",
      render: (r) => <span className={p.rowName}>{groupName(r.id)}</span>,
    },
    {
      key: "members",
      label: "Made of",
      width: "26%",
      render: (r) =>
        r.group.computed ? (
          <span className={p.memberBadges}>
            {r.group.members.map((id) => (
              <swc-badge key={id} size="s" variant="neutral" subtle>
                {platformName(id)}
              </swc-badge>
            ))}
          </span>
        ) : (
          <span className={p.notMeasuredCell}>
            <span className={p.emptyDash} aria-hidden="true">
              —
            </span>
            <span>Not computed</span>
          </span>
        ),
    },
    {
      key: "union",
      label: "At least one ships it",
      width: "19%",
      render: (r) =>
        r.group.computed ? (
          <ShareCell
            share={r.group.unionShare}
            detail={`${formatInt(r.group.union)} records`}
          />
        ) : (
          <EmptyDash />
        ),
    },
    {
      key: "intersection",
      label: "All ship it",
      width: "19%",
      render: (r) =>
        r.group.computed ? (
          <ShareCell
            share={r.group.intersectionShare}
            detail={`${formatInt(r.group.intersection)} records`}
          />
        ) : (
          <EmptyDash />
        ),
    },
    {
      key: "notes",
      label: "Notes",
      kind: "prose",
      width: "21%",
      render: (r) => {
        const missing = r.group.missing?.length
          ? missingMembersText(latest, r.group.missing, !r.group.computed)
          : "";
        const stale = r.group.staleMembers?.length
          ? `Includes stale data (${r.group.staleMembers.map(platformName).join(", ")})`
          : "";
        const combined = [missing, stale].filter(Boolean).join("; ");
        return combined ? (
          <span className={p.noteCell}>{combined}</span>
        ) : (
          <EmptyDash />
        );
      },
    },
  ];

  const showOtherBucket = rows.some(
    (r) =>
      r.figures.deprecatedReliance &&
      splitLegacyBuckets(r.figures.deprecatedReliance).other !== 0,
  );

  const legacyColumns: readonly ScheduleColumn<PlatformRow>[] = [
    {
      key: "platform",
      label: "Platform",
      render: (r) => <span className={p.rowName}>{platformName(r.id)}</span>,
    },
    {
      key: "total",
      label: "Total relied on",
      kind: "num",
      render: (r) =>
        r.figures.deprecatedReliance ? (
          <span className={p.cellValueStrong}>
            {formatInt(r.figures.deprecatedReliance.deprecatedOnly)}
          </span>
        ) : (
          <EmptyDash />
        ),
    },
    ...LEGACY_BUCKETS.map<ScheduleColumn<PlatformRow>>((bucket) => ({
      key: bucket.key,
      label: bucket.label,
      kind: "num",
      render: (r) =>
        r.figures.deprecatedReliance ? (
          formatInt(
            splitLegacyBuckets(r.figures.deprecatedReliance).values[bucket.key],
          )
        ) : (
          <EmptyDash />
        ),
    })),
    ...(showOtherBucket
      ? [
          {
            key: "other",
            label: "Other",
            kind: "num" as const,
            render: (r: PlatformRow) =>
              r.figures.deprecatedReliance ? (
                formatInt(
                  splitLegacyBuckets(r.figures.deprecatedReliance).other,
                )
              ) : (
                <EmptyDash />
              ),
          },
        ]
      : []),
  ];

  const overlapIds = ids.filter((id) =>
    latest.pairwise.pairs.some((pair) => pair.a === id || pair.b === id),
  );
  const staleOverlap = overlapIds
    .filter((id) => latest.platforms[id].stale)
    .map(platformName);

  const hasFigma = Boolean(
    latest.figma && Object.keys(latest.figma).length > 0,
  );

  const freshnessColumns: readonly ScheduleColumn<PlatformRow>[] = [
    {
      key: "platform",
      label: "Platform",
      render: (r) => <span className={p.rowName}>{platformName(r.id)}</span>,
    },
    {
      key: "source",
      label: "Source",
      render: (r) => {
        const { repo, commit } = splitSourceRef(r.figures.asOf.sourceRef);
        return (
          <div className={p.sourceCell}>
            <span>{repo}</span>
            {commit ? <span className={p.sourceCommit}>@{commit}</span> : null}
          </div>
        );
      },
    },
    {
      key: "foundationPin",
      label: "Foundation version",
      kind: "mono",
      render: (r) => r.figures.asOf.foundationPin,
    },
  ];

  const wireframePlatforms = ids
    .filter((id) => latest.platforms[id].wireframeApplied > 0)
    .map(
      (id) =>
        `${platformName(id)} (${formatInt(latest.platforms[id].wireframeApplied)})`,
    );

  return (
    <>
      <Cell order={1}>
        <p className={p.intro}>
          Figures are as of{" "}
          <span className={p.introStrong}>{snapshotStamp(latest)}</span> (repo
          commit <code>{latest.asOf.repoSha}</code>, design data{" "}
          <code>{latest.asOf.datasetVersion ?? "version not recorded"}</code>),
          measured against{" "}
          <span className={p.introStrong}>{formatInt(live)}</span> live
          non-wireframe foundation records across {history.length} committed
          snapshot{history.length === 1 ? "" : "s"}.
          {pendingIds.length
            ? ` ${pendingIds.map(platformName).join(", ")} has no platform data yet and is not shown.`
            : ""}
          {perOnlyIds.length
            ? ` ${perOnlyIds.map(platformName).join(", ")} has no manifest yet and is left out of overlap and group figures.`
            : ""}
        </p>
      </Cell>

      <Cell order={2}>
        <div className={p.subSectionHead} style={{ marginBlockEnd: 0 }}>
          <h2 className={p.subHeading}>
            <span>Share of the foundation shipped unchanged</span>
            <InfoTip
              id="platforms.unchanged"
              label="Share of the foundation shipped unchanged"
            />
          </h2>
          <span className={p.metaMono}>
            {formatInt(live)} foundation records · {snapshotStamp(latest)}
          </span>
        </div>
      </Cell>

      <div className={p.metricBand}>
        {rows.map((r, index) => {
          const unchanged = r.figures.shipped.unchanged;
          const hasNum = typeof unchanged === "number";
          const share = hasNum ? percentOneDecimal(unchanged, live) : null;
          return (
            <Cell key={r.id} className={p.metricCell} order={3 + index}>
              <p className={p.metricLabel}>{platformName(r.id)}</p>
              <p className={p.metricValue}>
                {share !== null ? (
                  `${share.toFixed(1)}%`
                ) : (
                  <span className={p.notMeasured}>Not measured</span>
                )}
              </p>
              <div className={p.metricTrack} aria-hidden="true">
                <div
                  className={p.metricFill}
                  style={{ inlineSize: `${share ?? 0}%` }}
                />
              </div>
              <p className={p.metricSub}>
                {hasNum
                  ? `${formatInt(unchanged)} of ${formatInt(live)} records${r.figures.stale ? " (stale)" : ""}`
                  : "No manifest available"}
              </p>
            </Cell>
          );
        })}
      </div>

      <Cell order={6} as="section" label="Platform summary">
        <div className={p.subSectionHead}>
          <h2 className={p.subHeading}>Platform summary</h2>
          <span className={p.metaMono}>As of {snapshotStamp(latest)}</span>
        </div>
        <Schedule
          className={p.richTable}
          caption={`Platform summary, as of ${snapshotStamp(latest)}`}
          captionHidden
          columns={headlineColumns}
          rows={rows}
          rowKey={(r) => r.id}
        />
        <p className={p.noteAfter}>
          Used is measured only where component code is readable:{" "}
          {measuredUsedPlatforms.length
            ? measuredUsedPlatforms.join(", ")
            : "no platform"}{" "}
          today. Elsewhere it reads “Not measured”, which does not mean zero.
        </p>
      </Cell>

      <Cell order={7} as="section" label="Platform groups">
        <div className={p.subSectionHead}>
          <h2 className={p.subHeading}>
            <span>Platform groups</span>
            <InfoTip id="platforms.groups" label="Platform groups" />
          </h2>
          <span className={p.metaMono}>{groupRows.length} groups</span>
        </div>
        <Schedule
          className={p.richTable}
          caption={`Platform groups, as of ${snapshotStamp(latest)}`}
          captionHidden
          columns={groupColumns}
          rows={groupRows}
          rowKey={(r) => r.id}
        />
      </Cell>

      <StackedBarsChart snap={latest} rows={rows} />

      <Cell order={9} as="section" label="Legacy names still relied on">
        <div className={p.subSectionHead}>
          <h2 className={p.subHeading}>Legacy names still relied on</h2>
          <span className={p.metaMono}>
            {history.length} snapshot{history.length === 1 ? "" : "s"}
          </span>
        </div>
        {history.length < 2 ? (
          <p className={p.subdued}>
            One snapshot so far. A trend line appears here once two snapshots
            exist.
          </p>
        ) : null}
        <h3 className={p.subHeadingSmall}>
          <span>Why the names are still in use</span>
          <InfoTip
            id="platforms.reasons"
            label="Why the names are still in use"
          />
        </h3>
        <Schedule
          caption="Why retired names are still in use (latest snapshot)"
          captionHidden
          columns={legacyColumns}
          rows={rows}
          rowKey={(r) => r.id}
        />
      </Cell>

      <div className={hasFigma ? undefined : p.pairBand}>
        <Cell order={10} as="section" label="Overlap between platforms">
          <div className={p.subSectionHead}>
            <h2 className={p.subHeading}>
              <span>Overlap between platforms</span>
              <InfoTip
                id="platforms.overlap"
                label="Overlap between platforms"
              />
            </h2>
            <span className={p.metaMono}>Jaccard score</span>
          </div>
          <div className={p.matrixWrap}>
            <table className={p.matrix}>
              <caption className={s.srOnly}>
                Overlap score between platforms: shared divided by combined
                records (1.00 is identical, 0.00 is nothing in common)
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span className={s.srOnly}>Platform</span>
                  </th>
                  {overlapIds.map((id) => (
                    <th key={id} scope="col">
                      {platformName(id)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {overlapIds.map((rowId) => (
                  <tr key={rowId}>
                    <th scope="row">{platformName(rowId)}</th>
                    {overlapIds.map((colId) => {
                      if (rowId === colId) {
                        return (
                          <td key={colId}>
                            <span className={p.diagRule} aria-hidden="true" />
                            <span className={s.srOnly}>Same platform</span>
                          </td>
                        );
                      }
                      const pair = latest.pairwise.pairs.find(
                        (item) =>
                          (item.a === rowId && item.b === colId) ||
                          (item.a === colId && item.b === rowId),
                      );
                      if (!pair) return <td key={colId}>n/a</td>;
                      const level = heatLevel(pair.jaccard);
                      return (
                        <td key={colId} className={HEAT_CLASS[level]}>
                          <span className={p.heatScore}>
                            {pair.jaccard.toFixed(2)}
                          </span>
                          <span className={p.heatSub}>
                            {formatInt(pair.both)} of {formatInt(pair.union)}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={p.overlapSummary}>
            Shipped by every platform:{" "}
            <strong>{formatInt(latest.pairwise.sharedByAll)}</strong> records.
            Shipped by none:{" "}
            <strong>{formatInt(latest.pairwise.sharedByNone)}</strong> records.
            {staleOverlap.length
              ? ` Includes a stale platform (${staleOverlap.join(", ")}); its figures are not comparable.`
              : ""}
          </p>
        </Cell>

        <Cell order={11} as="section" label="Figma alignment">
          <div className={p.subSectionHead}>
            <h2 className={p.subHeading}>
              <span>Figma alignment</span>
              <InfoTip id="platforms.figma" label="Figma alignment" />
            </h2>
            <span className={p.metaMono}>Report only</span>
          </div>
          <p className={p.subdued}>
            {hasFigma
              ? "Figma figures are recorded in this snapshot."
              : "n/a until the first Figma snapshot is committed."}
          </p>
        </Cell>
      </div>

      <Cell order={12} as="section" label="How fresh the data is">
        <div className={p.subSectionHead}>
          <h2 className={p.subHeading}>
            <span>How fresh the data is</span>
            <InfoTip id="platforms.freshness" label="How fresh the data is" />
          </h2>
          <span className={p.metaMono}>Snapshot {snapshotStamp(latest)}</span>
        </div>
        <Schedule
          caption="Where each platform's data comes from"
          captionHidden
          columns={freshnessColumns}
          rows={rows}
          rowKey={(r) => r.id}
        />
      </Cell>

      <Cell order={13} as="section" label="Notes">
        <div className={p.subSectionHead}>
          <h2 className={p.subHeading}>Notes</h2>
        </div>
        <ul className={p.notesList}>
          <li className={p.notesItem}>
            Wireframe records stay at the web platform level (they back visuals
            and Figma specs). They are left out only of legacy-format outputs
            {wireframePlatforms.length
              ? `, and are still applied on: ${wireframePlatforms.join(", ")}`
              : ""}
            . This is expected, not an error.
          </li>
          <li className={p.notesItem}>
            Data is read from <code>platforms/metrics/history.jsonl</code>.
            Release snapshots are committed there; weekly “next” snapshots are
            not.
          </li>
        </ul>
      </Cell>
    </>
  );
}
