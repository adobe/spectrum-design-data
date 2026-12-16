// Copyright 2026 Adobe. All rights reserved.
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
import "./FoundationViewPage.css";

export interface FoundationViewSection {
  id: string;
  title: ReactNode;
  /** Plain text of the title; required when the title is not a string. */
  label?: string;
  content: ReactNode;
}

const sectionLabel = (section: FoundationViewSection) =>
  section.label ??
  (typeof section.title === "string" ? section.title : section.id);

const titleStyles = style({ font: "heading-2xl", margin: 0 });
const ledeStyles = style({
  font: "body-lg",
  color: "neutral-subdued",
  margin: 0,
});
const sectionTitleStyles = style({ font: "heading-lg", margin: 0 });
const tocTitleStyles = style({ font: "title" });
const tocNavStyles = style({ height: "auto" });

/**
 * The documentation layout of a foundation in View mode: title, description,
 * optional sub-navigation and tools, then sections with an "On this page" list.
 */
export function FoundationViewPage({
  id,
  header,
  title,
  description,
  subNav,
  tools,
  sections,
  empty,
}: {
  id: string;
  header?: ReactNode;
  title: string;
  description?: string;
  subNav?: ReactNode;
  tools?: ReactNode;
  sections: FoundationViewSection[];
  /** Shown instead of the sections when the page has nothing published. */
  empty?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const sectionKey = sections.map((section) => section.id).join(" ");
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
  return (
    <div
      ref={scroller}
      className="foundationView"
      data-component="FoundationViewPage"
      data-foundation={id}
    >
      <div className={`foundationViewWrap ${centeredPageStyles}`}>
        <article className="foundationViewDoc">
          {header && <div className="foundationViewHeader">{header}</div>}
          <h1 className={titleStyles}>{title}</h1>
          {description && (
            <p className={`${ledeStyles} foundationViewLede`}>{description}</p>
          )}
          {subNav && <div className="foundationViewSubNav">{subNav}</div>}
          {tools && <div className="foundationViewTools">{tools}</div>}
          {empty && (
            <p
              className={`${ledeStyles} foundationViewSection`}
              data-component="FoundationViewEmpty"
            >
              {empty}
            </p>
          )}
          {sections.map((section) => (
            <section
              key={section.id}
              id={sectionAnchor(section.id)}
              aria-labelledby={`${sectionAnchor(section.id)}-title`}
              className="foundationViewSection"
            >
              <h2
                id={`${sectionAnchor(section.id)}-title`}
                className={sectionTitleStyles}
              >
                {section.title}
              </h2>
              {section.content}
            </section>
          ))}
        </article>
        {sections.length > 1 && (
          <nav className="foundationViewToc" aria-label="On this page">
            <div className={`${tocTitleStyles} foundationViewTocTitle`}>
              On this page
            </div>
            {/* Links scroll within the page instead of changing the app's hash route. */}
            <RouterProvider navigate={(href) => jumpTo(href.slice(1))}>
              <SideNav
                aria-label="Sections"
                selectedRoute={`#${sectionAnchor(sections[current]?.id ?? "")}`}
                styles={tocNavStyles}
              >
                {sections.map((section) => (
                  <SideNavItem
                    key={section.id}
                    id={section.id}
                    href={`#${sectionAnchor(section.id)}`}
                    textValue={sectionLabel(section)}
                  >
                    <SideNavItemContent>
                      {/* One span, so a title made of several parts stays one grid cell. */}
                      <SideNavItemLink>
                        <span>{section.title}</span>
                      </SideNavItemLink>
                    </SideNavItemContent>
                  </SideNavItem>
                ))}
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
      className={`foundationViewStage ${className ?? ""}`}
      style={{ ...surface, ...extra }}
      data-elements-surface
    >
      {children}
    </div>
  );
}
