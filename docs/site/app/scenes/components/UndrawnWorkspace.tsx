// Copyright 2026 Adobe. All rights reserved.
import { useMemo, useState } from "react";
import type { ComponentSection } from "../../location";
import s from "../../site.module.css";
import type { Behavior, ColorScheme, ComponentInfo } from "../../types";
import {
  componentSections,
  hasAccessibilityFacts,
  partitionGuidelines,
} from "../../utils/componentSummary";
import c from "../ComponentsScene.module.css";
import { AccessibilitySection, OptionsSchedule } from "./ComponentReference";
import { GuidelinesTab } from "./GuidelinesTab";
import { InspectorTabs, type InspectorTabPanel } from "./InspectorTabs";
import { PartsStrip } from "./PartsStrip";
import { TokensTab } from "./TokensTab";

export function UndrawnWorkspace({
  component,
  behavior,
  colorScheme,
  scale,
  onScale,
  selectedPart,
  onPart,
  onOpenFull,
  byName,
  locationSection,
  onSelectSection,
  guideline,
  partsStripRef,
}: {
  component: ComponentInfo;
  behavior: Behavior | undefined;
  colorScheme: ColorScheme;
  scale: "desktop" | "mobile";
  onScale: (scale: "desktop" | "mobile") => void;
  selectedPart?: string;
  onPart: (part: string | undefined) => void;
  onOpenFull: (name: string) => void;
  byName: Map<string, ComponentInfo>;
  locationSection?: ComponentSection;
  onSelectSection: (section: ComponentSection) => void;
  guideline?: number;
  partsStripRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [hoverPart, setHoverPart] = useState<string | undefined>();
  const shownPart = hoverPart ?? selectedPart;
  const partitioned = useMemo(
    () => partitionGuidelines(component.guidelines),
    [component.guidelines],
  );
  const sections = useMemo(
    () => componentSections(component, behavior, component.bindingCount),
    [component, behavior],
  );
  const guidelineTab: ComponentSection | null = useMemo(() => {
    if (guideline === undefined) return null;
    if (partitioned.accessibility.some((g) => g.index === guideline))
      return "accessibility";
    return "guidelines";
  }, [guideline, partitioned.accessibility]);

  const activeTab: ComponentSection =
    guidelineTab && sections.some((sec) => sec.id === guidelineTab)
      ? guidelineTab
      : locationSection && sections.some((sec) => sec.id === locationSection)
        ? locationSection
        : "drawing";

  const panels: InspectorTabPanel[] = useMemo(() => {
    const out: InspectorTabPanel[] = [
      {
        id: "drawing",
        label: "Tokens",
        content: (
          <TokensTab
            component={component}
            colorScheme={colorScheme}
            scale={scale}
            onScale={onScale}
            hasVisual={false}
            shownPart={shownPart}
          />
        ),
      },
    ];
    if (Object.keys(component.options).length > 0 || component.slots?.length) {
      out.push({
        id: "options",
        label: "Options",
        content: (
          <OptionsSchedule
            component={component}
            byName={byName}
            onOpenFull={onOpenFull}
          />
        ),
      });
    }
    if (
      hasAccessibilityFacts(component) ||
      behavior ||
      partitioned.accessibility.length > 0
    ) {
      out.push({
        id: "accessibility",
        label: "Accessibility",
        content: (
          <AccessibilitySection
            component={component}
            behavior={behavior}
            onHoverPart={setHoverPart}
            onPickPart={onPart}
            selectedPart={selectedPart}
            accessibilityGuidelines={partitioned.accessibility}
            guideline={guideline}
          />
        ),
      });
    }
    if (partitioned.generalCount > 0) {
      out.push({
        id: "guidelines",
        label: "Guidelines",
        content: (
          <GuidelinesTab
            component={component}
            partitioned={partitioned}
            guideline={guideline}
          />
        ),
      });
    }
    return out;
  }, [
    component,
    colorScheme,
    scale,
    onScale,
    shownPart,
    byName,
    onOpenFull,
    behavior,
    onPart,
    selectedPart,
    partitioned,
    guideline,
  ]);

  return (
    <div className={c.undrawnWrap} data-site-workspace="">
      <div className={c.undrawnBanner}>
        <p className={s.note}>
          Upstream has no visual recipe for this component yet, so there is
          nothing to draw.
        </p>
        {component.anatomy.length ? (
          <PartsStrip
            ref={partsStripRef}
            component={component}
            selectedPart={selectedPart}
            hoverPart={hoverPart}
            onHover={setHoverPart}
            onPick={onPart}
          />
        ) : null}
      </div>
      <InspectorTabs
        sections={sections}
        active={activeTab}
        onSelect={onSelectSection}
        panels={panels}
      />
    </div>
  );
}
