// Copyright 2026 Adobe. All rights reserved.
// Every i-button text in Quiet blueprint. Keep each body to 45 words or fewer, with at most one
// link, and cite where the words came from. `pnpm lint` checks both (scripts/check-explainers.mjs).
import type { SiteLocation } from "../location";

export interface Explainer {
  title: string;
  body: string;
  link?: { label: string; to: SiteLocation } | { label: string; href: string };
  source: string;
}

const AI = "docs/site/src/pages/ai.md";
const PA = "platforms/metrics/history.jsonl";
const SPEC = "packages/design-data-spec/spec/index.md";
const BEHAVIOR = "packages/design-data-spec/spec/behavior-contract.md";

export const EXPLAINERS = {
  // Shell and Overview
  "shell.dataSnapshot": {
    title: "Build provenance",
    body: "The site builds its indexes from the current monorepo. This record shows the commit and time used for this build.",
    source: "generated/provenance.json",
  },
  "overview.layers": {
    title: "Five layers",
    body: "Spectrum design data stacks from tokens (raw values) to components that bind them, a shared vocabulary that names everything, validation rules that keep it consistent, and guidelines that explain when to use it.",
    source: "docs/SPECTRUM-DESIGN-DATA-2026-REDESIGN.md",
  },
  "overview.ecosystem": {
    title: "Official Spectrum sites",
    body: "spectrum.adobe.com explains why and when to use a pattern. This site holds the exact data. React Spectrum and Spectrum Web Components ship that data as code.",
    source: "docs/SPECTRUM-DESIGN-DATA-2026-REDESIGN.md",
  },

  // Components
  "component.drawing": {
    title: "Reading the drawing",
    body: "Dashed lines mark the content box. Hatching marks the part you point at or pick. Click any token label or dimension to inspect its value.",
    source: "docs/site/app/drawings/ComponentPlan.tsx",
  },
  "component.options": {
    title: "Options",
    body: "The component’s API contract: each property, the values it accepts, and its default. Upstream marks none of them required. React Spectrum and Spectrum Web Components implement these options, sometimes under platform names.",
    link: {
      label: "Read the component format chapter",
      to: { scene: "spec", chapter: "component-format" },
    },
    source: "packages/design-data/components/*.json",
  },
  "component.anatomy": {
    title: "Anatomy",
    body: "The named parts a component is built from. Part names come from the shared anatomy vocabulary, so “label” or “handle” means the same thing in every component.",
    link: {
      label: "Browse anatomy terms",
      to: { scene: "vocab", file: "anatomy-terms" },
    },
    source: "packages/design-data/registry/anatomy-terms.json",
  },
  "component.slots": {
    title: "Slots",
    body: "Named places where another component can go, such as an icon inside a button. A slot lists which components it accepts.",
    source: "packages/design-data/components/*.json",
  },
  "component.spec": {
    title: "Tokens in this drawing",
    body: "Every measurement in the drawing is bound to a design token through a component–token relationship. Change the size, state, or scale to see which tokens apply.",
    link: {
      label: "Read the relationship format chapter",
      to: { scene: "spec", chapter: "relationship-format" },
    },
    source: "packages/design-data/relationships/*.json",
  },
  "component.wcag": {
    title: "Accessibility",
    body: "The role, keyboard behavior, and WCAG success criteria the component declares. Platforms map this vocabulary to ARIA, UIAccessibility, or Android accessibility.",
    link: {
      label: "Read the accessibility chapter",
      to: { scene: "spec", chapter: "accessibility" },
    },
    source: "packages/design-data-spec/spec/accessibility.md",
  },
  "component.guidelines": {
    title: "Guidelines",
    body: "Usage guidance imported from spectrum.adobe.com as typed document blocks. It can lag the public site.",
    source: AI,
  },
  "component.archived": {
    title: "Archived component",
    body: "Upstream marks this component deprecated. Its data stays for teams that still ship it, but new work should use the replacement it names.",
    link: {
      label: "Read the evolution chapter",
      to: { scene: "spec", chapter: "evolution" },
    },
    source: "packages/design-data/components/*.json",
  },
  "component.behavior": {
    title: "Behavior",
    body: "How the component reacts to people: its state flags, the conditions derived from them, what each interactive part does, and the accessibility state it exposes.",
    link: {
      label: "Read the behavior contract chapter",
      to: { scene: "spec", chapter: "behavior-contract" },
    },
    source: BEHAVIOR,
  },
  "component.behavior.facets": {
    title: "Facets",
    body: "A facet derives one named condition, such as checked or indeterminate, from the component’s raw state flags.",
    source: BEHAVIOR,
  },
  "component.behavior.guards": {
    title: "Transitions",
    body: "What happens when a part is activated: the guard says when the action is allowed, and the effect says which state changes and which event fires.",
    source: BEHAVIOR,
  },
  "component.behavior.parts": {
    title: "Interactive parts",
    body: "Each part’s accessibility role, whether it takes focus, and what pressing it does.",
    source: BEHAVIOR,
  },

  // Tokens
  "tokens.job": {
    title: "Design job",
    body: "Filters tokens by what you are styling (surfaces, text and icons, accents, borders, spacing, typography, or elevation) so you can browse by intent instead of memorizing names.",
    source: "docs/site/app/utils/tokenExplain.ts",
  },
  "tokens.scope": {
    title: "Scope",
    body: "UI-ready shows semantic and alias tokens that adapt automatically between light and dark themes. All (with palette) also includes raw internal palette swatches.",
    source: "docs/site/app/utils/tokens.ts",
  },
  "tokens.wireframe": {
    title: "Wireframe",
    body: "A third color mode for low-fidelity mockups and visual specs. Upstream keeps it at the web platform level, so it appears here as a value column, not a page theme.",
    source: PA,
  },
  "tokens.copyAs": {
    title: "Copy as",
    body: "--spectrum-* is the name the shadcn theme export and the S2 tokens viewer use. --swc-* is the property Spectrum Web Components reads. JSON copies the token’s values in every mode.",
    source: "docs/site/src/articles/using-spectrum-in-a-shadcn-app.md",
  },
  "tokens.usedBy": {
    title: "Used by",
    body: "Components that bind this token directly in a relationship, grouped by component and part.",
    source: "packages/design-data/relationships/*.json",
  },
  "tokens.throughAliases": {
    title: "Through aliases",
    body: "Components that reach this token indirectly, because they bind another token that aliases it. Changing this token changes them too.",
    source: "packages/design-data/relationships/*.json",
  },
  "tokens.contrast": {
    title: "Contrast",
    body: "WCAG 2.1 contrast ratio against the page background. Text needs at least 4.5:1, or 3:1 when large. Icons and control boundaries need 3:1.",
    link: {
      label: "Read WCAG 1.4.3",
      href: "https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html",
    },
    source: "WCAG 2.1",
  },
  "tokens.graph": {
    title: "Dependency graph",
    body: "The selected token in the middle, the tokens it resolves through on the left, and the tokens and components that depend on it on the right. Changing a token changes everything to its right.",
    source: "packages/design-data/tokens/*.tokens.json",
  },
  "tokens.scale": {
    title: "Scale",
    body: "Spectrum sizes everything for desktop or for mobile, where touch targets grow. Your choice holds across tokens, components, and sheets.",
    source: "packages/design-data/tokens/layout.tokens.json",
  },

  // Vocabulary
  "vocab.aliases": {
    title: "Aliases",
    body: "Other names people use for the same term. Search matches them, but write the ID in data and code.",
    source: "packages/design-data/registry/*.json",
  },
  "vocab.index": {
    title: "Vocabularies",
    body: "Controlled word lists that every token name, component option, and anatomy part must use. The 11 core lists match the live Registry pages. The others back tokens and behavior data.",
    link: {
      label: "Read the registry chapter",
      to: { scene: "spec", chapter: "registry" },
    },
    source: "packages/design-data-spec/spec/registry.md",
  },

  // Platforms
  "platforms.shipped": {
    title: "Shipped",
    body: "The share of foundation records a platform applies, out of all live, non-wireframe foundation records.",
    source: PA,
  },
  "platforms.used": {
    title: "Used",
    body: "The share of foundation records the platform’s component code actually references. It is measured only where noted and otherwise reads “not measured”.",
    source: PA,
  },
  "platforms.legacy": {
    title: "Legacy names still relied on",
    body: "Retired token names that have no live replacement under the same name and that the platform still lists. Lower is better. Zero means the platform is off retired names.",
    source: PA,
  },
  "platforms.caution": {
    title: "Caution",
    body: "A figure needs care when its foundation version differs from the other platforms, or when the tooling resolved some values differently on repeat runs.",
    source: PA,
  },
  "platforms.groups": {
    title: "Platform groups",
    body: "“At least one ships it” counts a record once if any member ships it. “All ship it” counts only records every member ships.",
    source: PA,
  },
  "platforms.ships": {
    title: "What each platform ships",
    body: "Each bar counts foundation records shipped with the same value, shipped with a changed value, or not shipped, plus records that exist only on that platform.",
    source: PA,
  },
  "platforms.unchanged": {
    title: "Shipped unchanged",
    body: "Records a platform ships with exactly the foundation’s value, as a share of all live foundation records.",
    source: PA,
  },
  "platforms.overridden": {
    title: "Overridden",
    body: "Records the platform ships with a value different from the foundation’s, through a typed override in its manifest.",
    link: {
      label: "Read the manifest chapter",
      to: { scene: "spec", chapter: "manifest" },
    },
    source: PA,
  },
  "platforms.platformOnly": {
    title: "Platform-only",
    body: "Records that exist only on that platform and have no foundation counterpart.",
    source: PA,
  },
  "platforms.overlap": {
    title: "Overlap score",
    body: "For each pair of platforms, the records both ship divided by the records either ships. 1.00 means identical. 0.00 means nothing in common.",
    source: PA,
  },
  "platforms.reasons": {
    title: "Why the names are still in use",
    body: "Each retired name falls into one reason: its replacement has a different value, it was renamed with the same value, it has no replacement, its replacement is also retired, or the replacement was not found.",
    source: PA,
  },
  "platforms.figma": {
    title: "Figma alignment",
    body: "Report only, not a gate. It compares the design intent in each official Figma file with design data, and describes what the files hold, not what a platform ships.",
    source: PA,
  },
  "platforms.freshness": {
    title: "How fresh the data is",
    body: "The source each platform’s figures came from, and how old it was on the snapshot date. Foundation version is the Spectrum foundation the platform’s data was built from.",
    source: PA,
  },
  "platforms.releaseKinds": {
    title: "Release kinds",
    body: "Stable releases are published versions. Beta releases are prereleases of a coming major. Snapshot releases are short-lived builds for one feature branch. Legacy releases use the older v-prefixed tags.",
    source: "docs/release-timeline/public/data/releases.json",
  },

  // Guides and tools
  "tools.consumer": {
    title: "Packages to use",
    body: "Only active packages meant for people who consume Spectrum data. Maintainer tools, demos, and deprecated packages sit in Left off this list.",
    source: ".ai/inventory.json",
  },
  "tools.incubating": {
    title: "Incubating",
    body: "Usable but still changing. Expect breaking changes until the package is marked active.",
    source: ".ai/inventory.json",
  },
  "tools.homebrew": {
    title: "Why Homebrew",
    body: "The design-data CLI and terminal UI are Rust binaries. There’s no npm wrapper for either, so Homebrew is the supported install on macOS.",
    link: {
      label: "Read the platform configuration guide",
      to: {
        scene: "guides",
        guide: "configuring-design-data-for-your-platform",
      },
    },
    source:
      "docs/site/src/articles/configuring-design-data-for-your-platform.md",
  },
  "guides.kinds": {
    title: "Guide kinds",
    body: "Scenarios walk through an adoption path end to end. Concepts explain how something works. Decisions record why the design data is shaped the way it is.",
    source: "docs/site/src/articles/",
  },

  // AI setup
  "ai.plugin": {
    title: "Plugin",
    body: "Installs the MCP server, at a pinned version, and a skill that teaches the agent when and how to use it. There is no MCP config to edit.",
    source: AI,
  },
  "ai.mcp": {
    title: "MCP server only",
    body: "Adds @adobe/design-data-mcp to your tool’s MCP config. Best for always-available access, agent pipelines, and clients without plugins.",
    source: AI,
  },
  "ai.skill": {
    title: "Skill only",
    body: "Copies the design-data skill and its embedded snapshot into your project with npx skills add. It answers offline, with no server, but has no tools.",
    source: AI,
  },
  "ai.contextCost": {
    title: "Context cost",
    body: "How much of the agent’s context the install uses every session. An MCP server may load all its tool definitions. A skill costs only its description until it is used.",
    source: AI,
  },
  "ai.readOnly": {
    title: "Read-only tools",
    body: "These tools only look things up. Validating, diffing, and authoring custom datasets are handled by design-data-agent (@adobe/design-data-agent-mcp).",
    link: {
      label: "See design-data-agent on npm",
      href: "https://www.npmjs.com/package/@adobe/design-data-agent-mcp",
    },
    source: AI,
  },
  "ai.dataVersion": {
    title: "Data version",
    body: "The data is the @adobe/spectrum-design-data snapshot embedded in the installed release. Ask for the primer and read provenance.designDataVersion. It updates when you install a newer release.",
    source: AI,
  },
  "ai.llms": {
    title: "llms.txt",
    body: "A plain-text map of the repository for language models: the project layout, design tokens, component schemas, and common tasks.",
    source: AI,
  },

  // Specification
  "spec.draft": {
    title: "Draft specification",
    body: "Version 1.0.0-draft. Chapters and rules can still change before 1.0.0. Validators report problems by stable rule IDs such as SPEC-001.",
    source: SPEC,
  },
  "spec.levels": {
    title: "Rule levels",
    body: "In capitals, MUST and MUST NOT are requirements, SHOULD is a strong default you document when you skip it, and MAY is optional. Each catalog rule also has a severity: error or warning.",
    link: {
      label: "Read RFC 2119",
      href: "https://www.rfc-editor.org/rfc/rfc2119",
    },
    source: SPEC,
  },
  "spec.layers": {
    title: "Validation layers",
    body: "Layer 1 checks each file’s shape against its JSON Schema. Layer 2 runs the SPEC rules. Layer 3 is conformance fixtures with expected diagnostics for people who build validators.",
    source: SPEC,
  },
  "spec.schemaId": {
    title: "Schema $id",
    body: "Each schema’s $id is a stable URL that data files name in $schema. Draft schemas live under /schemas/v0/, so a future v1 can sit beside them.",
    source: SPEC,
  },
} as const satisfies Record<string, Explainer>;

export type StaticExplainerId = keyof typeof EXPLAINERS;
