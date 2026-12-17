// Copyright 2026 Adobe. All rights reserved.
import { useCallback, useMemo, type KeyboardEvent } from "react";
import { InfoTip } from "../../components/InfoTip";
import { Schedule, type ScheduleColumn } from "../../components/Schedule";
import { Caption, Cell } from "../../components/Sheet";
import { useWidth } from "../../components/useWidth";
import type { Navigate } from "../../location";
import type { ReleaseHistory } from "../../types";
import p from "../PlatformsScene.module.css";
import { formatInt, percentOneDecimal } from "./format";

type ReleaseItem = ReleaseHistory["releases"][number];
type FeatureItem = ReleaseHistory["features"][number];
type ReleaseKind = ReleaseItem["type"];

const KINDS: readonly {
  type: ReleaseKind;
  label: string;
  badgeVariant: "informative" | "accent" | "purple" | "neutral";
  laneY: number;
}[] = [
  { type: "stable", label: "Stable", badgeVariant: "informative", laneY: 32 },
  { type: "beta", label: "Beta", badgeVariant: "accent", laneY: 70 },
  { type: "snapshot", label: "Snapshot", badgeVariant: "purple", laneY: 108 },
  { type: "legacy", label: "Legacy", badgeVariant: "neutral", laneY: 146 },
];

const KIND_META = Object.fromEntries(KINDS.map((k) => [k.type, k])) as Record<
  ReleaseKind,
  (typeof KINDS)[number]
>;

function KindSwatch({ type }: { type: ReleaseKind }) {
  return (
    <svg
      className={p.kindSwatch}
      viewBox="0 0 14 14"
      aria-hidden="true"
      focusable="false"
    >
      {type === "stable" ? (
        <circle className={p.markStable} cx="7" cy="7" r="4.5" />
      ) : null}
      {type === "beta" ? (
        <circle className={p.markBeta} cx="7" cy="7" r="4" />
      ) : null}
      {type === "snapshot" ? (
        <rect className={p.markSnapshot} x="3" y="3" width="8" height="8" />
      ) : null}
      {type === "legacy" ? (
        <circle className={p.markLegacy} cx="7" cy="7" r="4.5" />
      ) : null}
    </svg>
  );
}

function parseUtcDay(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function nextMonthStart(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return Date.UTC(y, m, 1);
}

interface PositionedRelease {
  item: ReleaseItem;
  x: number;
  y: number;
}

interface MonthBar {
  ym: string;
  count: number;
  x: number;
  width: number;
}

export function ReleasesView({
  data,
  selectedTag,
  navigate,
}: {
  data: ReleaseHistory;
  selectedTag?: string;
  navigate: Navigate;
}) {
  const { stats, releases, features } = data;
  const [wrapRef, measuredWidth] = useWidth<HTMLDivElement>();
  const earliestYear = Number(stats.dateRange.earliest.slice(0, 4));
  const latestYear = Number(stats.dateRange.latest.slice(0, 4));

  const minMs = Date.UTC(earliestYear, 0, 1);
  const latestMs = parseUtcDay(stats.dateRange.latest);
  const maxMs = Math.max(latestMs + 45 * 86400000, Date.UTC(latestYear, 6, 1));

  const W = measuredWidth > 0 ? measuredWidth : 920;
  const narrow = W < 520;
  const left = narrow ? 62 : 86;
  const right = Math.max(left + 160, W - (narrow ? 12 : 20));
  const plotW = right - left;
  const axisY = 186;
  const monthTop = 232;
  const monthBottom = 310;
  const monthH = monthBottom - monthTop;
  const svgH = 326;

  const {
    years,
    positioned,
    busiestMonth,
    maxMonthCount,
    monthBars,
    newestFirst,
  } = useMemo(() => {
    const xOf = (ms: number) => left + ((ms - minMs) / (maxMs - minMs)) * plotW;
    const yearsList: number[] = [];
    for (let y = earliestYear; y <= latestYear; y++) yearsList.push(y);

    // Spread same-day marks within their lane so clustered backfills remain individually clickable.
    const sameDayBuckets = new Map<string, ReleaseItem[]>();
    for (const item of releases) {
      const key = `${item.type}:${item.date}`;
      const list = sameDayBuckets.get(key);
      if (list) list.push(item);
      else sameDayBuckets.set(key, [item]);
    }

    const pos: PositionedRelease[] = [];
    for (const list of sameDayBuckets.values()) {
      const count = list.length;
      const maxSpread = count <= 3 ? (count - 1) * 6 : 26;
      list.forEach((item, index) => {
        const offset =
          count === 1 ? 0 : (index / (count - 1) - 0.5) * maxSpread;
        pos.push({
          item,
          x: xOf(parseUtcDay(item.date)),
          y: KIND_META[item.type].laneY + offset,
        });
      });
    }

    const monthCounts = new Map<string, number>();
    for (const item of releases) {
      const ym = item.date.slice(0, 7);
      monthCounts.set(ym, (monthCounts.get(ym) ?? 0) + 1);
    }

    let busiest = "";
    let maxCount = 0;
    for (const [ym, count] of monthCounts) {
      if (count > maxCount || (count === maxCount && ym < busiest)) {
        maxCount = count;
        busiest = ym;
      }
    }

    const bars: MonthBar[] = [...monthCounts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, count]) => {
        const x1 = xOf(parseUtcDay(`${ym}-01`));
        const x2 = xOf(nextMonthStart(ym));
        return { ym, count, x: x1 + 1, width: Math.max(2, x2 - x1 - 2) };
      });

    return {
      years: yearsList,
      positioned: pos,
      busiestMonth: busiest,
      maxMonthCount: maxCount,
      monthBars: bars,
      newestFirst: [...releases].reverse(),
    };
  }, [earliestYear, latestYear, left, maxMs, minMs, plotW, releases]);

  const xOf = (ms: number) => left + ((ms - minMs) / (maxMs - minMs)) * plotW;

  const selected = useMemo(
    () =>
      selectedTag ? releases.find((r) => r.tag === selectedTag) : undefined,
    [releases, selectedTag],
  );
  const selectedPoint = useMemo(
    () =>
      selected
        ? positioned.find((pt) => pt.item.tag === selected.tag)
        : undefined,
    [positioned, selected],
  );

  const pickRelease = useCallback(
    (tag: string | undefined) => {
      const nextTag = tag && tag === selectedTag ? undefined : tag;
      navigate(
        { scene: "platforms", view: "releases", release: nextTag },
        { replace: true },
      );
    },
    [navigate, selectedTag],
  );

  const onMarkKey = (event: KeyboardEvent<SVGGElement>, tag: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pickRelease(tag);
    }
  };

  const releaseColumns = useMemo<readonly ScheduleColumn<ReleaseItem>[]>(
    () => [
      { key: "date", label: "Date", kind: "mono", render: (r) => r.date },
      {
        key: "version",
        label: "Version",
        kind: "mono",
        render: (r) => r.version,
      },
      {
        key: "type",
        label: "Kind",
        render: (r) => (
          <swc-badge size="s" variant={KIND_META[r.type].badgeVariant} subtle>
            {KIND_META[r.type].label}
          </swc-badge>
        ),
      },
      {
        key: "tag",
        label: "Tag",
        kind: "mono",
        render: (r) => (
          <button
            type="button"
            className={p.tagButton}
            onClick={() => pickRelease(r.tag)}
          >
            {r.tag}
          </button>
        ),
      },
    ],
    [pickRelease],
  );

  const featureColumns = useMemo<readonly ScheduleColumn<FeatureItem>[]>(
    () => [
      {
        key: "feature",
        label: "Feature",
        kind: "mono",
        render: (f) => f.feature,
      },
      {
        key: "count",
        label: "Releases",
        kind: "num",
        render: (f) => formatInt(f.count),
      },
      {
        key: "first",
        label: "First",
        kind: "mono",
        render: (f) => f.first ?? "n/a",
      },
      {
        key: "last",
        label: "Last",
        kind: "mono",
        render: (f) => f.last ?? "n/a",
      },
    ],
    [],
  );

  const busiestFact = busiestMonth
    ? `Busiest month: ${busiestMonth} (${formatInt(maxMonthCount)} releases)`
    : `${formatInt(stats.total)} releases`;

  return (
    <>
      <Cell order={1}>
        <div className={p.subSectionHead} style={{ marginBlockEnd: 0 }}>
          <h2 className={p.subHeading}>
            <span>Releases by kind</span>
            <InfoTip id="platforms.releaseKinds" label="Release kinds" />
          </h2>
          <span className={p.metaMono}>
            {formatInt(stats.total)} releases · {stats.dateRange.earliest} to{" "}
            {stats.dateRange.latest}
          </span>
        </div>
      </Cell>

      <div className={p.statBand}>
        {KINDS.map((kind, index) => {
          const count = stats.byType[kind.type];
          const share = percentOneDecimal(count, stats.total);
          return (
            <Cell key={kind.type} className={p.metricCell} order={2 + index}>
              <p className={p.metricLabel}>
                <KindSwatch type={kind.type} />
                <span>{kind.label}</span>
              </p>
              <p className={p.metricValue}>{formatInt(count)}</p>
              <p className={p.metricSub}>
                {share.toFixed(1)}% of pinned releases
              </p>
            </Cell>
          );
        })}
      </div>

      <Cell as="figure" className={p.figureCell} order={6}>
        <div className={p.figureBody}>
          <div className={p.figureHead}>
            <h2 className={p.subHeading}>
              Release timeline and monthly activity
            </h2>
            <span className={p.metaMono}>
              {stats.dateRange.earliest} to {stats.dateRange.latest}
            </span>
          </div>

          <div className={p.chartWrap} ref={wrapRef}>
            <svg
              className={p.chartSvg}
              viewBox={`0 0 ${W} ${svgH}`}
              role="img"
              aria-label={`Timeline of ${formatInt(stats.total)} releases from ${stats.dateRange.earliest} to ${stats.dateRange.latest}. ${busiestFact}.`}
            >
              {years.map((year) => {
                const x = xOf(Date.UTC(year, 0, 1));
                return (
                  <g key={year}>
                    <line
                      className={p.timelineWitness}
                      x1={x}
                      y1={16}
                      x2={x}
                      y2={monthBottom}
                    />
                    <path
                      className={p.timelineAxis}
                      d={`M${x - 4} ${axisY + 4}L${x + 4} ${axisY - 4}`}
                    />
                    <text
                      className={p.chartMono}
                      x={x}
                      y={axisY + 18}
                      textAnchor="middle"
                    >
                      {year}
                    </text>
                  </g>
                );
              })}

              {KINDS.map((kind) => (
                <g key={kind.type}>
                  <line
                    className={p.timelineLaneRule}
                    x1={left}
                    y1={kind.laneY}
                    x2={right}
                    y2={kind.laneY}
                  />
                  <text
                    className={p.chartLabel}
                    x={left - 10}
                    y={kind.laneY + 4}
                    textAnchor="end"
                  >
                    {kind.label}
                  </text>
                </g>
              ))}

              <line
                className={p.timelineAxis}
                x1={left}
                y1={axisY}
                x2={right}
                y2={axisY}
              />

              {selectedPoint ? (
                <line
                  className={p.timelineCrosshair}
                  x1={selectedPoint.x}
                  y1={16}
                  x2={selectedPoint.x}
                  y2={monthBottom}
                />
              ) : null}

              {positioned.map(({ item, x, y }) => {
                const isSelected = selected?.tag === item.tag;
                return (
                  <g
                    key={item.tag}
                    role="button"
                    tabIndex={0}
                    aria-label={`${item.version} (${KIND_META[item.type].label}), ${item.date}, ${item.tag}`}
                    aria-pressed={isSelected}
                    className={
                      isSelected
                        ? `${p.releaseMark} ${p.releaseSelected}`
                        : p.releaseMark
                    }
                    onClick={() => pickRelease(item.tag)}
                    onKeyDown={(event) => onMarkKey(event, item.tag)}
                  >
                    <title>{`${item.date} · ${item.tag} (${KIND_META[item.type].label})`}</title>
                    <circle className={p.releaseHit} cx={x} cy={y} r="7" />
                    <circle className={p.releaseRing} cx={x} cy={y} r="6.5" />
                    {item.type === "stable" ? (
                      <circle className={p.markStable} cx={x} cy={y} r="3.2" />
                    ) : null}
                    {item.type === "beta" ? (
                      <circle className={p.markBeta} cx={x} cy={y} r="3" />
                    ) : null}
                    {item.type === "snapshot" ? (
                      <rect
                        className={p.markSnapshot}
                        x={x - 3}
                        y={y - 3}
                        width="6"
                        height="6"
                      />
                    ) : null}
                    {item.type === "legacy" ? (
                      <circle className={p.markLegacy} cx={x} cy={y} r="3.2" />
                    ) : null}
                  </g>
                );
              })}

              <text
                className={p.chartLabel}
                x={left - 10}
                y={monthTop + monthH / 2 + 4}
                textAnchor="end"
              >
                Monthly
              </text>
              <line
                className={p.timelineAxis}
                x1={left}
                y1={monthBottom}
                x2={right}
                y2={monthBottom}
              />
              <text
                className={p.chartMono}
                x={left - 10}
                y={monthTop + 6}
                textAnchor="end"
              >
                {formatInt(maxMonthCount)}
              </text>
              <text
                className={p.chartMono}
                x={left - 10}
                y={monthBottom}
                textAnchor="end"
              >
                0
              </text>

              {monthBars.map((bar) => {
                const h =
                  maxMonthCount > 0
                    ? Math.max(2, (bar.count / maxMonthCount) * monthH)
                    : 0;
                const y = monthBottom - h;
                const isPeak = bar.ym === busiestMonth;
                return (
                  <g key={bar.ym}>
                    <rect
                      className={isPeak ? p.monthBarPeak : p.monthBar}
                      x={bar.x}
                      y={y}
                      width={bar.width}
                      height={h}
                    >
                      <title>{`${bar.ym}: ${formatInt(bar.count)} release${bar.count === 1 ? "" : "s"}`}</title>
                    </rect>
                    {isPeak ? (
                      <text
                        className={p.chartMono}
                        x={bar.x + bar.width / 2}
                        y={y - 4}
                        textAnchor="middle"
                      >
                        {formatInt(bar.count)}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className={p.releaseDetail} aria-live="polite">
            {selected ? (
              <>
                <swc-badge
                  size="s"
                  variant={KIND_META[selected.type].badgeVariant}
                  subtle
                >
                  {KIND_META[selected.type].label}
                </swc-badge>
                <span className={p.releaseDetailMeta}>v{selected.version}</span>
                <span className={p.releaseDetailMeta}>{selected.date}</span>
                <span className={p.releaseDetailMeta}>
                  <code className={p.selectAll}>{selected.tag}</code>
                </span>
                {selected.feature ? (
                  <span className={p.releaseDetailMeta}>
                    feature: {selected.feature}
                  </span>
                ) : null}
                <button
                  type="button"
                  className={p.releaseDetailClear}
                  onClick={() => pickRelease(undefined)}
                >
                  Clear selection
                </button>
              </>
            ) : (
              <span className={p.subdued}>
                Select any release mark on the timeline to inspect its date,
                version, and tag.
              </span>
            )}
          </div>

          <swc-accordion quiet size="s" className={p.disclosure}>
            <swc-accordion-item>
              <span slot="label">
                Show all {formatInt(stats.total)} releases
              </span>
              <Schedule
                caption={`All ${formatInt(stats.total)} pinned releases (newest first)`}
                captionHidden
                columns={releaseColumns}
                rows={newestFirst}
                rowKey={(r) => r.tag}
                selectedKey={selected?.tag}
              />
            </swc-accordion-item>
          </swc-accordion>
        </div>
        <Caption
          title={`${formatInt(stats.total)} releases from ${stats.dateRange.earliest} to ${stats.dateRange.latest}`}
          meta={busiestFact}
        />
      </Cell>

      <Cell order={7} as="section" label="Snapshot feature streams">
        <div className={p.subSectionHead}>
          <h2 className={p.subHeading}>Snapshot feature streams</h2>
          <span className={p.metaMono}>
            {formatInt(features.length)} streams ·{" "}
            {formatInt(stats.byType.snapshot)} snapshot releases
          </span>
        </div>
        <Schedule
          caption="Snapshot feature streams"
          captionHidden
          columns={featureColumns}
          rows={features}
          rowKey={(f) => f.feature}
        />
      </Cell>
    </>
  );
}
