// Copyright 2026 Adobe. All rights reserved.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  lazy,
  memo,
  Suspense,
  useDeferredValue,
  useEffect,
  type ComponentType,
} from "react";

import { TopBar } from "../components/TopBar";
import { NavSidebar } from "../components/NavSidebar";
import { ContentArea } from "../views/ContentArea";
import { ChangelogPanel } from "../components/ChangelogPanel";
import { sidebarTransitionTiming } from "../components/sideNavUtils";
import {
  activePageAtom,
  changelogCollapsedAtom,
  pageViewKeysAtom,
  settlePageAtom,
  sidebarCollapsedAtom,
  sidebarNavigateAtom,
} from "../state/view/navigation";
import { editModeAtom } from "../state/view/editMode";
import { appColorSchemeAtom } from "../features/modes/capabilities";
import { spectrumChromeClassName } from "../utils/spectrumChrome";
import Home from "../views/home/Home";
import Accessibility from "./Accessibility";
import { CurrentColorOutputBoundary } from "../components/ColorOutputBoundary";
import { PageTransition } from "../components/PageTransition";
import { SystemLoader } from "../components/SystemLoader";
import { dismissBootLoader } from "../bootLoader";

/** The tokens page loads behind its own token-flow loader; other pages use the skeleton. */
function pageLoader(page: string) {
  return page === "tokens" ? (
    <SystemLoader label="Loading tokens" />
  ) : undefined;
}

// Each page's code loads on its first visit, so a refresh only loads Home's code.
const pages: Record<string, ComponentType> = {
  registry: lazy(() => import("./Registry")),
  home: Home,
  "system-health": lazy(() => import("./SystemHealth")),
  analysis: lazy(() => import("./Analysis")),
  accessibility: Accessibility,
  foundations: lazy(() => import("./Foundations")),
  styles: lazy(() => import("./Styles")),
  structures: lazy(() => import("./Structures")),
  design: lazy(() => import("./Design")),
  formulas: lazy(() => import("./Formulas")),
  rules: lazy(() => import("./Rules")),
  formatting: lazy(() => import("./Formatting")),
  tokens: lazy(() => import("./Tokens")),
  platforms: lazy(() => import("./Platforms")),
  themes: lazy(() => import("./Themes")),
  modes: lazy(() => import("./Modes")),
  presets: lazy(() => import("./Presets")),
  skills: lazy(() => import("./Skills")),
  components: lazy(() => import("./Components")),
  settings: lazy(() => import("./Settings")),
  "model-guide": lazy(() => import("./ModelGuide")),
};

const PageContent = memo(function PageContent({ page }: { page: string }) {
  const Page = pages[page] ?? ContentArea;
  // The first page to render hands over from the boot loader in index.html.
  useEffect(() => dismissBootLoader(), []);
  return (
    <CurrentColorOutputBoundary key={page}>
      <Page />
    </CurrentColorOutputBoundary>
  );
});

export default function BrowsingContext() {
  const page = useAtomValue(activePageAtom);
  const sidebarNavigate = useSetAtom(sidebarNavigateAtom);
  const displayedPage = useDeferredValue(page);
  const isPagePending = page !== displayedPage;
  const settlePage = useSetAtom(settlePageAtom);
  const pageViewKeys = useAtomValue(pageViewKeysAtom);
  useEffect(() => {
    if (!isPagePending) settlePage();
  }, [displayedPage, isPagePending, settlePage]);
  const [isSidebarCollapsed, setSidebarCollapsed] =
    useAtom(sidebarCollapsedAtom);
  const isChangelogCollapsed = useAtomValue(changelogCollapsedAtom);
  const isEditMode = useAtomValue(editModeAtom);
  // Follows the page on screen, so the panel changes together with the page.
  const showChangelog = isEditMode && displayedPage !== "analysis";
  const chromeClassName = spectrumChromeClassName(
    useAtomValue(appColorSchemeAtom),
  );
  const sidebarColumnWidth = isSidebarCollapsed ? 56 : 200;
  const changelogColumnWidth = showChangelog
    ? isChangelogCollapsed
      ? 0
      : 280
    : 0;
  const mainGridColumn = !showChangelog
    ? "2 / span 10"
    : isChangelogCollapsed
      ? "2 / span 9"
      : "2 / span 8";

  return (
    <div
      className={style({
        padding: 0,
        backgroundColor: "layer-1",
        height: "screen",
      })}
    >
      <div
        className={style({
          display: "grid",
          width: "full",
          height: "full",
        })}
        style={{
          gap: "0px 0px",
          gridTemplateColumns: `${sidebarColumnWidth}px minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) ${changelogColumnWidth}px`,
          gridTemplateRows:
            "56px 420px minmax(24px, 1fr) minmax(24px, 1fr) minmax(24px, 1fr) minmax(24px, 1fr) minmax(24px, 1fr)",
          transition: `grid-template-columns ${sidebarTransitionTiming}`,
          willChange: "grid-template-columns",
        }}
      >
        <div
          data-boot-enter="header"
          className={`${chromeClassName} ${style({
            gridColumnStart: "[1]",
            gridColumnEnd: "[span 11]",
            gridRowStart: "[1]",
            gridRowEnd: "[span 1]",
          })}`}
        >
          <TopBar />
        </div>

        <div
          data-boot-enter="nav"
          className={`${chromeClassName} ${style({
            gridColumnStart: "[1]",
            gridColumnEnd: "[span 1]",
            gridRowStart: "[2]",
            gridRowEnd: "[span 6]",
          })}`}
        >
          <NavSidebar
            page={page}
            onPageChange={sidebarNavigate}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
          />
        </div>

        <main
          data-component="BrowsingContext-main"
          data-boot-enter="main"
          inert={isPagePending}
          aria-busy={isPagePending || undefined}
          className={style({
            display: "flex",
            flexDirection: "column",
            backgroundColor: "base",
            marginEnd: 12,
            padding: 0,
            borderTopStartRadius: "xl",
            borderTopEndRadius: "xl",
            gridRowStart: "[2]",
            gridRowEnd: "[span 6]",
            minHeight: 0,
            boxShadow: "elevated",
            overflowY: "auto",
          })}
          style={{ gridColumn: mainGridColumn }}
        >
          {/* While the next page loads, the current page fades behind a
              skeleton (the tokens page has its own loader); the fallback
              appears only before any page has been shown. */}
          <Suspense
            fallback={
              <PageTransition
                pageKey=""
                isPending
                label="Page content"
                loader={pageLoader(page)}
              />
            }
          >
            <PageTransition
              pageKey={displayedPage}
              viewKey={pageViewKeys[displayedPage]}
              isPending={isPagePending}
              label="Page content"
              loader={pageLoader(page)}
            >
              <PageContent page={displayedPage} />
            </PageTransition>
          </Suspense>
        </main>

        {showChangelog && (
          <div
            className={`${chromeClassName} ${style({
              gridRowStart: "[2]",
              gridRowEnd: "[span 6]",
            })}`}
            style={{
              gridColumn: isChangelogCollapsed ? "11 / span 1" : "10 / span 2",
              minWidth: 0,
            }}
          >
            <ChangelogPanel isCollapsed={isChangelogCollapsed} />
          </div>
        )}
      </div>
    </div>
  );
}
