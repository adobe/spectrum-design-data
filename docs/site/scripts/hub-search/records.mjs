// Copyright 2026 Adobe. All rights reserved.
// Algolia-compatible Hub search record normalization and top-level route specs.
import { CANONICAL_BASE_PATH, CANONICAL_SITE_ORIGIN } from "../site-config.mjs";

const MAX_TITLE_LENGTH = 80;
const MAX_CONTENT_LENGTH = 8000;

const HTML_ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&mdash;": "—",
  "&ndash;": "–",
  "&rsquo;": "’",
  "&lsquo;": "‘",
  "&rdquo;": "”",
  "&ldquo;": "“",
};

function decodeEntities(text) {
  return text
    .replace(
      /&(?:amp|lt|gt|quot|apos|nbsp|mdash|ndash|rsquo|lsquo|rdquo|ldquo|#39);/g,
      (m) => HTML_ENTITIES[m] ?? m,
    )
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    );
}

export function stripHtml(text) {
  return decodeEntities(String(text ?? "").replace(/<[^>]+>/g, " "));
}

export function collapseWhitespace(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripMarkdown(text) {
  return String(text ?? "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .trim();
}

function formatTitle(raw) {
  const clean = collapseWhitespace(stripHtml(raw));
  if (clean.length <= MAX_TITLE_LENGTH) return clean;
  return clean
    .slice(0, MAX_TITLE_LENGTH)
    .replace(/\s*›\s*$/, "")
    .trimEnd();
}

function formatContent(parts) {
  const joined = parts
    .filter((p) => p !== undefined && p !== null && String(p).trim() !== "")
    .map((p) => collapseWhitespace(stripHtml(p)))
    .filter(Boolean)
    .join(" ");
  if (joined.length <= MAX_CONTENT_LENGTH) return joined;
  return joined.slice(0, MAX_CONTENT_LENGTH).trimEnd();
}

function buildTags(typeLabel, extras = []) {
  const out = [typeLabel];
  const seen = new Set([typeLabel.toLowerCase()]);
  for (const raw of extras) {
    const value = collapseWhitespace(String(raw ?? ""));
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

function buildHierarchy(lvl1, lvl2) {
  const hierarchy = { lvl0: "Spectrum Design Data", lvl1 };
  if (lvl2 && lvl2 !== lvl1) hierarchy.lvl2 = lvl2;
  return hierarchy;
}

export function makeRecord(position, lastModified, spec) {
  const siteRelativePath = spec.path.startsWith("/")
    ? spec.path
    : `/${spec.path}`;
  return {
    objectID: `sdd:${siteRelativePath}`,
    url: `${CANONICAL_SITE_ORIGIN}${siteRelativePath}`,
    path: `${CANONICAL_BASE_PATH}${siteRelativePath}`,
    external: true,
    title: formatTitle(spec.title),
    implementation: "Design data",
    platform: "",
    tags: buildTags(spec.typeTag, spec.keywords),
    hierarchy: buildHierarchy(spec.lvl1, spec.lvl2),
    content: formatContent(spec.content),
    description: collapseWhitespace(stripHtml(spec.description ?? "")),
    pageTitle: collapseWhitespace(stripHtml(spec.pageTitle ?? spec.title)),
    section: "design-data",
    level: spec.level,
    position,
    lastModified,
  };
}

export function parseAiClients(markdown) {
  const lines = String(markdown ?? "").split("\n");
  const start = lines.findIndex((line) =>
    /^\|\s*Tool\s*\|\s*Config location\s*\|/.test(line),
  );
  if (start < 0) return [];
  const clients = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith("|")) break;
    const [tool = "", where = ""] = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    const name = stripMarkdown(tool).replace(/\s*\(desktop\)$/, "");
    if (!name) continue;
    const id = name
      .toLowerCase()
      .replace(/[^a-z]+/g, "-")
      .replace(/^-|-$/g, "");
    const command = /run `([^`]+)`/.exec(where)?.[1];
    const location = stripMarkdown(
      where
        .replace(/,? or run `[^`]+`/, "")
        .replace(/\s*\(note the root key[^)]*\)/, ""),
    );
    clients.push({ id, name, location, command });
  }
  return clients;
}

export function buildTopLevelSpecs({
  liveComponents,
  liveTokens,
  docs,
  tokensVersion,
}) {
  const spec = docs["spec.json"];
  const vocab = docs["vocabulary.json"];
  const guides = docs["guides.json"];
  const releases = docs["releases.json"];
  const packages = docs["packages.json"] ?? [];
  const termCount = vocab.reduce((n, f) => n + f.values.length, 0);
  const chapterCount = spec.groups.reduce((n, g) => n + g.chapters.length, 0);

  return [
    {
      path: "/",
      title: "Spectrum Design Data › Overview",
      pageTitle: "Spectrum Design Data",
      typeTag: "Overview",
      lvl1: "Overview",
      level: 2,
      keywords: ["tokens", "components", "specification", "vocabulary", "mcp"],
      description:
        "Machine-readable source behind Spectrum 2: design tokens, component declarations, controlled vocabulary, Design Data Specification, and platform alignment.",
      content: [
        "Spectrum Design Data is the machine-readable source behind Spectrum 2.",
        `${liveTokens.length} active design tokens (Spectrum tokens ${tokensVersion}), ${liveComponents.length} live component declarations, ${vocab.length} controlled vocabulary files (${termCount} terms), ${chapterCount} specification chapters, ${spec.rules.length} normative rules, and ${guides.length} guides.`,
      ],
    },
    {
      path: "/components/",
      title: "Components › Spectrum Design Data",
      pageTitle: "Components",
      typeTag: "Component spec",
      lvl1: "Components",
      level: 2,
      keywords: ["anatomy", "options", "states", "accessibility", "schemas"],
      description: `Machine-readable declarations for ${liveComponents.length} Spectrum 2 components: options, states, anatomy, slots, accessibility, and token bindings.`,
      content: [
        `Browse ${liveComponents.length} live Spectrum 2 component declarations with interactive drawings, options, states, anatomy parts, accessibility roles, WCAG criteria, and token bindings.`,
        liveComponents.map((c) => c.displayName).join(", "),
      ],
    },
    {
      path: "/tokens/",
      title: "Tokens › Spectrum Design Data",
      pageTitle: "Tokens",
      typeTag: "Tokens",
      lvl1: "Tokens",
      level: 2,
      keywords: [
        "design tokens",
        "color",
        "spacing",
        "typography",
        "cascade",
        tokensVersion,
      ],
      description: `${liveTokens.length} active Spectrum 2 design tokens resolved across light, dark, desktop, and mobile modes (v${tokensVersion}).`,
      content: [
        `Explore ${liveTokens.length} active Spectrum 2 design tokens at version ${tokensVersion}. Filter by tier, kind, job, or component; inspect alias chains, hex values, and dependent components.`,
      ],
    },
    {
      path: "/tokens/ramps/",
      title: "Tokens › Color ramps",
      pageTitle: "Color ramps",
      typeTag: "Tokens",
      lvl1: "Tokens",
      lvl2: "Color ramps",
      level: 2,
      keywords: ["color", "palette", "scales", "light", "dark", "hex"],
      description:
        "Spectrum 2 color palette ramps across light and dark color schemes.",
      content: [
        "Inspect Spectrum 2 color palette ramps, semantic color families, and light/dark values side by side.",
      ],
    },
    {
      path: "/tokens/scale/",
      title: "Tokens › Sizes to scale",
      pageTitle: "Sizes to scale",
      typeTag: "Tokens",
      lvl1: "Tokens",
      lvl2: "Sizes to scale",
      level: 2,
      keywords: [
        "spacing",
        "dimension",
        "desktop",
        "mobile",
        "heights",
        "radius",
      ],
      description:
        "Spectrum 2 spacing, height, corner radius, and layout dimension tokens drawn to scale across desktop and mobile.",
      content: [
        "Compare Spectrum 2 dimension tokens, spacing steps, component heights, border widths, and corner radii across desktop and mobile scale modes.",
      ],
    },
    {
      path: "/tokens/type/",
      title: "Tokens › Typography",
      pageTitle: "Typography",
      typeTag: "Tokens",
      lvl1: "Tokens",
      lvl2: "Typography",
      level: 2,
      keywords: [
        "font-size",
        "font-weight",
        "line-height",
        "letter-spacing",
        "type scale",
      ],
      description:
        "Spectrum 2 typography tokens: composite type styles, font sizes, weights, line heights, and families across desktop and mobile.",
      content: [
        "Browse Spectrum 2 typography tokens, composite type styles, font sizes, font weights, line heights, and letter spacing across desktop and mobile scales.",
      ],
    },
    {
      path: "/tokens/graph/",
      title: "Tokens › Token dependency graph",
      pageTitle: "Token dependency graph",
      typeTag: "Tokens",
      lvl1: "Tokens",
      lvl2: "Token dependency graph",
      level: 2,
      keywords: ["aliases", "cascade", "dependencies", "visualizer", "graph"],
      description:
        "Interactive alias and dependency graph showing how Spectrum 2 palette, semantic, alias, and component tokens connect.",
      content: [
        "Trace Spectrum 2 token alias chains and reverse dependencies from foundation palette tokens through semantic aliases to component bindings.",
      ],
    },
    {
      path: "/registry/",
      title: "Vocabulary › Spectrum Design Data",
      pageTitle: "Vocabulary",
      typeTag: "Vocabulary",
      lvl1: "Vocabulary",
      level: 2,
      keywords: ["registry", "controlled vocabulary", "taxonomy", "terms"],
      description: `Controlled vocabulary (${vocab.length} registry files, ${termCount} terms) defining standard Spectrum sizes, states, variants, anatomy parts, and token taxonomy.`,
      content: [
        `Spectrum Design Data controlled vocabulary across ${vocab.length} registry files and ${termCount} terms.`,
        vocab.map((v) => v.file).join(", "),
      ],
    },
    {
      path: "/platform-alignment/",
      title: "Platform alignment › Spectrum Design Data",
      pageTitle: "Platform alignment",
      typeTag: "Platforms",
      lvl1: "Platforms",
      lvl2: "Platform alignment",
      level: 2,
      keywords: [
        "react spectrum",
        "spectrum web components",
        "ios",
        "coverage",
        "metrics",
      ],
      description:
        "Measured foundation token alignment across React Spectrum, Spectrum Web Components, and iOS platforms.",
      content: [
        "Track how much of the Spectrum 2 foundation each platform ships, including overlap, platform-specific gaps, and legacy coverage over time.",
      ],
    },
    {
      path: "/release-timeline/",
      title: "Release history › Spectrum Design Data",
      pageTitle: "Release history",
      typeTag: "Platforms",
      lvl1: "Platforms",
      lvl2: "Release history",
      level: 2,
      keywords: [
        "releases",
        "changelog",
        "versions",
        "timeline",
        "spectrum-tokens",
      ],
      description: `Timeline of ${releases.releases.length} Spectrum tokens releases, feature snapshots, and version milestones.`,
      content: [
        `Browse ${releases.releases.length} Spectrum tokens releases through v${tokensVersion}, including stable releases, betas, and snapshot feature branches.`,
      ],
    },
    {
      path: "/guides/",
      title: "Guides and tools › Spectrum Design Data",
      pageTitle: "Guides and tools",
      typeTag: "Guide",
      lvl1: "Guides and tools",
      level: 2,
      keywords: ["articles", "scenarios", "cli", "packages", "dtcg", "shadcn"],
      description:
        "Adoption guides, architecture articles, npm packages, Homebrew CLI, and web tools for Spectrum Design Data.",
      content: [
        "Guides, scenarios, packages, and CLI tools for adopting Spectrum Design Data.",
        guides.map((g) => g.title).join(". "),
        packages
          .filter((p) => p.published)
          .map((p) => p.name)
          .join(", "),
      ],
    },
    {
      path: "/ai/",
      title: "AI setup › Spectrum Design Data",
      pageTitle: "AI setup",
      typeTag: "AI setup",
      lvl1: "AI setup",
      level: 2,
      keywords: [
        "mcp",
        "plugin",
        "skill",
        "claude code",
        "copilot",
        "cursor",
        "vs code",
      ],
      description:
        "Connect AI assistants to the official Spectrum 2 dataset via the MCP server, bundled plugin, or offline skill.",
      content: [
        "Put Spectrum 2 design tokens, component schemas, registry vocabulary, and usage guidelines directly in Claude Code, GitHub Copilot CLI, GitHub Copilot app, VS Code, or Cursor using @adobe/design-data-mcp, the spectrum-design-data plugin, or npx skills add adobe/spectrum-design-data.",
      ],
    },
    {
      path: "/ai/skill/",
      title: "AI setup › Skill only",
      pageTitle: "AI setup · Skill only",
      typeTag: "AI setup",
      lvl1: "AI setup",
      lvl2: "Skill only",
      level: 2,
      keywords: [
        "npx skills add",
        "design-data",
        "offline",
        "lookup",
        "lightweight",
      ],
      description:
        "Install the offline design-data skill with npx skills add adobe/spectrum-design-data — no MCP server required.",
      content: [
        "Install the skill-only Spectrum Design Data package with npx skills add adobe/spectrum-design-data. Includes SKILL.md, scripts/lookup.mjs, and an embedded offline snapshot with minimal context cost.",
      ],
    },
    {
      path: "/spec/",
      title: "Design Data Specification › Overview",
      pageTitle: "Design Data Specification",
      typeTag: "Spec",
      lvl1: "Specification",
      level: 2,
      keywords: [
        "specification",
        "conformance",
        "validation",
        "draft",
        spec.version,
      ],
      description: `Design Data Specification (${spec.version}): ${chapterCount} normative chapters, ${spec.rules.length} SPEC and MANIFEST rules, and ${spec.schemas.length} JSON Schemas.`,
      content: [
        `Design Data Specification version ${spec.version}.`,
        spec.overview.headings.map((h) => h.text).join(". "),
        spec.groups
          .map(
            (g) => `${g.title}: ${g.chapters.map((c) => c.title).join(", ")}`,
          )
          .join(". "),
      ],
    },
    {
      path: "/spec/rules/",
      title: "Specification › All rules",
      pageTitle: "Specification rules",
      typeTag: "Spec",
      lvl1: "Specification",
      lvl2: "Rules",
      level: 2,
      keywords: ["SPEC", "validation", "conformance", "linter", "rules"],
      description: `Complete catalog of ${spec.rules.length} normative validation rules across severity levels and categories.`,
      content: [
        `Filter and inspect all ${spec.rules.length} SPEC and MANIFEST rules by severity (error, warning, info), category, and chapter.`,
      ],
    },
    {
      path: "/spec/schemas/",
      title: "Specification › JSON Schemas",
      pageTitle: "Specification schemas",
      typeTag: "Spec",
      lvl1: "Specification",
      lvl2: "Schemas",
      level: 2,
      keywords: ["json schema", "token-types", "$id", "validation"],
      description: `All ${spec.schemas.length} JSON Schemas in the Design Data Specification, including core schemas and token-type definitions.`,
      content: [
        `${spec.schemas.length} JSON Schemas defining tokens, components, relationships, registry, behaviors, manifests, and token types.`,
        spec.schemas.map((s) => `${s.file} ${s.title ?? ""}`).join(", "),
      ],
    },
  ];
}
