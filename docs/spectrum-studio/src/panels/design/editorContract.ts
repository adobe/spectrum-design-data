// Copyright 2026 Adobe. All rights reserved.
import type { EditorPreviewKind } from "../../features/edit-session/editorPreviewKinds";

/**
 * The regions every Objects editor provides. Structures is the reference.
 * See `.agents/skills/editor-experience/references/contract.md`.
 */
export const EDITOR_REGIONS = [
  "list",
  "metadata",
  "layers",
  "canvas",
  "properties",
  "appearance",
  "rules",
  "issues",
  "empty",
  "permutations",
] as const;
export type EditorRegion = (typeof EDITOR_REGIONS)[number];

/** How an editor implements one region. A gap names its `docs/known-debt.md` item. */
export type RegionImplementation =
  | { status: "shared"; component: string }
  | { status: "domain"; component: string; shareWith?: string }
  | { status: "gap"; debt: string; note: string }
  | { status: "not-applicable"; reason: string };

export type { EditScope } from "../../features/edit-session/editScope";

export interface EditorDefinition {
  /** Also the preview worker kind. */
  key: EditorPreviewKind;
  label: string;
  /** Feature directory that owns persisted data and commands. */
  feature: string;
  /** UI directories that render this editor. */
  ui: readonly string[];
  regions: Record<EditorRegion, RegionImplementation>;
}

const DEBT_ID = /^DEBT-\d{3}$/;

/** Plain-language problems with a definition's shape. Empty when it is complete. */
export function editorDefinitionIssues(definition: EditorDefinition): string[] {
  const issues: string[] = [];
  if (!definition.label.trim()) issues.push("The editor needs a label.");
  if (!definition.feature.startsWith("src/features/"))
    issues.push("The feature directory must be under src/features/.");
  if (!definition.ui.length) issues.push("The editor needs a UI directory.");
  for (const region of EDITOR_REGIONS) {
    const value = definition.regions[region];
    if (!value) {
      issues.push(`The "${region}" region is not declared.`);
      continue;
    }
    if (
      (value.status === "shared" || value.status === "domain") &&
      !value.component.trim()
    )
      issues.push(`The "${region}" region needs a component name.`);
    if (value.status === "gap" && !DEBT_ID.test(value.debt))
      issues.push(`The "${region}" gap must name a DEBT-### item.`);
    if (value.status === "not-applicable" && !value.reason.trim())
      issues.push(`The "${region}" region needs a reason it does not apply.`);
  }
  for (const region of Object.keys(definition.regions))
    if (!(EDITOR_REGIONS as readonly string[]).includes(region))
      issues.push(`"${region}" is not an editor region.`);
  return issues;
}
