// Copyright 2026 Adobe. All rights reserved.
// Shapes of the generated files written by scripts/build-site-data.mjs.

export type ColorScheme = "light" | "dark";

export type TokenTier =
  | "palette"
  | "semantic"
  | "alias"
  | "layout"
  | "typography"
  | "icons"
  | "component";
export type TokenKind =
  | "color"
  | "dimension"
  | "number"
  | "typography"
  | "shadow";
export type TokenJob =
  | "color"
  | "typography"
  | "space"
  | "shape"
  | "shadow"
  | "opacity";
export type TokenMode = "light" | "dark" | "desktop" | "mobile" | "any";

export interface ShadowLayer {
  x: string;
  y: string;
  blur: string;
  spread: string;
  color: string;
  hex?: string;
  colorToken?: string;
}

export interface TypeStyleProp {
  value: string;
  token?: string;
}

export interface TypeStyleValue {
  fontFamily: TypeStyleProp;
  fontSize: TypeStyleProp;
  fontWeight: TypeStyleProp;
  letterSpacing: TypeStyleProp;
  lineHeight: TypeStyleProp;
}

export interface ModeValue {
  value: string;
  hex?: string;
  // Alias steps after the token itself, ending at the token that holds the value.
  chain: string[];
  shadow?: ShadowLayer[];
  typeStyle?: TypeStyleValue;
}

export interface TokenEntry {
  name: string;
  tier: TokenTier;
  kind: TokenKind;
  job: TokenJob;
  modes: Partial<Record<TokenMode, ModeValue>>;
  component?: string;
  private?: boolean;
  swcVar?: boolean;
  description?: string;
  deprecated?: { note?: string; renamed?: string };
  // The token's own schema type upstream (color-set, alias, dimension, …).
  type?: string;
  // The wireframe color value, kept apart from the theme modes.
  wireframe?: ModeValue;
}

export interface TokenTypeInfo {
  type: string;
  title?: string;
  description?: string;
  file: string;
}

export interface TokenTerm {
  label: string;
  description: string;
  category:
    | "role"
    | "family"
    | "object"
    | "property"
    | "state"
    | "size"
    | "structure"
    | "concept";
  source: string;
}

export type TokenTerms = Record<string, TokenTerm>;

export interface TokenUse {
  component: string;
  part?: string;
  context: string;
  property: string;
  options?: Record<string, string | boolean>;
}

export type UsageIndex = Record<
  string,
  { usedBy: TokenUse[]; referencedBy: string[] }
>;

export interface OptionSpec {
  type?: string;
  default?: string | boolean | number;
  description?: string;
  values?: { value: string | number; description?: string }[];
}

export interface Constraint {
  when: Record<string, string | string[] | boolean>;
  require: Record<string, unknown>;
  severity: string;
  description: string;
}

export interface ComponentInfo {
  name: string;
  displayName: string;
  description: string;
  category: string;
  documentationUrl?: string;
  options: Record<string, OptionSpec>;
  states: string[];
  anatomy: { name: string; description: string; presentIn?: string[] }[];
  hasVisual: boolean;
  bindingCount?: number;
  accessibility?: {
    role?: string;
    intents?: string[];
    focusable?: boolean;
    keyboardIntents?: string[];
    wcag?: { criterion: string; level: string; title: string }[];
  };
  implementations?: {
    platform: string;
    package?: string;
    importPath?: string;
    componentName?: string;
  }[];
  constraints?: Constraint[];
  guidelines?: { type: string; content: unknown }[];
  lifecycle?: { deprecatedIn?: string; deprecatedComment?: string };
  subcomponent?: boolean;
  slots?: {
    name: string;
    description?: string;
    acceptedComponents?: string[];
  }[];
  usedIn?: string[];
  notVisual?: string[];
  sizeScale?: Record<string, number>;
  optionDefaults?: Record<string, string | boolean | number>;
  variants?: string[];
}

export interface DataStats {
  tokens: number;
  live: number;
  deprecated: number;
  renamed: number;
  components: number;
  liveComponents: number;
  archived: number;
  drawn: number;
  relationships: number;
  searchDocs: number;
  tokensVersion: string;
  registryFiles: number;
  registryTerms: number;
  drawingUnit: number;
  specRules: number;
  specChapters: number;
  specSchemas: number;
  guides: number;
}

// Long-form and reference data built by scripts/site-docs.mjs.

export interface LongformPage {
  slug: string;
  title: string;
  source: string;
  html: string;
  headings: { id: string; depth: number; text: string }[];
}

export interface Guide extends LongformPage {
  kind: "Scenario" | "Concepts" | "Decisions" | string;
  date: string | null;
  description: string;
  minutes: number;
}

export interface SpecChapter {
  slug: string;
  title: string;
  source: string;
  headings: { id: string; depth: number; text: string }[];
  summary: string;
  rules: string[];
}

export interface SpecChapterBody {
  slug: string;
  html: string;
}

export interface SpecRule {
  id: string;
  name: string;
  severity: "error" | "warning" | string;
  category: string;
  assert: string;
  chapter?: string;
  anchor?: string;
  introducedIn?: string;
}

export interface SpecSchema {
  file: string;
  kind: "schema" | "token-type" | "value-type";
  id: string;
  title?: string;
  description?: string;
}

export interface SpecIndex {
  version: string;
  overview: SpecChapter;
  groups: { title: string; chapters: SpecChapter[] }[];
  rules: SpecRule[];
  schemas: SpecSchema[];
}

export interface VocabularyTerm {
  id: string;
  label?: string;
  description?: string;
  definition?: string;
  aliases?: string[];
  counts?: { components: number; tokens: number };
}

export interface VocabularyFile {
  file: string;
  description: string;
  values: VocabularyTerm[];
}

export interface PackageEntry {
  path: string;
  name: string;
  group: "package" | "web" | "internal" | "area" | "content";
  summary: string;
  kind: string;
  audience: "consumer" | "maintainer" | "demo" | string;
  lifecycle: "active" | "incubating" | "deprecated" | string;
  published: boolean;
  install?: string;
  channel: "npm" | "Homebrew" | "design-data plugin" | "Repository";
  links: { label: string; href: string }[];
}

export interface PlatformFigures {
  asOf: {
    foundationPin: string;
    sourceRef: string;
    sourceRefDetail: string | null;
  };
  deprecatedReliance: {
    deprecatedOnly: number;
    listed: number;
    noReplacement: number;
    notDeprecatedOnly: number;
    replacementDeprecated: number;
    sameValueRename: number;
    unresolved: number;
    valueChanging: number;
  } | null;
  recipeGaps: number;
  recordsUnstable: boolean;
  shipped: {
    live: number;
    notShipped: number;
    overridden: number;
    platformOnly: number;
    share: number;
    unchanged: number;
  };
  stale: boolean;
  used: "not measured" | { liveRecords: number; share: number };
  valueDifferences: { names: number; unstableNames: number };
  wireframeApplied: number;
}

export interface PlatformGroup {
  computed: boolean;
  intersection: number;
  intersectionShare: number;
  members: string[];
  missing: string[];
  staleMembers: string[];
  union: number;
  unionShare: number;
}

export interface PlatformSnapshot {
  asOf: {
    cliVersion: string;
    datasetVersion: string;
    date: string;
    liveNonWireframeFoundationRecords: number;
    repoSha: string;
  };
  liveFoundationRecords: number;
  pairwise: {
    pairs: {
      a: string;
      b: string;
      both: number;
      jaccard: number;
      union: number;
    }[];
    sharedByAll: number;
    sharedByNone: number;
  };
  platformLevel: Record<string, PlatformGroup>;
  platforms: Record<string, PlatformFigures>;
  schemaVersion?: number;
  snapshot?: string;
  figma?: Record<string, unknown>;
}

export interface ReleaseHistory {
  stats: {
    total: number;
    byType: Record<"legacy" | "stable" | "beta" | "snapshot", number>;
    snapshotFeatures: number;
    dateRange: { earliest: string; latest: string };
  };
  releases: {
    date: string;
    type: "legacy" | "stable" | "beta" | "snapshot";
    version: string;
    tag: string;
    feature?: string;
  }[];
  features: { feature: string; count: number; first?: string; last?: string }[];
}

// Upstream behavior contract (packages/design-data/behaviors/*.json), minus $schema.
export interface Behavior {
  component: string;
  extends?: string[];
  state?: string[];
  value?: string;
  facets?: Record<
    string,
    { from: string | string[]; values: Record<string, unknown>; order?: string }
  >;
  parts?: Record<
    string,
    { role?: string; focus?: string; press?: string; handles?: string[] }
  >;
  transitions?: { on: string; guard?: unknown; do?: unknown; emit?: string }[];
  semantics?: Record<string, unknown>;
  wcag?: unknown;
  [key: string]: unknown;
}
