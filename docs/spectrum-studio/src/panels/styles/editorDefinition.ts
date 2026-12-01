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
    layers: {
      status: "not-applicable",
      reason: "A Style has no child elements to list.",
    },
    canvas: { status: "domain", component: "StyleDesignView" },
    properties: { status: "shared", component: "DesignProperties" },
    appearance: { status: "domain", component: "StyleAppearanceFields" },
    rules: { status: "domain", component: "StyleRuleDialog" },
    issues: { status: "shared", component: "EditorIssues" },
    empty: { status: "shared", component: "EditorEmptyState" },
    permutations: { status: "domain", component: "StyleDesignView" },
  },
};
