// Copyright 2026 Adobe. All rights reserved.
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { CopyButton } from "../components/CopyButton";
import { ExternalLink } from "../components/ExternalLink";
import { InfoTip } from "../components/InfoTip";
import { Contents, Longform } from "../components/Longform";
import { Note } from "../components/Note";
import { Schedule, type ScheduleColumn } from "../components/Schedule";
import { Cell, SectionHead, SheetGrid } from "../components/Sheet";
import type { StaticExplainerId } from "../content/explainers";
import { loadGuides, loadPackages, useLoaded } from "../data";
import type { Navigate, SiteLocation } from "../location";
import s from "../site.module.css";
import type { Guide, PackageEntry } from "../types";
import g from "./GuidesScene.module.css";

interface GuidesSceneProps {
  location: Extract<SiteLocation, { scene: "guides" }>;
  navigate: Navigate;
}

type OmitReason =
  | "deprecated"
  | "maintainer"
  | "demo"
  | "internal"
  | "content"
  | "area"
  | "web";

function guideLocation(
  guide: Guide,
): Extract<SiteLocation, { scene: "guides" }> {
  return {
    scene: "guides",
    ...(guide.source.startsWith("docs/site/src/articles/")
      ? { collection: "articles" }
      : {}),
    guide: guide.slug,
  };
}

const OMIT_ORDER: readonly OmitReason[] = [
  "deprecated",
  "maintainer",
  "demo",
  "internal",
  "content",
  "area",
  "web",
];

function isConsumerPackage(entry: PackageEntry): boolean {
  return (
    entry.group === "package" &&
    entry.audience === "consumer" &&
    entry.lifecycle !== "deprecated"
  );
}

function omitReason(entry: PackageEntry): OmitReason {
  if (entry.lifecycle === "deprecated") return "deprecated";
  if (entry.group === "package" && entry.audience === "maintainer")
    return "maintainer";
  if (entry.group === "package" && entry.audience === "demo") return "demo";
  if (entry.group === "internal") return "internal";
  if (entry.group === "content") return "content";
  if (entry.group === "web") return "web";
  return "area";
}

interface WebToolRow {
  id: string;
  name: string;
  summary: string;
  where: string;
  to?: SiteLocation;
  href?: string;
}

const WEB_TOOLS: readonly WebToolRow[] = [
  {
    id: "tokens-viewer",
    name: "Token values and impact",
    summary:
      "Browse resolved values, modes, contrast, and component bindings. Replaces the S2 Tokens Viewer.",
    where: "Tokens sheet",
    to: { scene: "tokens" },
  },
  {
    id: "tokens-graph",
    name: "Token dependency graph",
    summary:
      "Follow alias chains and referenced-by links across Spectrum 2 tokens. Replaces the S2 Visualizer.",
    where: "Tokens sheet",
    to: { scene: "tokens", view: "graph" },
  },
  {
    id: "release-history",
    name: "Release history",
    summary:
      "Browse every pinned Spectrum tokens release over time, by kind and by month. Replaces the Release Timeline.",
    where: "Platforms sheet",
    to: { scene: "platforms", view: "releases" },
  },
  {
    id: "s1-visualizer",
    name: "Spectrum 1 visualizer",
    summary:
      "Explore legacy Spectrum 1 token relationships on the standalone visualizer.",
    where: "External site",
    href: "https://opensource.adobe.com/spectrum-design-data/visualizer/",
  },
];

function renderInlineCode(text: string): ReactNode {
  if (!text.includes("`")) return text;
  const parts = text.split(/`([^`]+)`/);
  return parts.map((part, index) =>
    index % 2 === 1 ? <code key={index}>{part}</code> : part,
  );
}

function stripDuplicateLead(html: string, description: string): string {
  const match = html.match(/^<p>([\s\S]*?)<\/p>\s*/);
  if (!match) return html;
  const plain = match[1]
    .replace(/<[^>]+>/g, "")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return plain === description.replace(/\s+/g, " ").trim()
    ? html.slice(match[0].length)
    : html;
}

function SectionBar({
  title,
  info,
  aside,
  order,
}: {
  title: string;
  info?: { id: StaticExplainerId; label: string };
  aside?: ReactNode;
  order: number;
}) {
  return (
    <Cell className={s.sectionHead} order={order}>
      <h2 className={s.sectionTitle}>
        {title}
        {info ? <InfoTip id={info.id} label={info.label} size="s" /> : null}
      </h2>
      {aside ? <div>{aside}</div> : null}
    </Cell>
  );
}

function GuidesIndex({
  guides,
  packages,
  navigate,
}: {
  guides: readonly Guide[];
  packages: readonly PackageEntry[];
  navigate: Navigate;
}) {
  const { consumer, omittedGroups, firstHomebrewPath } = useMemo(() => {
    const shown: PackageEntry[] = [];
    const buckets = new Map<OmitReason, PackageEntry[]>();
    for (const reason of OMIT_ORDER) buckets.set(reason, []);
    for (const entry of packages) {
      if (isConsumerPackage(entry)) {
        shown.push(entry);
      } else {
        buckets.get(omitReason(entry))?.push(entry);
      }
    }
    const groups = OMIT_ORDER.map((tag) => ({
      tag,
      items: buckets.get(tag) ?? [],
    })).filter((group) => group.items.length > 0);
    const homebrew = shown.find((entry) => entry.channel === "Homebrew")?.path;
    return {
      consumer: shown,
      omittedGroups: groups,
      firstHomebrewPath: homebrew,
    };
  }, [packages]);

  const scenarioCount = guides.filter(
    (item) => item.kind === "Scenario",
  ).length;
  const articleCount = guides.length - scenarioCount;

  const guideColumns = useMemo<readonly ScheduleColumn<Guide>[]>(
    () => [
      {
        key: "title",
        label: "Title",
        kind: "prose",
        render: (row) => (
          <span className={g.guideCell}>
            <button
              type="button"
              className={`${s.textButton} ${g.guideLink}`}
              onClick={() => navigate(guideLocation(row))}
            >
              {row.title}
            </button>
            <span className={g.guideDesc}>
              {renderInlineCode(row.description)}
            </span>
          </span>
        ),
      },
      {
        key: "kind",
        label: "Kind",
        kind: "mono",
        render: (row) => <span className={g.kindTag}>{row.kind}</span>,
      },
      {
        key: "date",
        label: "Date",
        kind: "mono",
        render: (row) =>
          row.date ? <span className={g.nowrap}>{row.date}</span> : null,
      },
      {
        key: "minutes",
        label: "Read time",
        kind: "num",
        render: (row) => <span className={g.nowrap}>{row.minutes} min</span>,
      },
    ],
    [navigate],
  );

  const packageColumns = useMemo<readonly ScheduleColumn<PackageEntry>[]>(
    () => [
      {
        key: "name",
        label: "Package",
        kind: "id",
        render: (row) => row.name,
      },
      {
        key: "summary",
        label: "Use it to",
        kind: "prose",
        render: (row) => renderInlineCode(row.summary),
      },
      {
        key: "install",
        label: "Install",
        render: (row) => {
          if (!row.install)
            return <span className={g.subdued}>From the repository</span>;
          const isHomebrew = row.channel === "Homebrew";
          const showHomebrewTip = isHomebrew && row.path === firstHomebrewPath;
          const command = (
            <span className={g.installCell}>
              <code className={g.installCode}>{row.install}</code>
              <CopyButton
                text={row.install}
                label={`Copy install command for ${row.name}`}
              />
            </span>
          );
          if (!isHomebrew) return command;
          return (
            <span className={g.installStack}>
              <span className={g.channelRow}>
                <span className={g.channelLabel}>Homebrew</span>
                {showHomebrewTip ? (
                  <InfoTip id="tools.homebrew" label="Why Homebrew" />
                ) : null}
              </span>
              {command}
            </span>
          );
        },
      },
      {
        key: "links",
        label: "Links",
        render: (row) => (
          <span className={g.links}>
            {row.links.map((link, i) => (
              <Fragment key={link.href}>
                {i > 0 ? <span aria-hidden="true">, </span> : null}
                <ExternalLink href={link.href}>{link.label}</ExternalLink>
              </Fragment>
            ))}
          </span>
        ),
      },
      {
        key: "status",
        label: "Status",
        render: (row) =>
          row.lifecycle === "incubating" ? (
            <span className={g.statusCell}>
              <swc-badge size="s" variant="neutral" subtle>
                Incubating
              </swc-badge>
              <InfoTip id="tools.incubating" label="Incubating" />
            </span>
          ) : null,
      },
    ],
    [firstHomebrewPath],
  );

  const webToolColumns = useMemo<readonly ScheduleColumn<WebToolRow>[]>(
    () => [
      {
        key: "tool",
        label: "Tool",
        render: (row) =>
          row.to ? (
            <button
              type="button"
              className={`${s.textButton} ${g.toolLink}`}
              onClick={() => navigate(row.to!)}
            >
              {row.name}
            </button>
          ) : (
            <ExternalLink className={g.toolLink} href={row.href!}>
              {row.name}
            </ExternalLink>
          ),
      },
      {
        key: "summary",
        label: "What it does",
        kind: "prose",
        render: (row) => row.summary,
      },
      {
        key: "where",
        label: "Where",
        kind: "mono",
        render: (row) => <span className={g.kindTag}>{row.where}</span>,
      },
    ],
    [navigate],
  );

  const omittedSummary = omittedGroups
    .map((group) => `${group.items.length} ${group.tag}`)
    .join(", ");

  return (
    <SheetGrid>
      <SectionHead as="h1" title="Guides and tools" order={0} />

      <SectionBar
        title="Guides"
        info={{ id: "guides.kinds", label: "Guide kinds" }}
        aside={
          <p className={s.sectionMeta}>
            {scenarioCount} scenarios · {articleCount} articles
          </p>
        }
        order={1}
      />
      <Cell as="section" label="Guides" order={2}>
        <div data-site-guides-index="">
          <Schedule
            caption="Guides"
            captionHidden
            columns={guideColumns}
            rows={guides}
            rowKey={(row) => row.slug}
          />
        </div>
      </Cell>

      <SectionBar
        title="Packages and tools"
        info={{ id: "tools.consumer", label: "Packages to use" }}
        aside={
          <p className={s.sectionMeta}>
            {consumer.length} packages · .ai/inventory.json
          </p>
        }
        order={3}
      />
      <Cell as="section" label="Packages and tools" order={4}>
        <Schedule
          caption="Packages and tools"
          captionHidden
          columns={packageColumns}
          rows={consumer}
          rowKey={(row) => row.path}
        />
        {omittedGroups.length > 0 ? (
          <swc-accordion quiet size="s" className={s.more}>
            <swc-accordion-item>
              <span slot="label">Left off this list: {omittedSummary}</span>
              <ul className={s.retired} data-site-omitted-packages="">
                {omittedGroups.flatMap((group) =>
                  group.items.map((project) => (
                    <li
                      key={`${group.tag}:${project.path}`}
                      data-site-omitted-group={group.tag}
                    >
                      <code>{project.path}</code>{" "}
                      <span className={s.tag}>{group.tag}</span>{" "}
                      {renderInlineCode(project.summary)}
                    </li>
                  )),
                )}
              </ul>
            </swc-accordion-item>
          </swc-accordion>
        ) : null}
      </Cell>

      <SectionBar
        title="Web tools"
        aside={<p className={s.sectionMeta}>{WEB_TOOLS.length} tools</p>}
        order={5}
      />
      <Cell
        as="section"
        label="Web tools"
        className={g.sectionContent}
        order={6}
      >
        <Schedule
          caption="Web tools"
          captionHidden
          columns={webToolColumns}
          rows={WEB_TOOLS}
          rowKey={(row) => row.id}
        />
        <Note tone="info" lead="Looking for Spectrum 1 tokens?">
          <p>
            The Spectrum 1 visualizer covers{" "}
            <code>@adobe/spectrum-tokens@12.x</code>. New work should use
            Spectrum 2.
          </p>
        </Note>
      </Cell>
    </SheetGrid>
  );
}

function GuideReader({
  guides,
  index,
  navigate,
}: {
  guides: readonly Guide[];
  index: number;
  navigate: Navigate;
}) {
  const guide = guides[index];
  const prev = index > 0 ? guides[index - 1] : null;
  const next = index < guides.length - 1 ? guides[index + 1] : null;
  const articleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const hasContents = guide.headings.length >= 2;

  useEffect(() => {
    const main = rootRef.current?.closest("main");
    if (main) main.scrollTop = 0;
    window.scrollTo(0, 0);
  }, [guide.slug]);

  const captionParts = [
    guide.source,
    guide.date,
    `${guide.minutes} min`,
  ].filter(Boolean);
  const bodyHtml = useMemo(
    () => stripDuplicateLead(guide.html, guide.description),
    [guide.html, guide.description],
  );

  return (
    <div
      ref={rootRef}
      className={`${g.readerLayout} ${hasContents ? "" : g.readerLayoutSolo}`}
    >
      <Cell className={g.readerHead} order={0}>
        <div className={`${g.readerInner} ${g.headStack}`}>
          <div className={g.headMeta}>
            <button
              type="button"
              className={`${s.textButton} ${g.backButton}`}
              onClick={() => navigate({ scene: "guides" })}
            >
              <span aria-hidden="true">←</span>
              <span>All guides</span>
            </button>
            <span className={s.tag}>{guide.kind}</span>
          </div>
          <h1 className={g.readerTitle}>{guide.title}</h1>
          <p className={g.readerDesc}>{renderInlineCode(guide.description)}</p>
          <p className={g.readerCaption}>{captionParts.join(" · ")}</p>
        </div>
      </Cell>

      {hasContents ? (
        <Cell
          as="aside"
          label="On this page"
          className={g.readerContents}
          order={0}
        >
          <div className={g.contentsSticky} data-scroll-fade="y">
            <Contents headings={guide.headings} containerId={articleId} />
          </div>
        </Cell>
      ) : null}

      <Cell className={g.readerBody} order={0}>
        <article id={articleId} className={g.readerInner}>
          <Longform html={bodyHtml} navigate={navigate} />
        </article>
      </Cell>

      {prev || next ? (
        <Cell className={g.readerPager} order={0}>
          <nav
            className={`${g.readerInner} ${g.pagerNav}`}
            aria-label="Adjacent guides"
          >
            <div className={g.pagerSlot}>
              {prev ? (
                <>
                  <span className={g.pagerLabel}>Previous</span>
                  <button
                    type="button"
                    className={`${s.textButton} ${g.pagerButton}`}
                    onClick={() => navigate(guideLocation(prev))}
                  >
                    {prev.title}
                  </button>
                </>
              ) : null}
            </div>
            <div className={`${g.pagerSlot} ${g.pagerNext}`}>
              {next ? (
                <>
                  <span className={g.pagerLabel}>Next</span>
                  <button
                    type="button"
                    className={`${s.textButton} ${g.pagerButton}`}
                    onClick={() => navigate(guideLocation(next))}
                  >
                    {next.title}
                  </button>
                </>
              ) : null}
            </div>
          </nav>
        </Cell>
      ) : null}
    </div>
  );
}

export default function GuidesScene({ location, navigate }: GuidesSceneProps) {
  const guides = useLoaded(loadGuides);
  const packages = useLoaded(loadPackages);

  if (!guides) {
    return (
      <div className={s.loading}>
        <swc-progress-circle size="s" label="Loading guides and tools" />
      </div>
    );
  }

  const guideIndex = location.guide
    ? guides.findIndex((item) => item.slug === location.guide)
    : -1;
  if (guideIndex !== -1) {
    return (
      <GuideReader guides={guides} index={guideIndex} navigate={navigate} />
    );
  }

  if (!packages) {
    return (
      <div className={s.loading}>
        <swc-progress-circle size="s" label="Loading guides and tools" />
      </div>
    );
  }

  return (
    <GuidesIndex guides={guides} packages={packages} navigate={navigate} />
  );
}
