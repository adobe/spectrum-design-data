// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink } from "../../components/ExternalLink";
import { InfoTip } from "../../components/InfoTip";
import s from "../../site.module.css";
import type { ComponentInfo } from "../../types";
import type {
  GuidelineTopic,
  PartitionedGuidelines,
} from "../../utils/componentSummary";
import gt from "./GuidelinesTab.module.css";

const TOPIC_LABELS: Record<GuidelineTopic, string> = {
  behavior: "Behavior",
  writing: "Writing",
  layout: "Layout",
  usage: "Usage",
};

interface GuidelinesTabProps {
  component: ComponentInfo;
  partitioned: PartitionedGuidelines;
  guideline?: number;
}

// Guidelines tab: renders single-paragraph rules (including Do and don't) directly without empty
// accordions, and puts multi-paragraph guidance in a compact filterable accordion.
export function GuidelinesTab({
  component,
  partitioned,
  guideline,
}: GuidelinesTabProps) {
  const accordionRef = useRef<HTMLElementTagNameMap["swc-accordion"]>(null);
  const hotRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [topicFilter, setTopicFilter] = useState<"all" | GuidelineTopic>("all");
  const [openState, setOpenState] = useState<{
    component: string;
    open: Set<number>;
  }>(() => ({
    component: component.name,
    open: guideline !== undefined ? new Set([guideline]) : new Set(),
  }));

  const openSet = useMemo(() => {
    const base =
      openState.component === component.name
        ? openState.open
        : new Set<number>();
    if (guideline !== undefined && !base.has(guideline))
      return new Set([...base, guideline]);
    return base;
  }, [openState, component.name, guideline]);

  const normalizedQuery = query.trim().toLowerCase();
  const matches = (title: string, paragraphs: readonly string[]) => {
    if (!normalizedQuery) return true;
    return (
      title.toLowerCase().includes(normalizedQuery) ||
      paragraphs.some((p) => p.toLowerCase().includes(normalizedQuery))
    );
  };

  const visibleRules = useMemo(
    () =>
      partitioned.rules.filter(
        (item) =>
          (topicFilter === "all" || item.topic === topicFilter) &&
          matches(item.title, item.paragraphs),
      ),
    [partitioned.rules, topicFilter, normalizedQuery],
  );

  const visibleTopics = useMemo(
    () =>
      partitioned.topics.filter(
        (item) =>
          (topicFilter === "all" || item.topic === topicFilter) &&
          matches(item.title, item.paragraphs),
      ),
    [partitioned.topics, topicFilter, normalizedQuery],
  );

  const availableTopics = useMemo(() => {
    const counts = new Map<GuidelineTopic, number>();
    for (const item of [...partitioned.rules, ...partitioned.topics]) {
      counts.set(item.topic, (counts.get(item.topic) ?? 0) + 1);
    }
    return (["usage", "behavior", "layout", "writing"] as const)
      .filter((topic) => (counts.get(topic) ?? 0) > 0)
      .map((topic) => ({ topic, count: counts.get(topic) ?? 0 }));
  }, [partitioned.rules, partitioned.topics]);

  useEffect(() => {
    const acc = accordionRef.current;
    if (!acc) return;
    const items = [
      ...acc.querySelectorAll<HTMLElementTagNameMap["swc-accordion-item"]>(
        "swc-accordion-item",
      ),
    ];
    const cleanups: (() => void)[] = [];
    items.forEach((item) => {
      const idx = Number(item.getAttribute("data-site-guideline"));
      if (!Number.isInteger(idx)) return;
      const onOpen = () =>
        setOpenState((prev) => {
          const base =
            prev.component === component.name ? prev.open : new Set<number>();
          if (base.has(idx)) return prev;
          return { component: component.name, open: new Set([...base, idx]) };
        });
      const onClose = () =>
        setOpenState((prev) => {
          const base =
            prev.component === component.name ? prev.open : new Set<number>();
          if (!base.has(idx)) return prev;
          const next = new Set(base);
          next.delete(idx);
          return { component: component.name, open: next };
        });
      item.addEventListener("swc-open", onOpen);
      item.addEventListener("swc-close", onClose);
      cleanups.push(() => {
        item.removeEventListener("swc-open", onOpen);
        item.removeEventListener("swc-close", onClose);
      });
    });
    return () => cleanups.forEach((fn) => fn());
  }, [component.name, visibleTopics.length]);

  useEffect(() => {
    if (guideline === undefined) return;
    const el = hotRef.current;
    if (!el) return;
    if (el.tagName.toLowerCase() === "swc-accordion-item") {
      (el as HTMLElementTagNameMap["swc-accordion-item"]).open = true;
    }
    el.scrollIntoView({ block: "center" });
  }, [component.name, guideline]);

  const allOpen =
    visibleTopics.length > 0 &&
    visibleTopics.every((item) => openSet.has(item.index));
  const toggleAll = () => {
    const next = allOpen
      ? new Set<number>()
      : new Set(visibleTopics.map((item) => item.index));
    setOpenState({ component: component.name, open: next });
    const items =
      accordionRef.current?.querySelectorAll<
        HTMLElementTagNameMap["swc-accordion-item"]
      >("swc-accordion-item") ?? [];
    items.forEach((item) => {
      const idx = Number(item.getAttribute("data-site-guideline"));
      item.open = next.has(idx);
    });
  };

  const showFilter = partitioned.generalCount > 8;

  return (
    <div className={gt.wrap} data-site-guidelines="">
      <div className={gt.head}>
        <div className={gt.headLeft}>
          {showFilter ? (
            <input
              type="search"
              className={`${s.input} ${gt.filterInput}`}
              value={query}
              placeholder="Filter guidelines"
              aria-label="Filter guidelines"
              onChange={(event) => setQuery(event.target.value)}
              spellCheck={false}
            />
          ) : null}
          <InfoTip id="component.guidelines" label="Guidelines" />
        </div>
        {visibleTopics.length > 1 ? (
          <swc-action-button
            size="s"
            quiet
            onClick={toggleAll}
            data-site-guidelines-toggle=""
          >
            {allOpen ? "Collapse all" : "Expand all"}
          </swc-action-button>
        ) : null}
      </div>

      {showFilter && availableTopics.length > 1 ? (
        <div className={gt.topicBar} role="group" aria-label="Filter by topic">
          <button
            type="button"
            className={gt.topicPill}
            aria-pressed={topicFilter === "all"}
            onClick={() => setTopicFilter("all")}
          >
            All <span className={gt.pillCount}>{partitioned.generalCount}</span>
          </button>
          {availableTopics.map(({ topic, count }) => (
            <button
              key={topic}
              type="button"
              className={gt.topicPill}
              aria-pressed={topicFilter === topic}
              onClick={() =>
                setTopicFilter((prev) => (prev === topic ? "all" : topic))
              }
            >
              {TOPIC_LABELS[topic]}{" "}
              <span className={gt.pillCount}>{count}</span>
            </button>
          ))}
        </div>
      ) : null}

      {visibleRules.length > 0 ? (
        <ul
          className={gt.rulesList}
          aria-label="Key rules"
          data-site-guideline-rules=""
        >
          {visibleRules.map((item) => {
            const isHot = item.index === guideline;
            return (
              <li
                key={item.index}
                ref={
                  isHot ? (hotRef as React.RefObject<HTMLLIElement>) : undefined
                }
                className={`${gt.ruleItem} ${isHot ? gt.guidelineHot : ""}`}
                data-site-guideline={item.index}
              >
                {item.type === "do-dont" ? (
                  <swc-badge size="s" variant="neutral" subtle>
                    Do and don’t
                  </swc-badge>
                ) : null}
                <span>{item.title}</span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {visibleTopics.length > 0 ? (
        <swc-accordion
          ref={accordionRef}
          quiet
          size="s"
          density="compact"
          allow-multiple
          level={3}
          className={gt.accordion}
        >
          {visibleTopics.map((item) => {
            const isHot = item.index === guideline;
            return (
              <swc-accordion-item
                key={item.index}
                ref={
                  isHot
                    ? (hotRef as React.RefObject<
                        HTMLElementTagNameMap["swc-accordion-item"]
                      >)
                    : undefined
                }
                open={openSet.has(item.index)}
                className={isHot ? gt.guidelineHot : undefined}
                data-site-guideline={item.index}
              >
                <span slot="label" className={gt.label}>
                  {item.type === "do-dont" ? (
                    <span className={s.tag}>Do and don’t</span>
                  ) : null}
                  <span>{item.title}</span>
                </span>
                <div className={gt.body}>
                  {item.paragraphs.map((para, n) => (
                    <p key={n} className={s.note}>
                      {para}
                    </p>
                  ))}
                </div>
              </swc-accordion-item>
            );
          })}
        </swc-accordion>
      ) : null}

      {visibleRules.length === 0 && visibleTopics.length === 0 ? (
        <p className={s.note}>No guideline matches “{query}”.</p>
      ) : null}

      {partitioned.accessibility.length > 0 ? (
        <p className={gt.footerNote}>
          {partitioned.accessibility.length} accessibility{" "}
          {partitioned.accessibility.length === 1
            ? "guideline is"
            : "guidelines are"}{" "}
          grouped under the <strong>Accessibility</strong> tab.
        </p>
      ) : null}

      {component.documentationUrl ? (
        <p className={gt.footerNote}>
          Imported from spectrum.adobe.com.{" "}
          <ExternalLink href={component.documentationUrl}>
            Open on spectrum.adobe.com
          </ExternalLink>
        </p>
      ) : null}
    </div>
  );
}
