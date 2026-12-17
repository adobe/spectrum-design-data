// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";

export { componentDetailOpenAtom } from "../../state/view/authoringPages";
/** Preview-only text, states and icon. An empty label shows the component's name. */
export const componentPreviewContentAtom = atom<{
  label: string;
  states: string[];
  icon?: string;
}>({
  label: "",
  states: [],
});
