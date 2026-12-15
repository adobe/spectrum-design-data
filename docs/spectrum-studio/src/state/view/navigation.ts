// Copyright 2026 Adobe. All rights reserved.
import { atom, type Setter } from "jotai";
import {
  foundationDetailOpenAtom,
  selectedStyleTypeAtom,
  structureDetailOpenAtom,
  componentDetailOpenAtom,
} from "./authoringPages";

const currentPageAtom = atom("home");

function closeDrillIn(set: Setter, page: string) {
  if (page === "foundations") set(foundationDetailOpenAtom, false);
  if (page === "structures") set(structureDetailOpenAtom, false);
  if (page === "components") set(componentDetailOpenAtom, false);
  if (page === "styles") set(selectedStyleTypeAtom, null);
}

/**
 * The open top-level page. Leaving Foundations, Structures or Styles closes its drill-in page, so
 * returning shows the landing page. Links that open a drill-in set it before switching pages.
 */
export const activePageAtom = atom(
  (get) => get(currentPageAtom),
  (get, set, page: string) => {
    const leaving = get(currentPageAtom);
    if (leaving === page) return;
    closeDrillIn(set, leaving);
    set(currentPageAtom, page);
  },
);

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
