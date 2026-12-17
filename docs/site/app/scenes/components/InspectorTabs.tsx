// Copyright 2026 Adobe. All rights reserved.
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import type { ComponentSection } from "../../location";
import type { SectionEntry } from "../../utils/componentSummary";
import t from "./InspectorTabs.module.css";

export interface InspectorTabPanel {
  id: ComponentSection;
  label: string;
  content: ReactNode;
}

interface InspectorTabsProps {
  sections: readonly SectionEntry[];
  active: ComponentSection;
  onSelect: (section: ComponentSection) => void;
  panels: readonly InspectorTabPanel[];
}

// Spectrum Web Components Gen 2 underline tab bar paired with light-DOM panels that use
// hidden="until-found" + beforematch so native browser find (Cmd+F / Ctrl+F) reveals matches
// inside inactive tabs automatically.
export function InspectorTabs({
  sections,
  active,
  onSelect,
  panels,
}: InspectorTabsProps) {
  const baseId = useId();
  const tabsRef = useRef<HTMLElementTagNameMap["swc-tabs"]>(null);
  const panelsRef = useRef<HTMLDivElement>(null);
  const panelElRefs = useRef(new Map<ComponentSection, HTMLElement>());
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  // Listen for swc-tabs selection changes.
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    const handleChange = () => {
      const next = el.selected as ComponentSection | undefined;
      if (next) onSelectRef.current(next);
    };
    el.addEventListener("change", handleChange);
    return () => el.removeEventListener("change", handleChange);
  }, []);

  // Keep swc-tabs selected attribute in sync when active changes programmatically (URL, Shape link,
  // beforematch find-in-page, or component switch), and re-measure the selection indicator when
  // tab counts or labels change (swc-tabs beta.7 observes only its host, not individual tabs).
  useLayoutEffect(() => {
    const el = tabsRef.current as
      | (HTMLElementTagNameMap["swc-tabs"] & {
          updateSelectionIndicator?: () => Promise<void>;
        })
      | null;
    if (!el) return;
    if (el.selected !== active) {
      el.selected = active;
    } else {
      void el.updateSelectionIndicator?.();
    }
  }, [active, sections]);

  // Apply hidden="until-found" on inactive panels directly via DOM attribute so browsers that
  // support until-found keep inactive panel text searchable and unsupported browsers fall back to
  // standard hidden without layout shifts.
  useLayoutEffect(() => {
    for (const panel of panels) {
      const el = panelElRefs.current.get(panel.id);
      if (!el) continue;
      if (panel.id === active) {
        el.removeAttribute("hidden");
      } else {
        el.setAttribute("hidden", "until-found");
      }
    }
  }, [active, panels]);

  // When browser find-in-page matches inside an inactive hidden="until-found" panel, the browser
  // fires beforematch; switch the active tab so the tab bar and URL stay synchronized.
  useEffect(() => {
    const container = panelsRef.current;
    if (!container) return;
    const handleBeforeMatch = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const matched = target
        ?.closest<HTMLElement>("[data-site-tab-panel]")
        ?.getAttribute("data-site-tab-panel") as ComponentSection | null;
      if (matched) onSelectRef.current(matched);
    };
    container.addEventListener("beforematch", handleBeforeMatch);
    return () =>
      container.removeEventListener("beforematch", handleBeforeMatch);
  }, []);

  const tabId = (id: ComponentSection) => `${baseId}-tab-${id}`;
  const panelId = (id: ComponentSection) => `${baseId}-panel-${id}`;

  return (
    <div className={t.deck} data-site-inspector-deck="">
      <div className={t.tabBar} data-site-section-bar="">
        <div className={t.tabScroll} data-scroll-fade="x">
          <swc-tabs
            ref={tabsRef}
            accessibleLabel="Component reference"
            selected={active}
            density="compact"
          >
            {sections.map((sec) => (
              <swc-tab key={sec.id} id={tabId(sec.id)} tab-id={sec.id}>
                {sec.label}
                {sec.count !== undefined ? (
                  <span className={t.count}> {sec.count}</span>
                ) : null}
              </swc-tab>
            ))}
          </swc-tabs>
        </div>
      </div>
      <div ref={panelsRef} className={t.panels}>
        {panels.map((panel) => {
          const isActive = panel.id === active;
          return (
            <section
              key={panel.id}
              ref={(node) => {
                if (node) panelElRefs.current.set(panel.id, node);
                else panelElRefs.current.delete(panel.id);
              }}
              id={panelId(panel.id)}
              role="tabpanel"
              aria-labelledby={tabId(panel.id)}
              className={t.panel}
              data-site-section={panel.id}
              data-site-tab-panel={panel.id}
              hidden={!isActive ? true : undefined}
            >
              <div className={t.panelInner}>
                <h2 className={t.printHeading}>{panel.label}</h2>
                {panel.content}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
