// Copyright 2026 Adobe. All rights reserved.
// Pure builders for the Algolia-ready search feeds and canonical path resolver.
// No filesystem or network access here so tests can exercise every function directly.

export const CANONICAL_SITE_ORIGIN =
  "https://opensource.adobe.com/spectrum-design-data";
export const CANONICAL_BASE_PATH = "/spectrum-design-data";

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const RULE = /^(?:SPEC|MANIFEST)-\d{3}$/;
const TOKEN_VIEWS = new Set(["ramps", "scale", "type", "graph"]);
const COMPONENT_SECTIONS = new Set([
  "drawing",
  "options",
  "accessibility",
  "guidelines",
]);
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

function compact(value) {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) =>
        item !== undefined &&
        item !== "" &&
        !(
          typeof item === "object" &&
          item !== null &&
          Object.keys(item).length === 0
        ),
    ),
  );
}

function optionValue(value) {
  if (value === "true") return true;
  if (value === "false") return false;
  return /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value;
}

function locationForPath(parts, hash, params) {
  const [section, first, second] = parts;

  if (section === "components") {
    if (first && !SLUG.test(first)) return null;
    const options = Object.fromEntries(
      [...params]
        .filter(([key]) => key.startsWith("o."))
        .map(([key, value]) => [key.slice(2), optionValue(value)]),
    );
    const guideline = Number(params.get("g"));
    const sectionValue = params.get("sec");
    const draw = compact({
      size: params.get("size") ?? undefined,
      scale:
        params.get("scale") === "desktop" || params.get("scale") === "mobile"
          ? params.get("scale")
          : undefined,
      state: params.get("state") ?? undefined,
      options: Object.keys(options).length ? options : undefined,
    });
    return compact({
      scene: "component",
      component: first,
      part: params.get("part") ?? second,
      query: params.get("q") ?? undefined,
      guideline:
        params.has("g") && Number.isInteger(guideline) ? guideline : undefined,
      archived: params.get("arch") === "1" ? true : undefined,
      section:
        sectionValue && COMPONENT_SECTIONS.has(sectionValue)
          ? sectionValue
          : undefined,
      draw: Object.keys(draw).length ? draw : undefined,
    });
  }

  if (section === "tokens") {
    const decodedHash = String(hash ?? "").replace(/^#/, "");
    let hashToken = decodedHash;
    try {
      hashToken = decodeURIComponent(decodedHash);
    } catch {
      hashToken = "";
    }
    const hashNamesToken = Boolean(hashToken && SLUG.test(hashToken));
    const pathView =
      !hashNamesToken && first && TOKEN_VIEWS.has(first) ? first : undefined;
    const token = hashNamesToken ? hashToken : pathView ? undefined : first;
    if (token && !SLUG.test(token)) return null;
    const viewParam = params.get("view");
    const view = TOKEN_VIEWS.has(viewParam) ? viewParam : pathView;
    const filter = compact({
      query: params.get("q") ?? undefined,
      job: params.get("job") ?? undefined,
      kind: params.get("kind") ?? undefined,
      tier: params.get("tier") ?? undefined,
      component: params.get("comp") ?? undefined,
      includePrivate: params.get("priv") === "1" ? true : undefined,
      deprecated: params.get("dep") === "1" ? true : undefined,
    });
    return compact({
      scene: "tokens",
      token,
      view: view ?? pathView,
      filter: Object.keys(filter).length ? filter : undefined,
    });
  }

  if (section === "registry" || section === "vocabulary") {
    if (first && !SLUG.test(first)) return null;
    if (second && !SLUG.test(second)) return null;
    return compact({ scene: "vocab", file: first, term: second });
  }

  if (section === "platform-alignment") return { scene: "platforms" };
  if (section === "release-timeline") {
    return compact({
      scene: "platforms",
      view: "releases",
      release: params.get("r") ?? undefined,
    });
  }

  if (section === "guides" || section === "articles") {
    if (first && !SLUG.test(first)) return null;
    return compact({
      scene: "guides",
      collection: section === "articles" ? "articles" : undefined,
      guide: first,
    });
  }

  if (section === "tools") return { scene: "guides" };
  if (section === "s2-tokens-viewer") {
    const token = String(hash ?? "").replace(/^#/, "");
    return token && SLUG.test(token)
      ? { scene: "tokens", token }
      : { scene: "tokens" };
  }
  if (section === "s2-visualizer") {
    return { scene: "tokens", view: "graph" };
  }

  if (section === "ai") {
    if (first && !SLUG.test(first)) return null;
    if (first === "skill") {
      return { scene: "ai", install: "skill" };
    }
    const installParam = params.get("install");
    return compact({
      scene: "ai",
      client: first,
      install:
        installParam === "plugin" || installParam === "skill"
          ? installParam
          : undefined,
    });
  }

  if (section === "spec") {
    if (!first) return { scene: "spec" };
    if (first === "rules") {
      const rule = second?.toUpperCase();
      const severity = params.get("sev");
      const chapter = params.get("ch");
      return compact({
        scene: "spec",
        view: "rules",
        rule: rule && RULE.test(rule) ? rule : undefined,
        query: params.get("q") ?? undefined,
        severity:
          severity === "error" || severity === "warning" || severity === "info"
            ? severity
            : undefined,
        chapter: chapter && SLUG.test(chapter) ? chapter : undefined,
      });
    }
    if (first === "schemas") {
      return compact({
        scene: "spec",
        view: "schemas",
        query: params.get("q") ?? undefined,
      });
    }
    if (!SLUG.test(first)) return null;
    return { scene: "spec", chapter: first };
  }

  return null;
}

/** @returns {import("../app/location.ts").QbLocation | null} */
export function resolveCanonicalPath(pathname, hash = "", search = "") {
  const normalized = String(pathname ?? "").replace(/\/index\.html$/, "/");
  let rel = normalized;
  if (
    rel === CANONICAL_BASE_PATH ||
    rel.startsWith(`${CANONICAL_BASE_PATH}/`)
  ) {
    rel = rel.slice(CANONICAL_BASE_PATH.length);
  }
  let parts;
  try {
    parts = rel.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const params = new URLSearchParams(String(search ?? "").replace(/^\?/, ""));
  const location =
    parts.length === 0
      ? { scene: "home" }
      : locationForPath(parts, String(hash ?? "").replace(/^#/, ""), params);
  if (!location) return null;
  const scheme = params.get("scheme");
  return scheme === "light" || scheme === "dark"
    ? { ...location, colorScheme: scheme }
    : location;
}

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

function stripHtml(text) {
  return decodeEntities(String(text ?? "").replace(/<[^>]+>/g, " "));
}

function collapseWhitespace(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripMarkdown(text) {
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

function makeRecord(position, lastModified, spec) {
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

function parseAiClients(markdown) {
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

function buildTopLevelSpecs({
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

function buildAiClientSpecs(aiMarkdown) {
  return parseAiClients(aiMarkdown).map((client) => ({
    path: `/ai/${client.id}/`,
    title: `AI setup › ${client.name}`,
    pageTitle: `${client.name} · AI setup`,
    typeTag: "AI setup",
    lvl1: "AI setup",
    lvl2: client.name,
    level: 2,
    keywords: [client.name, client.id, "mcp", "@adobe/design-data-mcp"],
    description: `Configure Spectrum Design Data in ${client.name} (${client.location}).`,
    content: [
      `Set up Spectrum Design Data in ${client.name} via @adobe/design-data-mcp.`,
      `Config location: ${client.location}.`,
      client.command ? `CLI command: ${client.command}.` : "",
      "Supports MCP server configuration, plugin installation where available, or offline skill via npx skills add adobe/spectrum-design-data.",
    ],
  }));
}

function buildGuideSpecs(guides) {
  return guides.map((g) => {
    const isScenario = g.kind === "Scenario";
    const base = isScenario ? "/guides" : "/articles";
    return {
      path: `${base}/${g.slug}/`,
      title: g.title,
      pageTitle: g.title,
      typeTag: "Guide",
      lvl1: "Guides and tools",
      lvl2: g.title,
      level: 2,
      keywords: [g.kind, g.slug.replace(/-/g, " ")],
      description: g.description,
      content: [
        g.description,
        g.headings.map((h) => h.text).join(". "),
        g.html,
      ],
    };
  });
}

function buildSpecChapterSpecs(spec) {
  const specs = [];
  for (const group of spec.groups) {
    for (const ch of group.chapters) {
      specs.push({
        path: `/spec/${ch.slug}/`,
        title: `Spec › ${ch.title}`,
        pageTitle: `${ch.title} · Specification`,
        typeTag: "Spec",
        lvl1: "Specification",
        lvl2: ch.title,
        level: 2,
        keywords: [ch.slug, group.title, "specification"],
        description: ch.summary,
        content: [
          group.title,
          ch.summary,
          ch.headings.map((h) => h.text).join(". "),
          ch.rules?.length ? `Rules: ${ch.rules.join(", ")}` : "",
        ],
      });
    }
  }
  return specs;
}

function buildSpecRuleSpecs(spec) {
  return spec.rules.map((r) => ({
    path: `/spec/rules/${r.id}/`,
    title: `${r.id} › ${r.name}`,
    pageTitle: `${r.id} ${r.name}`,
    typeTag: "Rule",
    lvl1: "Specification",
    lvl2: r.id,
    level: 3,
    keywords: [r.id, r.name, r.severity, r.category, r.chapter],
    description: r.assert,
    content: [
      `${r.id} ${r.name}.`,
      r.assert,
      `Severity: ${r.severity}. Category: ${r.category}.`,
      r.chapter ? `Chapter: ${r.chapter}.` : "",
    ],
  }));
}

function buildVocabularySpecs(vocabulary) {
  return vocabulary.map((v) => {
    const terms = v.values.map((item) => {
      const aliases = item.aliases?.length
        ? ` (${item.aliases.join(", ")})`
        : "";
      return item.label && item.label.toLowerCase() !== item.id.toLowerCase()
        ? `${item.id} ${item.label}${aliases}`
        : `${item.id}${aliases}`;
    });
    return {
      path: `/registry/${v.file}/`,
      title: `Vocabulary › ${v.file}`,
      pageTitle: `${v.file} · Vocabulary`,
      typeTag: "Vocabulary",
      lvl1: "Vocabulary",
      lvl2: v.file,
      level: 3,
      keywords: [v.file, v.file.replace(/-/g, " "), "registry"],
      description: v.description,
      content: [
        v.description,
        terms.length ? `Terms: ${terms.join(", ")}` : "",
      ],
    };
  });
}

function buildComponentSpecs(liveComponents) {
  return liveComponents.map((c) => {
    const anatomyParts = (c.anatomy ?? []).map((p) => p.name);
    const optionEntries = Object.entries(c.options ?? {}).map(
      ([name, spec]) => {
        const vals = (spec.values ?? []).map((v) => v.value);
        return vals.length ? `${name} (${vals.join(", ")})` : name;
      },
    );
    const states = c.states ?? [];
    const a11y = c.accessibility;
    const wcag = (a11y?.wcag ?? []).map((w) =>
      `WCAG ${w.criterion} ${w.title ?? ""}`.trim(),
    );
    const slots = (c.slots ?? []).map((s) => s.name);
    return {
      path: `/components/${c.name}/`,
      title: `${c.displayName} › Component spec`,
      pageTitle: `${c.displayName} · Component spec`,
      typeTag: "Component spec",
      lvl1: "Components",
      lvl2: c.displayName,
      level: 2,
      keywords: [
        c.name,
        c.category,
        a11y?.role,
        ...(c.subcomponent ? ["subcomponent"] : []),
      ],
      description: c.description,
      content: [
        c.description,
        `Category: ${c.category}.`,
        anatomyParts.length ? `Anatomy: ${anatomyParts.join(", ")}.` : "",
        states.length ? `States: ${states.join(", ")}.` : "",
        optionEntries.length ? `Options: ${optionEntries.join("; ")}.` : "",
        slots.length ? `Slots: ${slots.join(", ")}.` : "",
        a11y?.role ? `Role: ${a11y.role}.` : "",
        a11y?.keyboardIntents?.length
          ? `Keyboard: ${a11y.keyboardIntents.join(", ")}.`
          : "",
        wcag.length ? `Accessibility: ${wcag.join(", ")}.` : "",
      ],
    };
  });
}

function formatTokenModes(modes) {
  const parts = [];
  for (const mode of ["light", "dark", "desktop", "mobile", "any"]) {
    const m = modes?.[mode];
    if (!m) continue;
    const hex = m.hex && !String(m.value).includes(m.hex) ? ` (${m.hex})` : "";
    const chain = m.chain?.length ? ` via ${m.chain.join(" -> ")}` : "";
    parts.push(`${mode}: ${m.value}${hex}${chain}`);
  }
  return parts.join("; ");
}

function buildTokenSpecs(activeTokens, usage, liveComponentNames) {
  return activeTokens.map((token) => {
    const entry = usage?.[token.name];
    const usedBy = entry?.usedBy
      ? [
          ...new Set(
            entry.usedBy
              .map((u) => u.component)
              .filter((name) => liveComponentNames.has(name)),
          ),
        ].sort()
      : [];
    const modeSummary = formatTokenModes(token.modes);
    const tokenSummary = [
      ...new Set([token.tier, token.kind, token.job].filter(Boolean)),
    ].join(" ");
    return {
      path: `/tokens/${token.name}/`,
      title: `${token.name} › ${token.kind} token`,
      pageTitle: `${token.name} · Tokens`,
      typeTag: "Token",
      lvl1: "Tokens",
      lvl2: token.name,
      level: 3,
      keywords: [token.tier, token.kind, token.job],
      description: token.description ?? "",
      content: [
        `${token.name} (${tokenSummary} token).`,
        token.description ?? "",
        modeSummary ? `Values: ${modeSummary}.` : "",
        usedBy.length ? `Used by: ${usedBy.join(", ")}.` : "",
      ],
    };
  });
}

function wrapFeed(records, provenance, tokensVersion) {
  return {
    schemaVersion: 1,
    siteOrigin: CANONICAL_SITE_ORIGIN,
    snapshot: {
      commit: String(provenance.commit).slice(0, 7),
      committedAt: provenance.committedAt,
      tokensVersion,
    },
    count: records.length,
    records,
  };
}

export function buildHubSearchFeeds({
  components,
  liveTokens,
  usage,
  docs,
  aiMarkdown,
  provenance,
  tokensVersion,
}) {
  const lastModified = Math.floor(Date.parse(provenance.committedAt) / 1000);
  const liveComponents = components.filter((c) => !c.lifecycle?.deprecatedIn);
  const activeTokens = liveTokens.filter((t) => !t.deprecated);
  const liveComponentNames = new Set(liveComponents.map((c) => c.name));

  const curatedSpecs = [
    ...buildTopLevelSpecs({
      liveComponents,
      liveTokens: activeTokens,
      docs,
      tokensVersion,
    }),
    ...buildAiClientSpecs(aiMarkdown),
    ...buildGuideSpecs(docs["guides.json"]),
    ...buildSpecChapterSpecs(docs["spec.json"]),
    ...buildSpecRuleSpecs(docs["spec.json"]),
    ...buildVocabularySpecs(docs["vocabulary.json"]),
    ...buildComponentSpecs(liveComponents),
  ];

  const curatedRecords = curatedSpecs.map((spec, index) =>
    makeRecord(index, lastModified, spec),
  );
  const tokenRecords = buildTokenSpecs(
    activeTokens,
    usage,
    liveComponentNames,
  ).map((spec, index) => makeRecord(index, lastModified, spec));

  return {
    "search-hub.json": wrapFeed(curatedRecords, provenance, tokensVersion),
    "search-hub-tokens.json": wrapFeed(tokenRecords, provenance, tokensVersion),
  };
}
