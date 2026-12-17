// Copyright 2026 Adobe. All rights reserved.
// Pure summary facts, package metadata, guideline partitioning, and visible tabs for a component page.
import type { ComponentSection } from "../location.ts";
import type { Behavior, ComponentInfo } from "../types.ts";
import { sizesOf, statesOf } from "./componentOptions.ts";

export interface ComponentFact {
  id: "variants" | "sizes" | "states" | "parts" | "role";
  label: string;
  section: ComponentSection;
}

export interface PackageEntry {
  label: string;
  shortLabel: string;
  importPath: string;
  componentName?: string;
}

export type GuidelineTopic = "behavior" | "writing" | "usage" | "layout";

export interface IndexedGuideline {
  index: number;
  type: string;
  title: string;
  paragraphs: string[];
  isSingleParagraph: boolean;
  topic: GuidelineTopic;
}

export interface PartitionedGuidelines {
  accessibility: IndexedGuideline[];
  rules: IndexedGuideline[];
  topics: IndexedGuideline[];
  generalCount: number;
}

const ACCESSIBILITY_TITLE_RE =
  /^(keyboard\b|wcag\b|accessibility\b|accessible\b|screen reader\b|aria\b|focus\b|focus order\b|high contrast\b|color contrast\b)/i;
const WRITING_TITLE_RE =
  /\b(concise|verb|sentence case|tone|label|copy|text|wording|capitaliz|truncat|overflow|punctuation|writing|title|heading|placeholder|help text)\b/i;
const LAYOUT_TITLE_RE =
  /\b(rtl|right-to-left|width|height|spacing|align|placement|position|size|sizing|margin|padding|wrap|scroll|responsive|overflow|stack)\b/i;

function classifyTopic(title: string): GuidelineTopic {
  if (WRITING_TITLE_RE.test(title)) return "writing";
  if (LAYOUT_TITLE_RE.test(title)) return "layout";
  if (
    /\b(state|pending|disabled|hover|press|click|cursor|tooltip|popover|delay|interaction|select|toggle|trigger)\b/i.test(
      title,
    )
  ) {
    return "behavior";
  }
  return "usage";
}

// Splits imported component guidelines into accessibility-focused blocks (shown inside the
// Accessibility tab), single-paragraph rules (rendered directly without fake accordions), and
// multi-paragraph guidance items.
export function partitionGuidelines(
  guidelines: ComponentInfo["guidelines"],
): PartitionedGuidelines {
  const accessibility: IndexedGuideline[] = [];
  const rules: IndexedGuideline[] = [];
  const topics: IndexedGuideline[] = [];
  const items = guidelines ?? [];
  for (let index = 0; index < items.length; index++) {
    const g = items[index];
    const parts = String(g.content)
      .split("\n\n")
      .map((p) => p.trim())
      .filter(Boolean);
    const title = parts[0] ?? "";
    const paragraphs = parts.slice(1);
    const entry: IndexedGuideline = {
      index,
      type: g.type,
      title,
      paragraphs,
      isSingleParagraph: paragraphs.length === 0,
      topic: classifyTopic(title),
    };
    if (g.type === "accessibility" || ACCESSIBILITY_TITLE_RE.test(title)) {
      accessibility.push(entry);
    } else if (entry.isSingleParagraph) {
      rules.push(entry);
    } else {
      topics.push(entry);
    }
  }
  return {
    accessibility,
    rules,
    topics,
    generalCount: rules.length + topics.length,
  };
}

export function componentFacts(c: ComponentInfo): ComponentFact[] {
  const facts: ComponentFact[] = [];
  const variantCount = c.options.variant?.values?.length ?? 0;
  if (variantCount > 1)
    facts.push({
      id: "variants",
      label: `${variantCount} variants`,
      section: "options",
    });
  const sizeCount = sizesOf(c).length;
  if (sizeCount > 1)
    facts.push({
      id: "sizes",
      label: `${sizeCount} sizes`,
      section: "options",
    });
  const stateCount = statesOf(c).length;
  if (stateCount > 1)
    facts.push({
      id: "states",
      label: `${stateCount} states`,
      section: "drawing",
    });
  const partCount = c.anatomy.length;
  if (partCount > 0)
    facts.push({
      id: "parts",
      label: partCount === 1 ? "1 part" : `${partCount} parts`,
      section: "drawing",
    });
  if (c.accessibility?.role)
    facts.push({
      id: "role",
      label: `role ${c.accessibility.role}`,
      section: "accessibility",
    });
  return facts;
}

export function packageEntries(c: ComponentInfo): PackageEntry[] {
  const entries: PackageEntry[] = [];
  const seen = new Set<string>();
  for (const impl of c.implementations ?? []) {
    const raw = impl.importPath ?? impl.package;
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    if (raw.startsWith("@react-spectrum/s2")) {
      entries.push({
        label: "React Spectrum S2",
        shortLabel: "RS2",
        importPath: raw,
        componentName: impl.componentName,
      });
    } else if (raw.startsWith("@adobe/spectrum-wc")) {
      entries.push({
        label: "Spectrum Web Components",
        shortLabel: "SWC",
        importPath: raw,
        componentName: impl.componentName,
      });
    } else {
      entries.push({
        label: raw,
        shortLabel: raw,
        importPath: raw,
        componentName: impl.componentName,
      });
    }
  }
  return entries;
}

export function packageNames(c: ComponentInfo): string[] {
  return [...new Set(packageEntries(c).map((entry) => entry.label))];
}

export function hasAccessibilityFacts(c: ComponentInfo): boolean {
  const a11y = c.accessibility;
  return Boolean(
    a11y &&
    (a11y.role ||
      a11y.intents?.length ||
      a11y.keyboardIntents?.length ||
      a11y.wcag?.length),
  );
}

// True when Interactive parts has exactly one part whose role duplicates accessibility.role, so it
// can fold cleanly into the Accessibility summary strip instead of repeating in a 1-row table.
export function isSinglePartDuplicateA11y(
  c: ComponentInfo,
  behavior: Behavior | undefined,
): boolean {
  const parts = Object.entries(behavior?.parts ?? {});
  if (parts.length !== 1) return false;
  const [, part] = parts[0];
  return Boolean(c.accessibility?.role && part.role === c.accessibility.role);
}

export interface SectionEntry {
  id: ComponentSection;
  label: string;
  count?: number;
}

export function componentSections(
  c: ComponentInfo,
  behavior: Behavior | undefined,
  tokenCount?: number,
): SectionEntry[] {
  const guides = partitionGuidelines(c.guidelines);
  const sections: SectionEntry[] = [
    { id: "drawing", label: "Tokens", count: tokenCount },
  ];
  const optionCount = Object.keys(c.options).length;
  if (optionCount > 0 || (c.slots?.length ?? 0) > 0) {
    sections.push({ id: "options", label: "Options", count: optionCount });
  }
  if (hasAccessibilityFacts(c) || behavior || guides.accessibility.length > 0) {
    sections.push({ id: "accessibility", label: "Accessibility" });
  }
  if (guides.generalCount > 0) {
    sections.push({
      id: "guidelines",
      label: "Guidelines",
      count: guides.generalCount,
    });
  }
  return sections;
}
