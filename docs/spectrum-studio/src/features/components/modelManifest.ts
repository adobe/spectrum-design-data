// Copyright 2026 Adobe. All rights reserved.
// One description of the component model (docs/component-model.md, section 11).
// tests/component-model-manifest.ts keeps this file, the code and the
// decision tables in agreement. Change the model with the
// `component-model-change` skill.

export type ConceptStatus = "built" | "planned";

export interface ModelConcept {
  /** Term used in docs/component-model.md, section 3. */
  name: string;
  status: ConceptStatus;
  /** Folder or file that owns the concept. Only it writes the concept. */
  owner: string;
  /** Decisions that define the concept. */
  decisions: string[];
}

export interface ModelInvariant {
  id: string;
  text: string;
  decisions: string[];
  /** Check ids that enforce it, or "planned" until a phase adds one. */
  enforcedBy: string[] | "planned";
}

export interface OutsideWriter {
  file: string;
  reason: string;
}

export const COMPONENTS_SCHEMA_VERSION = 2;

/** Stored fields of one component record, in `model.ts` ComponentRecord. */
export const COMPONENT_RECORD_FIELDS = {
  required: ["id", "declaration", "identities", "optionOrder", "assignments"],
  optional: ["visual", "catalogId", "editor"],
} as const;

export const MODEL_CONCEPTS: ModelConcept[] = [
  {
    name: "Component",
    status: "built",
    owner: "src/features/components",
    decisions: ["D10", "D18"],
  },
  {
    name: "Property",
    status: "built",
    owner: "src/features/components",
    decisions: ["D1", "D16"],
  },
  {
    name: "Difference",
    status: "built",
    owner: "src/features/components",
    decisions: ["D1", "D4"],
  },
  {
    name: "Structure",
    status: "built",
    owner: "src/features/structures",
    decisions: ["D7", "D15"],
  },
  {
    name: "Style",
    status: "built",
    owner: "src/features/styles",
    decisions: ["D21"],
  },
  {
    name: "Rule",
    status: "built",
    owner: "src/features/logic",
    decisions: ["D22", "D23"],
  },
  {
    name: "Layer",
    status: "built",
    owner: "src/features/components",
    decisions: ["D12", "E9"],
  },
  {
    name: "Structure setting",
    status: "built",
    owner: "src/features/components",
    decisions: ["D6"],
  },
  {
    name: "Exception",
    status: "built",
    owner: "src/features/components",
    decisions: ["D2", "D25"],
  },
  {
    name: "Not allowed",
    status: "built",
    owner: "src/features/components",
    decisions: ["E8"],
  },
  {
    name: "Slot",
    status: "planned",
    owner: "src/features/components",
    decisions: ["D13", "D14", "D17"],
  },
  {
    name: "Role",
    status: "planned",
    owner: "src/features/structures",
    decisions: ["D7"],
  },
  {
    name: "Meaning",
    status: "planned",
    owner: "src/features/taxonomy",
    decisions: ["D8", "D20"],
  },
  {
    name: "Named condition",
    status: "planned",
    owner: "src/features/logic",
    decisions: ["D3", "D20"],
  },
  {
    name: "Rule adjustment",
    status: "planned",
    owner: "src/features/components",
    decisions: ["D5", "D9"],
  },
];

export const MODEL_INVARIANTS: ModelInvariant[] = [
  {
    id: "single-owner",
    text: "Only the owner, or a listed outside writer, writes component records.",
    decisions: [],
    enforcedBy: ["component-model-manifest"],
  },
  {
    id: "decision-trace",
    text: "Every decision tag in code and tests names a decision in docs/component-model.md.",
    decisions: [],
    enforcedBy: ["component-model-manifest"],
  },
  {
    id: "fields-declared",
    text: "Component records store only the fields listed in this manifest.",
    decisions: [],
    enforcedBy: ["component-model-manifest"],
  },
  {
    id: "preview-is-view-state",
    text: "Preview options, modes and zoom are never saved.",
    decisions: ["E6"],
    enforcedBy: ["component-visual-canvas"],
  },
  {
    id: "precedence",
    text: "Most specific match wins, then explicit priority.",
    decisions: ["D4"],
    enforcedBy: ["component-editor-model"],
  },
  {
    id: "exceptions-named",
    text: "Every exception has a name and a reason.",
    decisions: ["D2", "D25"],
    enforcedBy: ["component-editor-model"],
  },
];

/**
 * Files outside the owner that write the components document today. Each is a
 * cross-domain coordinator. New writers fail the check until listed here.
 */
export const OUTSIDE_COMPONENT_WRITERS: OutsideWriter[] = [
  {
    file: "src/features/edit-session/state.ts",
    reason: "Restores and saves whole authoring snapshots.",
  },
  {
    file: "src/features/changelog/removeDeprecations.ts",
    reason: "Applies a reviewed deprecation-removal plan across domains.",
  },
  {
    file: "src/features/logic/state.ts",
    reason: "Moves component targets when a generator rule replaces sizes.",
  },
];
