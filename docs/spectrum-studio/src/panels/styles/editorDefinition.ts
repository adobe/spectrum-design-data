// Copyright 2026 Adobe. All rights reserved.
import type { EditorDefinition } from "../design/editorContract";

/** Gaps name their `docs/known-debt.md` item; close the item when the region matches Structures. */
export const stylesEditorDefinition: EditorDefinition = {
  key: "styles",
  label: "Styles",
  feature: "src/features/styles",
  ui: ["src/views/styles", "src/panels/styles"],
  regions: {
    list: { status: "domain", component: "StylesPanel" },
    metadata: { status: "shared", component: "DesignMetadataPanel" },
    layers: { status: "gap", debt: "DEBT-057", note: "No layers tree." },
    canvas: {
      status: "gap",
      debt: "DEBT-057",
      note: "Preview only; no selection or pan/zoom.",
    },
    properties: { status: "shared", component: "DesignProperties" },
    appearance: { status: "domain", component: "StyleAppearanceFields" },
    rules: {
      status: "gap",
      debt: "DEBT-057",
      note: "No rule dialog or generated-token preview.",
    },
    issues: {
      status: "gap",
      debt: "DEBT-057",
      note: "Shows bare error text, not InlineAlerts.",
    },
    empty: {
      status: "gap",
      debt: "DEBT-057",
      note: "Plain text, not an illustrated empty state.",
    },
    permutations: {
      status: "gap",
      debt: "DEBT-057",
      note: "Reuses the editor; no Permutations view of its own.",
    },
  },
};
