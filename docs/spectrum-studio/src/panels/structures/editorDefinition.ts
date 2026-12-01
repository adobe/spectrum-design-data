// Copyright 2026 Adobe. All rights reserved.
import type { EditorDefinition } from "../design/editorContract";

/** Structures is the reference editor for the `editor-experience` standard. */
export const structuresEditorDefinition: EditorDefinition = {
  key: "structures",
  label: "Structures",
  feature: "src/features/structures",
  ui: ["src/views/structures", "src/panels/structures"],
  regions: {
    list: { status: "domain", component: "StructuresPanel" },
    metadata: { status: "shared", component: "DesignMetadataPanel" },
    layers: { status: "domain", component: "StructureLayers" },
    canvas: { status: "domain", component: "StructurePreview" },
    properties: { status: "shared", component: "DesignProperties" },
    appearance: { status: "shared", component: "AppearanceControls" },
    rules: { status: "domain", component: "StructureRuleDialog" },
    issues: { status: "shared", component: "EditorIssues" },
    empty: { status: "shared", component: "EditorEmptyState" },
    permutations: { status: "domain", component: "StructurePermutationsView" },
  },
};
