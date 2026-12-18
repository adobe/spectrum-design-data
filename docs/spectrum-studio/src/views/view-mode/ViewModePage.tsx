// Copyright 2026 Adobe. All rights reserved.
// The shared View mode page shell. Follow the `view-mode-pages` skill
// (docs/spectrum-studio/.agents/skills/view-mode-pages/SKILL.md) for every page built on it.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import {
  SideNav,
  SideNavItem,
  SideNavItemContent,
  SideNavItemLink,
} from "@react-spectrum/s2/SideNav";
import { useAtomValue } from "jotai";
import { RouterProvider } from "react-aria-components";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { centeredPageStyles } from "../../components/pageLayout";
import { elementsSurfaceStyleAtom } from "../../state/view/elementsSurface";
import { currentSectionIndex } from "./currentSection";
import { jumpTo, sectionAnchor } from "./anchors";
import "./ViewModePage.css";

export interface ViewModeSection {
  id: string;
  /** Left out for a section that shows no heading; give it a `label` instead. */
  title?: ReactNode;
  /** Plain text of the title; required when the title is not a string or is left out. */
  label?: string;
  content: ReactNode;
  /** Smaller sections after the content, listed under this one in "On this page". */
  subsections?: ViewModeSection[];
}

const sectionLabel = (section: ViewModeSection) =>
  section.label ??
  (typeof section.title === "string" ? section.title : section.id);

/** Every section and subsection, in reading order. */
const flatten = (sections: ViewModeSection[]): ViewModeSection[] =>
  sections.flatMap((section) => [
    section,
    ...flatten(section.subsections ?? []),
  ]);

const titleStyles = style({ font: "heading-2xl", margin: 0 });
const ledeStyles = style({
  font: "body-lg",
  color: "neutral-subdued",
  margin: 0,
});
const sectionTitleStyles = style({ font: "heading-lg", margin: 0 });
// A clear step below section titles, so a subsection never reads as a new section.
const subsectionTitleStyles = style({ font: "title-lg", margin: 0 });
const tocTitleStyles = style({ font: "title" });
const tocNavStyles = style({ height: "auto" });

/**
 * The documentation layout of a page in View mode: title, description,
 * optional sub-navigation and tools, then sections with an "On this page" list.
 */
export function ViewModePage({
  id,
  header,
  title,
  description,
  subNav,
  tools,
  sections,
  empty,
  embedded,
  onCurrentChange,
}: {
  id: string;
  header?: ReactNode;
  /** Left out when the surrounding page already shows the title. */
  title?: string;
  description?: string;
  subNav?: ReactNode;
  tools?: ReactNode;
  sections: ViewModeSection[];
  /** Shown instead of the sections when the page has nothing published. */
  empty?: string;
  /** The page sits inside another page's padded body, so it adds no padding of its own. */
  embedded?: boolean;
  /** Called with the id of the section or subsection the reader is on. */
  onCurrentChange?: (id: string | undefined) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const entries = flatten(sections);
  const sectionKey = entries.map((section) => section.id).join(" ");
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = element.getBoundingClientRect().top;
      const tops = sectionKey
        .split(" ")
        .map(
          (id) =>
            (document.getElementById(sectionAnchor(id))?.getBoundingClientRect()
              .top ?? Number.POSITIVE_INFINITY) - top,
        );
      const atBottom =
        element.scrollTop > 0 &&
        element.scrollTop + element.clientHeight >= element.scrollHeight - 2;
      setCurrent(currentSectionIndex(tops, 48, atBottom));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      element.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [sectionKey]);
  const currentId = entries[current]?.id;
  useEffect(() => {
    onCurrentChange?.(currentId);
  }, [currentId, onCurrentChange]);
  const parents = entries
    .filter((section) => section.subsections?.length)
    .map((section) => section.id);
  const renderTocItem = (section: ViewModeSection): ReactNode => (
    <SideNavItem
      key={section.id}
      id={section.id}
      href={`#${sectionAnchor(section.id)}`}
      textValue={sectionLabel(section)}
      hasChildItems={Boolean(section.subsections?.length)}
    >
      <SideNavItemContent>
        {/* One span, so a title made of several parts stays one grid cell. */}
        <SideNavItemLink>
          <span>{section.title ?? sectionLabel(section)}</span>
        </SideNavItemLink>
      </SideNavItemContent>
      {section.subsections?.map(renderTocItem)}
    </SideNavItem>
  );
  return (
    <div
      ref={scroller}
      className="viewModePage"
      data-component="ViewModePage"
      data-page={id}
      data-embedded={embedded || undefined}
    >
      <div className={`viewModePageWrap ${centeredPageStyles}`}>
        <article className="viewModePageDoc">
          {header && <div className="viewModePageHeader">{header}</div>}
          {title && <h1 className={titleStyles}>{title}</h1>}
          {description && (
            <p className={`${ledeStyles} viewModePageLede`}>{description}</p>
          )}
          {subNav && <div className="viewModePageSubNav">{subNav}</div>}
          {tools && <div className="viewModePageTools">{tools}</div>}
          {empty && (
            <p
              className={`${ledeStyles} viewModePageSection`}
              data-component="ViewModePageEmpty"
            >
              {empty}
            </p>
          )}
          {sections.map((section) => (
            <section
              key={section.id}
              id={sectionAnchor(section.id)}
              aria-labelledby={
                section.title === undefined
                  ? undefined
                  : `${sectionAnchor(section.id)}-title`
              }
              aria-label={
                section.title === undefined ? sectionLabel(section) : undefined
              }
              className="viewModePageSection"
            >
              {section.title !== undefined && (
                <h2
                  id={`${sectionAnchor(section.id)}-title`}
                  className={sectionTitleStyles}
                >
                  {section.title}
                </h2>
              )}
              {section.content}
              {section.subsections?.map((subsection) => (
                <section
                  key={subsection.id}
                  id={sectionAnchor(subsection.id)}
                  aria-labelledby={`${sectionAnchor(subsection.id)}-title`}
                  className="viewModePageSubsection"
                >
                  <h3
                    id={`${sectionAnchor(subsection.id)}-title`}
                    className={`${subsectionTitleStyles} viewModePageSubsectionTitle`}
                  >
                    {subsection.title}
                  </h3>
                  {subsection.content}
                </section>
              ))}
            </section>
          ))}
        </article>
        {entries.length > 1 && (
          <nav className="viewModePageToc" aria-label="On this page">
            <div className={`${tocTitleStyles} viewModePageTocTitle`}>
              On this page
            </div>
            {/* Links scroll within the page instead of changing the app's hash route. */}
            <RouterProvider navigate={(href) => jumpTo(href.slice(1))}>
              <SideNav
                aria-label="Sections"
                selectedRoute={`#${sectionAnchor(currentId ?? "")}`}
                expandedKeys={parents.filter((id) => !collapsed.has(id))}
                onExpandedChange={(keys) =>
                  setCollapsed(new Set(parents.filter((id) => !keys.has(id))))
                }
                styles={tocNavStyles}
              >
                {sections.map(renderTocItem)}
              </SideNav>
            </RouterProvider>
          </nav>
        )}
      </div>
    </div>
  );
}

/** A specimen area drawn on the selected mode's background. */
export function ViewStage({
  children,
  style: extra,
  className,
}: {
  children: ReactNode;
  style?: CSSProperties;
  className?: string;
}) {
  const surface = useAtomValue(elementsSurfaceStyleAtom);
  return (
    <div
      className={`viewModePageStage ${className ?? ""}`}
      style={{ ...surface, ...extra }}
      data-elements-surface
    >
      {children}
    </div>
  );
}
