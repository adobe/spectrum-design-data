// Copyright 2026 Adobe. All rights reserved.
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Choice } from "../components/Choice";
import { ExternalLink } from "../components/ExternalLink";
import { InfoTip } from "../components/InfoTip";
import { Contents, Longform, scrollToHeading } from "../components/Longform";
import { Schedule, type ScheduleColumn } from "../components/Schedule";
import { Cell } from "../components/Sheet";
import { SpecIllustration } from "../drawings/SpecIllustration";
import { useStepShortcut } from "../components/useStepShortcut";
import { loadSpec, specChapterLoader, useLoaded } from "../data";
import type { Navigate, SiteLocation } from "../location";
import s from "../site.module.css";
import type { SpecChapter, SpecIndex, SpecRule, SpecSchema } from "../types";
import {
  RulePeek,
  severityLabel,
  severityVariant,
  type ActiveRulePeek,
} from "./spec/RulePeek";
import c from "./SpecScene.module.css";

type SpecLocation = Extract<SiteLocation, { scene: "spec" }>;
type SeverityFilter = "all" | "error" | "warning" | "info";

interface SpecSceneProps {
  location: SpecLocation;
  navigate: Navigate;
}

const SCHEMA_SOURCE_BASE =
  "https://github.com/adobe/spectrum-design-data/blob/main/packages/design-data-spec/schemas/";

function DraftStamp({ version }: { version: string }) {
  return (
    <div className={c.draftStamp}>
      <span className={c.draftBadge}>DRAFT</span>
      <span className={c.draftVersion}>v{version}</span>
      <InfoTip id="spec.draft" label="Draft specification" />
    </div>
  );
}

export default function SpecScene({ location, navigate }: SpecSceneProps) {
  const spec = useLoaded(loadSpec);
  if (!spec) {
    return (
      <div className={s.loading}>
        <swc-progress-circle size="s" label="Loading specification" />
      </div>
    );
  }
  return <SpecSheet spec={spec} location={location} navigate={navigate} />;
}

function SpecSheet({
  spec,
  location,
  navigate,
}: SpecSceneProps & { spec: SpecIndex }) {
  const orderedChapters = useMemo<SpecChapter[]>(
    () => [spec.overview, ...spec.groups.flatMap((group) => group.chapters)],
    [spec],
  );
  const chaptersBySlug = useMemo(
    () => new Map(orderedChapters.map((chapter) => [chapter.slug, chapter])),
    [orderedChapters],
  );
  const rulesById = useMemo(
    () => new Map(spec.rules.map((rule) => [rule.id, rule])),
    [spec],
  );

  const isRules = location.view === "rules" || Boolean(location.rule);
  const isSchemas = !isRules && location.view === "schemas";
  const isChapters = !isRules && !isSchemas;

  const activeChapter =
    (location.chapter && chaptersBySlug.get(location.chapter)) || spec.overview;
  const chapterLoader = useMemo(
    () => specChapterLoader(activeChapter.slug),
    [activeChapter.slug],
  );
  const chapterBody = useLoaded(chapterLoader, isChapters);
  const isOverview = isChapters && activeChapter.slug === spec.overview.slug;
  const chapterIndex = orderedChapters.findIndex(
    (chapter) => chapter.slug === activeChapter.slug,
  );
  const showAside = isChapters && activeChapter.headings.length >= 2;

  const [indexOpen, setIndexOpen] = useState(false);
  const severity: SeverityFilter = isRules
    ? (location.severity ?? "all")
    : "all";
  const ruleChapter = isRules ? (location.chapter ?? "") : "";
  const [activePeek, setActivePeek] = useState<ActiveRulePeek | null>(null);

  const setRuleFilters = useCallback(
    (patch: {
      query?: string;
      severity?: SeverityFilter;
      chapter?: string;
    }) => {
      const nextQuery =
        patch.query !== undefined ? patch.query : (location.query ?? "");
      const nextSeverity =
        patch.severity !== undefined ? patch.severity : severity;
      const nextChapter =
        patch.chapter !== undefined ? patch.chapter : ruleChapter;
      navigate(
        {
          scene: "spec",
          view: "rules",
          query: nextQuery || undefined,
          severity: nextSeverity === "all" ? undefined : nextSeverity,
          chapter: nextChapter || undefined,
        },
        { replace: true },
      );
    },
    [location.query, navigate, ruleChapter, severity],
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const rulesWrapRef = useRef<HTMLDivElement>(null);
  const pendingAnchorRef = useRef<string | null>(null);
  const lastDismissedRef = useRef<{
    id: string;
    anchor: HTMLElement;
    at: number;
  } | null>(null);
  const readerId = useId();
  const searchId = useId();
  const chapterSelectId = useId();
  const docSchemasId = useId();
  const tokenSchemasId = useId();
  const valueTypeSchemasId = useId();

  const goChapter = useCallback(
    (slug: string, options?: { replace?: boolean; anchor?: string }) => {
      setActivePeek(null);
      setIndexOpen(false);
      const isSameChapter = isChapters && activeChapter.slug === slug;
      if (isSameChapter && options?.anchor) {
        scrollToHeading(document.getElementById(readerId), options.anchor);
        return;
      }
      pendingAnchorRef.current = options?.anchor ?? null;
      navigate(
        slug === spec.overview.slug
          ? { scene: "spec" }
          : { scene: "spec", chapter: slug },
        { replace: options?.replace },
      );
    },
    [activeChapter.slug, isChapters, navigate, readerId, spec.overview.slug],
  );

  const goView = useCallback(
    (view: "rules" | "schemas") => {
      setActivePeek(null);
      setIndexOpen(false);
      navigate({ scene: "spec", view });
    },
    [navigate],
  );

  const stepChapter = useCallback(
    (delta: number) => {
      if (orderedChapters.length === 0) return;
      const nextIndex = isChapters
        ? (Math.max(chapterIndex, 0) + delta + orderedChapters.length) %
          orderedChapters.length
        : delta > 0
          ? 0
          : orderedChapters.length - 1;
      const next = orderedChapters[nextIndex];
      goChapter(next.slug, { replace: true });
    },
    [chapterIndex, goChapter, isChapters, orderedChapters],
  );

  useStepShortcut(rootRef, stepChapter);

  // Scroll to a rule's heading anchor when arriving at a chapter from the All rules schedule,
  // or reset scroll to the top when moving between chapters.
  const prevChapterRef = useRef(activeChapter.slug);
  useEffect(() => {
    if (!isChapters) return;
    const changed = prevChapterRef.current !== activeChapter.slug;
    if (changed) prevChapterRef.current = activeChapter.slug;
    if (pendingAnchorRef.current) {
      if (!chapterBody || chapterBody.slug !== activeChapter.slug) return;
      const anchor = pendingAnchorRef.current;
      pendingAnchorRef.current = null;
      requestAnimationFrame(() =>
        scrollToHeading(document.getElementById(readerId), anchor),
      );
      return;
    }
    if (changed) {
      const main = rootRef.current?.closest("main");
      if (main) main.scrollTop = 0;
      window.scrollTo(0, 0);
    }
  }, [isChapters, activeChapter.slug, chapterBody, readerId]);

  // Scroll the selected rule row into view when deep-linked to a specific SPEC rule.
  useEffect(() => {
    if (!isRules || !location.rule) return;
    const frame = requestAnimationFrame(() => {
      const row = rulesWrapRef.current?.querySelector<HTMLElement>(
        '[aria-current="true"]',
      );
      if (!row) return;
      row.scrollIntoView({
        block: "center",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isRules, location.rule]);

  const closePeek = useCallback(
    (source?: "escape" | "outside" | "programmatic") => {
      setActivePeek((current) => {
        if (source === "outside" && current) {
          lastDismissedRef.current = {
            id: current.id,
            anchor: current.anchor,
            at: performance.now(),
          };
        } else {
          lastDismissedRef.current = null;
        }
        return null;
      });
    },
    [],
  );

  const openRulePeek = useCallback((id: string, anchor: HTMLElement) => {
    const last = lastDismissedRef.current;
    if (
      last &&
      performance.now() - last.at < 250 &&
      last.anchor === anchor &&
      last.id === id
    ) {
      lastDismissedRef.current = null;
      return;
    }
    lastDismissedRef.current = null;
    setActivePeek((current) =>
      current && current.id === id && current.anchor === anchor
        ? null
        : { id, anchor },
    );
  }, []);

  const openRuleInCatalog = useCallback(
    (id: string) => {
      setActivePeek(null);
      navigate({ scene: "spec", view: "rules", rule: id });
    },
    [navigate],
  );

  const handleLongformNavigate = useCallback<Navigate>(
    (to, options) => {
      setActivePeek(null);
      setIndexOpen(false);
      navigate(to, options);
    },
    [navigate],
  );

  // Filtered rules for the All rules schedule.
  const query = location.query ?? "";
  const ruleChapters = useMemo(() => {
    const present = new Set(
      spec.rules
        .map((r) => r.chapter)
        .filter((ch): ch is string => Boolean(ch)),
    );
    return orderedChapters.filter((ch) => present.has(ch.slug));
  }, [orderedChapters, spec.rules]);

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return spec.rules.filter((rule) => {
      if (severity !== "all" && rule.severity !== severity) return false;
      if (ruleChapter && rule.chapter !== ruleChapter) return false;
      if (!q) return true;
      return [rule.id, rule.name, rule.assert, rule.category].some((field) =>
        field.toLowerCase().includes(q),
      );
    });
  }, [query, ruleChapter, severity, spec.rules]);

  const ruleColumns = useMemo<readonly ScheduleColumn<SpecRule>[]>(
    () => [
      {
        key: "id",
        label: "ID",
        kind: "id",
        render: (row) => row.id,
      },
      {
        key: "level",
        label: "Level",
        info: "spec.levels",
        render: (row) => (
          <swc-badge size="s" variant={severityVariant(row.severity)} subtle>
            {severityLabel(row.severity)}
          </swc-badge>
        ),
      },
      {
        key: "rule",
        label: "Rule",
        kind: "prose",
        render: (row) => (
          <span className={c.ruleCell}>
            <span>{row.assert.trim()}</span>
            <span className={c.ruleName}>
              {row.name} · {row.category}
            </span>
          </span>
        ),
      },
      {
        key: "chapter",
        label: "Chapter",
        render: (row) => {
          const target = row.chapter
            ? chaptersBySlug.get(row.chapter)
            : undefined;
          if (!target) return <span className={s.note}>None</span>;
          return (
            <button
              type="button"
              className={s.textButton}
              onClick={() => goChapter(target.slug, { anchor: row.anchor })}
            >
              {target.title}
            </button>
          );
        },
      },
    ],
    [chaptersBySlug, goChapter],
  );

  const docSchemas = useMemo(
    () => spec.schemas.filter((schema) => schema.kind === "schema"),
    [spec.schemas],
  );
  const tokenTypeSchemas = useMemo(
    () => spec.schemas.filter((schema) => schema.kind === "token-type"),
    [spec.schemas],
  );
  const valueTypeSchemas = useMemo(
    () => spec.schemas.filter((schema) => schema.kind === "value-type"),
    [spec.schemas],
  );

  const schemaColumns = useMemo<readonly ScheduleColumn<SpecSchema>[]>(
    () => [
      {
        key: "file",
        label: "File",
        kind: "id",
        copy: (row) => row.id,
        render: (row) => row.file,
      },
      {
        key: "title",
        label: "Title",
        render: (row) => (
          <span className={c.schemaTitleCell}>
            <span>{row.title ?? row.file}</span>
            <span className={c.schemaId}>
              <ExternalLink href={row.id}>{row.id}</ExternalLink>
            </span>
          </span>
        ),
      },
      {
        key: "description",
        label: "Description",
        kind: "prose",
        render: (row) => row.description ?? "",
      },
      {
        key: "source",
        label: "Source",
        render: (row) => (
          <ExternalLink href={`${SCHEMA_SOURCE_BASE}${row.file}`}>
            Source
          </ExternalLink>
        ),
      },
    ],
    [],
  );

  const currentLabel = isRules
    ? "All rules"
    : isSchemas
      ? "Schemas"
      : isOverview
        ? "Overview"
        : activeChapter.title;
  const toggleMeta = isRules
    ? `${spec.rules.length} rules`
    : isSchemas
      ? `${spec.schemas.length} schemas`
      : `${chapterIndex + 1} of ${orderedChapters.length}`;

  const prevChapter =
    isChapters && chapterIndex > 0 ? orderedChapters[chapterIndex - 1] : null;
  const nextChapter =
    isChapters && chapterIndex >= 0 && chapterIndex < orderedChapters.length - 1
      ? orderedChapters[chapterIndex + 1]
      : null;

  return (
    <div
      ref={rootRef}
      className={showAside ? `${c.layout} ${c.layoutWithAside}` : c.layout}
      data-index-open={indexOpen || undefined}
    >
      <Cell
        as="aside"
        className={c.indexCell}
        label="Specification chapters"
        order={0}
      >
        <div className={c.indexSticky} data-scroll-fade="y">
          <button
            type="button"
            className={c.indexToggle}
            aria-expanded={indexOpen}
            onClick={() => setIndexOpen((open) => !open)}
          >
            <span className={c.indexToggleName}>{currentLabel}</span>
            <span className={s.tag}>{toggleMeta}</span>
          </button>
          <div className={c.indexBody}>
            <nav className={c.nav} aria-label="Specification">
              <ul className={c.navList}>
                <li>
                  <button
                    type="button"
                    className={c.navItem}
                    aria-current={isOverview ? "page" : undefined}
                    onClick={() => goChapter(spec.overview.slug)}
                  >
                    <span className={c.navItemLabel}>Overview</span>
                  </button>
                </li>
              </ul>

              {spec.groups.map((group) => (
                <div key={group.title} className={c.navGroup}>
                  <p className={c.groupTitle}>{group.title}</p>
                  <ul className={c.navList}>
                    {group.chapters.map((chapter) => {
                      const selected =
                        isChapters && activeChapter.slug === chapter.slug;
                      return (
                        <li key={chapter.slug}>
                          <button
                            type="button"
                            className={c.navItem}
                            aria-current={selected ? "page" : undefined}
                            onClick={() => goChapter(chapter.slug)}
                          >
                            <span className={c.navItemLabel}>
                              {chapter.title}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}

              <hr className={c.indexDivider} />

              <ul className={c.navList}>
                <li>
                  <button
                    type="button"
                    className={c.navItem}
                    aria-current={isRules ? "page" : undefined}
                    onClick={() => goView("rules")}
                  >
                    <span className={c.navItemLabel}>All rules</span>
                    <span className={c.navCount}>{spec.rules.length}</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className={c.navItem}
                    aria-current={isSchemas ? "page" : undefined}
                    onClick={() => goView("schemas")}
                  >
                    <span className={c.navItemLabel}>Schemas</span>
                    <span className={c.navCount}>{spec.schemas.length}</span>
                  </button>
                </li>
              </ul>
            </nav>
          </div>
        </div>
      </Cell>

      <Cell as="section" className={c.mainCell} order={1}>
        {isChapters ? (
          <div className={c.mainStack} id={readerId}>
            <div className={c.headBlock}>
              <div className={c.headRow}>
                <h1 className={c.title}>{activeChapter.title}</h1>
                <DraftStamp version={spec.version} />
              </div>
              <p className={c.metaRow}>
                <span className={c.metaSource}>{activeChapter.source}</span>
                <span>
                  {activeChapter.rules.length === 0
                    ? "No rules referenced"
                    : `${activeChapter.rules.length} ${activeChapter.rules.length === 1 ? "rule" : "rules"} referenced`}
                </span>
              </p>
            </div>

            {isOverview ? (
              <div className={c.readFirst} aria-label="Read this first">
                <p className={c.readFirstTitle}>Read this first</p>
                <ul className={c.readFirstList}>
                  <li className={c.readFirstItem}>
                    <span className={c.readFirstLead}>
                      Rule levels
                      <InfoTip id="spec.levels" label="Rule levels" />
                    </span>
                    <span>
                      Normative keywords and severities are defined in{" "}
                      <button
                        type="button"
                        className={s.textButton}
                        onClick={() =>
                          scrollToHeading(
                            document.getElementById(readerId),
                            "conformance-levels",
                          )
                        }
                      >
                        Conformance levels
                      </button>
                      .
                    </span>
                  </li>
                  <li className={c.readFirstItem}>
                    <span className={c.readFirstLead}>
                      Validation layers
                      <InfoTip id="spec.layers" label="Validation layers" />
                    </span>
                    <span>
                      JSON Schema, SPEC rules, and fixture conformance are
                      detailed in{" "}
                      <button
                        type="button"
                        className={s.textButton}
                        onClick={() =>
                          scrollToHeading(
                            document.getElementById(readerId),
                            "validation-layers",
                          )
                        }
                      >
                        Validation layers
                      </button>
                      .
                    </span>
                  </li>
                </ul>
              </div>
            ) : null}

            <SpecIllustration slug={activeChapter.slug} />

            {chapterBody && chapterBody.slug === activeChapter.slug ? (
              <Longform
                html={chapterBody.html}
                navigate={handleLongformNavigate}
                onRule={openRulePeek}
              />
            ) : (
              <div className={s.loading}>
                <swc-progress-circle
                  size="s"
                  label={`Loading ${activeChapter.title}`}
                />
              </div>
            )}

            <nav className={c.chapterNav} aria-label="Chapter pagination">
              {prevChapter ? (
                <button
                  type="button"
                  className={c.chapterNavButton}
                  aria-keyshortcuts="["
                  onClick={() => goChapter(prevChapter.slug, { replace: true })}
                >
                  <span className={c.chapterNavDir}>Previous</span>
                  <span className={c.chapterNavName}>
                    {prevChapter.slug === spec.overview.slug
                      ? "Overview"
                      : prevChapter.title}
                  </span>
                </button>
              ) : null}
              {nextChapter ? (
                <button
                  type="button"
                  className={`${c.chapterNavButton} ${c.chapterNavNext}`}
                  aria-keyshortcuts="]"
                  onClick={() => goChapter(nextChapter.slug, { replace: true })}
                >
                  <span className={c.chapterNavDir}>Next</span>
                  <span className={c.chapterNavName}>{nextChapter.title}</span>
                </button>
              ) : null}
            </nav>

            {activePeek ? (
              <RulePeek
                active={activePeek}
                rule={rulesById.get(activePeek.id)}
                onClose={closePeek}
                onOpenAllRules={openRuleInCatalog}
              />
            ) : null}
          </div>
        ) : isRules ? (
          <div className={c.mainStack} ref={rulesWrapRef}>
            <div className={c.headBlock}>
              <div className={c.headRow}>
                <h1 className={c.title}>All rules</h1>
                <DraftStamp version={spec.version} />
              </div>
              <p className={c.metaRow}>
                <span>
                  {filteredRules.length === spec.rules.length
                    ? `${spec.rules.length} validation rules`
                    : `${filteredRules.length} of ${spec.rules.length} rules`}
                </span>
              </p>
            </div>

            <div className={c.filterRow}>
              <div className={`${s.field} ${c.searchField}`}>
                <label htmlFor={searchId} className={s.fieldLabel}>
                  Filter rules
                </label>
                <input
                  id={searchId}
                  className={s.input}
                  type="search"
                  value={query}
                  placeholder="SPEC-014, alias, taxonomy, MUST"
                  onChange={(event) =>
                    setRuleFilters({ query: event.target.value })
                  }
                />
              </div>

              <Choice<SeverityFilter>
                legend="Severity"
                value={severity}
                options={[
                  { value: "all", label: "All" },
                  { value: "error", label: "Error" },
                  { value: "warning", label: "Warning" },
                  { value: "info", label: "Info" },
                ]}
                onChange={(next) => setRuleFilters({ severity: next })}
              />

              <div className={`${s.field} ${c.chapterField}`}>
                <label htmlFor={chapterSelectId} className={s.fieldLabel}>
                  Chapter
                </label>
                <select
                  id={chapterSelectId}
                  className={c.select}
                  value={ruleChapter}
                  onChange={(event) =>
                    setRuleFilters({ chapter: event.target.value })
                  }
                >
                  <option value="">All chapters</option>
                  {ruleChapters.map((ch) => (
                    <option key={ch.slug} value={ch.slug}>
                      {ch.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Schedule
              caption="Specification rules"
              captionHidden
              columns={ruleColumns}
              rows={filteredRules}
              rowKey={(row) => row.id}
              limit={200}
              selectedKey={location.rule}
              empty={
                <div className={c.emptyState}>
                  <span>No rules match the current filters.</span>
                  <button
                    type="button"
                    className={s.textButton}
                    onClick={() =>
                      navigate(
                        { scene: "spec", view: "rules" },
                        { replace: true },
                      )
                    }
                  >
                    Clear filters
                  </button>
                </div>
              }
            />
          </div>
        ) : (
          <div className={c.mainStack}>
            <div className={c.headBlock}>
              <div className={c.headRow}>
                <h1 className={c.title}>Schemas</h1>
                <DraftStamp version={spec.version} />
              </div>
              <p className={c.schemaIntro}>
                <span>
                  {spec.schemas.length} JSON Schemas ({docSchemas.length}{" "}
                  document schemas, {tokenTypeSchemas.length} token types,{" "}
                  {valueTypeSchemas.length} value types).
                </span>
                <span className={c.schemaIdTip}>
                  <span>Schema $id</span>
                  <InfoTip id="spec.schemaId" label="Schema $id" />
                </span>
              </p>
            </div>

            <section className={c.schemaSection} aria-labelledby={docSchemasId}>
              <h2 id={docSchemasId} className={c.subHead}>
                <span>Document schemas</span>
                <span className={s.count}>{docSchemas.length}</span>
              </h2>
              <Schedule
                caption="Document schemas"
                captionHidden
                columns={schemaColumns}
                rows={docSchemas}
                rowKey={(row) => row.file}
                limit={100}
              />
            </section>

            <section
              className={c.schemaSection}
              aria-labelledby={tokenSchemasId}
            >
              <h2 id={tokenSchemasId} className={c.subHead}>
                <span>Token types</span>
                <span className={s.count}>{tokenTypeSchemas.length}</span>
              </h2>
              <Schedule
                caption="Token types"
                captionHidden
                columns={schemaColumns}
                rows={tokenTypeSchemas}
                rowKey={(row) => row.file}
                limit={100}
              />
            </section>

            <section
              className={c.schemaSection}
              aria-labelledby={valueTypeSchemasId}
            >
              <h2 id={valueTypeSchemasId} className={c.subHead}>
                <span>Value types</span>
                <span className={s.count}>{valueTypeSchemas.length}</span>
              </h2>
              <Schedule
                caption="Value types"
                captionHidden
                columns={schemaColumns}
                rows={valueTypeSchemas}
                rowKey={(row) => row.file}
                limit={100}
              />
            </section>
          </div>
        )}
      </Cell>

      {showAside ? (
        <Cell as="aside" className={c.asideCell} label="On this page" order={2}>
          <div className={c.asideSticky} data-scroll-fade="y">
            <Contents
              headings={activeChapter.headings}
              containerId={readerId}
            />
          </div>
        </Cell>
      ) : null}
    </div>
  );
}
