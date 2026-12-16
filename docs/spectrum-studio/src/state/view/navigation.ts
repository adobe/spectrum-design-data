// Copyright 2026 Adobe. All rights reserved.
import { atom, type Setter } from "jotai";
import {
  foundationDetailOpenAtom,
  selectedStyleTypeAtom,
  structureDetailOpenAtom,
  componentDetailOpenAtom,
} from "./authoringPages";
import {
  SECTIONS_SUBPANEL_TABS_STATE_KEY,
  subPanelTabSelectionAtom,
} from "./subPanelTabs";

const currentPageAtom = atom("home");
/** Pages left since the screen last caught up; their drill-ins close once it does. */
const leftPagesAtom = atom<readonly string[]>([]);

function closeDrillIn(set: Setter, page: string) {
  if (page === "foundations") set(foundationDetailOpenAtom, false);
  if (page === "structures") set(structureDetailOpenAtom, false);
  if (page === "components") set(componentDetailOpenAtom, false);
  if (page === "styles") set(selectedStyleTypeAtom, null);
}

/**
 * The open top-level page. Leaving Foundations, Structures or Styles closes its drill-in page, so
 * returning shows the landing page. The close waits for `settlePageAtom`, so the page that stays
 * on screen while the next one loads does not jump back to its landing page first. Links that
 * open a drill-in set it before switching pages.
 */
export const activePageAtom = atom(
  (get) => get(currentPageAtom),
  (get, set, page: string) => {
    const leaving = get(currentPageAtom);
    if (leaving === page) return;
    set(leftPagesAtom, [
      ...get(leftPagesAtom).filter((left) => left !== page && left !== leaving),
      leaving,
    ]);
    set(currentPageAtom, page);
  },
);

/** Call once the open page is on screen: closes the drill-ins of pages left on the way. */
export const settlePageAtom = atom(null, (get, set) => {
  const left = get(leftPagesAtom);
  if (!left.length) return;
  const current = get(currentPageAtom);
  for (const page of left) if (page !== current) closeDrillIn(set, page);
  set(leftPagesAtom, []);
});

/**
 * Which view each page shows: its landing page or a drill-in. A change looks like a page change,
 * so the page fades. Structures and Components use one key for every drill-in, so moving between
 * items inside the editor does not fade the whole view.
 */
export const pageViewKeysAtom = atom((get): Record<string, string> => {
  const foundation =
    get(subPanelTabSelectionAtom)[SECTIONS_SUBPANEL_TABS_STATE_KEY] ?? "colors";
  return {
    foundations: get(foundationDetailOpenAtom) ? foundation : "",
    structures: get(structureDetailOpenAtom) ? "detail" : "",
    components: get(componentDetailOpenAtom) ? "detail" : "",
    styles: get(selectedStyleTypeAtom) ?? "",
  };
});

/** Sidebar navigation: choosing the page already open returns to its landing page. */
export const sidebarNavigateAtom = atom(null, (get, set, page: string) => {
  if (get(currentPageAtom) === page) closeDrillIn(set, page);
  else set(activePageAtom, page);
});
export const sidebarCollapsedAtom = atom(false);
export const changelogCollapsedAtom = atom(true);

export const SUB_PANEL_DEFAULT_WIDTH = 380;
/** Minimum width for the sub panel and for the main content beside it. */
export const SUB_PANEL_MIN_WIDTH = 300;
export const subPanelWidthAtom = atom(SUB_PANEL_DEFAULT_WIDTH);
