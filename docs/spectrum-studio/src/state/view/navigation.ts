// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import {
  foundationDetailOpenAtom,
  selectedStyleTypeAtom,
  structureDetailOpenAtom,
  componentDetailOpenAtom,
} from "./authoringPages";

const currentPageAtom = atom("home");

/**
 * The open top-level page. Leaving Foundations, Structures or Styles closes its drill-in page, so
 * returning shows the landing page. Links that open a drill-in set it before switching pages.
 */
export const activePageAtom = atom(
  (get) => get(currentPageAtom),
  (get, set, page: string) => {
    const leaving = get(currentPageAtom);
    if (leaving === page) return;
    if (leaving === "foundations") set(foundationDetailOpenAtom, false);
    if (leaving === "structures") set(structureDetailOpenAtom, false);
    if (leaving === "components") set(componentDetailOpenAtom, false);
    if (leaving === "styles") set(selectedStyleTypeAtom, null);
    set(currentPageAtom, page);
  },
);
export const sidebarCollapsedAtom = atom(false);
export const changelogCollapsedAtom = atom(true);

export const SUB_PANEL_DEFAULT_WIDTH = 380;
/** Minimum width for the sub panel and for the main content beside it. */
export const SUB_PANEL_MIN_WIDTH = 300;
export const subPanelWidthAtom = atom(SUB_PANEL_DEFAULT_WIDTH);
