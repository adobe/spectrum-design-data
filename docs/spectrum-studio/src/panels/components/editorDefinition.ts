// Copyright 2026 Adobe. All rights reserved.
import type { EditorDefinition } from "../design/editorContract";

export const componentsEditorDefinition: EditorDefinition = {
  key: "components",
  label: "Components",
  feature: "src/features/components",
  ui: ["src/views/components", "src/panels/components"],
  regions: {
    list: { status: "shared", component: "AuthoringCards" },
    metadata: { status: "shared", component: "DesignMetadataPanel" },
    layers: { status: "domain", component: "ComponentEditor" },
    canvas: { status: "domain", component: "ComponentEditor" },
    properties: { status: "shared", component: "DesignProperties" },
    appearance: { status: "domain", component: "ComponentEditor" },
    rules: {
      status: "not-applicable",
      reason:
        "This slice binds existing Structure and Style rules; it does not author component behavior rules.",
    },
    issues: { status: "shared", component: "EditorIssues" },
    empty: { status: "shared", component: "EditorEmptyState" },
    permutations: { status: "domain", component: "ComponentEditor" },
  },
};
