// Copyright 2026 Adobe. All rights reserved.
// Builds long-form indexes for guides, specs, vocabulary, packages, platforms, releases, and
// behaviors. Markdown renders at build time, so the site ships no Markdown parser.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Marked, Renderer } from "marked";
import { parse as parseYaml } from "yaml";

const REPO = "https://github.com/adobe/spectrum-design-data";
const LIVE = "https://opensource.adobe.com/spectrum-design-data";

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const jsonFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();

// GitHub-compatible heading slugger: keeps underscores and preserves double hyphens from
// punctuation surrounded by spaces (such as "Include / exclude" or "hatch — SPEC-017").
export const slugify = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z]+;|&#\d+;/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");

const EXPLICIT_HEADING_ID = /\s*\{#([a-z0-9_-]+)\}\s*$/i;

function splitFrontmatter(source) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(source);
  if (!match) return { meta: {}, body: source };
  return {
    meta: parseYaml(match[1]) ?? {},
    body: source.slice(match[0].length),
  };
}

const SPEC_GROUPS = [
  {
    title: "Core model",
    chapters: [
      "token-format",
      "taxonomy",
      "registry",
      "cascade",
      "mode-sets",
      "dataset-layout",
    ],
  },
  {
    title: "Components and behavior",
    chapters: [
      "component-format",
      "option-constraints",
      "anatomy-format",
      "state-model",
      "accessibility",
      "accessibility-adapters",
      "relationship-format",
      "component-visuals",
      "behavior-contract",
      "component-changelog",
    ],
  },
  {
    title: "Platforms and evolution",
    chapters: [
      "manifest",
      "manifest-schema-override-spike",
      "product-context",
      "diff",
      "evolution",
      "artifact-moves",
    ],
  },
  {
    title: "Query, docs, and agents",
    chapters: [
      "query",
      "document-blocks",
      "guideline-format",
      "authoring-workflow",
      "agent-surface",
    ],
  },
];

// Maps a link in upstream Markdown to an in-site target (data-site) or an absolute URL.
function resolveLink(href, { sourcePath, chapters }) {
  if (!href || href.startsWith("#") || href.startsWith("mailto:"))
    return { href };
  if (/^https?:\/\//.test(href)) {
    const live = href.startsWith(LIVE) ? href.slice(LIVE.length) : null;
    return live !== null
      ? (resolveSitePath(live) ?? { href, external: true })
      : { href, external: true };
  }
  if (href.startsWith("/"))
    return resolveSitePath(href) ?? { href: `${LIVE}${href}`, external: true };
  const [file, hash] = href.split("#");
  const resolved = path.posix.normalize(
    path.posix.join(path.posix.dirname(sourcePath), file),
  );
  const spec = /^packages\/design-data-spec\/spec\/([a-z0-9-]+)\.md$/.exec(
    resolved,
  );
  if (spec && chapters.has(spec[1]))
    return {
      href: "#",
      qb: `spec:${spec[1] === "index" ? "" : spec[1]}${hash ? `#${hash}` : ""}`,
    };
  return {
    href: `${REPO}/blob/main/${resolved}${hash ? `#${hash}` : ""}`,
    external: true,
  };
}

function resolveSitePath(sitePath) {
  const [pathname, hash] = sitePath.split("#");
  const parts = pathname.split("/").filter(Boolean);
  const tail = hash ? `#${hash}` : "";
  const [section, slug] = parts;
  if (!section) return { href: "#", qb: "home:" };
  if (section === "components")
    return { href: "#", qb: `component:${slug ?? ""}` };
  if (section === "tokens") return { href: "#", qb: `tokens:${hash ?? ""}` };
  if (section === "registry") return { href: "#", qb: `vocab:${slug ?? ""}` };
  if (section === "spec") return { href: "#", qb: `spec:${slug ?? ""}${tail}` };
  if (section === "ai") return { href: "#", qb: "ai:" };
  if (section === "articles") return { href: "#", qb: `guides:${slug ?? ""}` };
  if (section === "tools") return { href: "#", qb: "guides:" };
  if (section === "platform-alignment") return { href: "#", qb: "platforms:" };
  return null;
}

const escapeAttr = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");

// Wraps rule mentions outside code and links in a button that previews the rule.
function linkRules(html, known) {
  let depth = 0;
  return html
    .split(/(<[^>]+>)/)
    .map((part) => {
      if (part.startsWith("<")) {
        if (/^<(code|pre|a|button)[\s>]/.test(part)) depth++;
        else if (/^<\/(code|pre|a|button)>/.test(part)) depth--;
        return part;
      }
      if (depth > 0) return part;
      return part.replace(/\b(?:SPEC|MANIFEST)-\d{3}\b/g, (id) =>
        known.has(id)
          ? `<button type="button" class="site-rule" data-site-rule="${id}">${id}</button>`
          : id,
      );
    })
    .join("");
}

export function renderMarkdown(
  source,
  { sourcePath, chapters = new Set(), rules = new Set(), dropTitle = false },
) {
  const headings = [];
  const used = new Map();
  let title;
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth, text }) {
        const explicit = EXPLICIT_HEADING_ID.exec(text);
        const cleanText = explicit
          ? text.slice(0, explicit.index).trimEnd()
          : text;
        const inner = this.parser
          .parseInline(tokens)
          .replace(EXPLICIT_HEADING_ID, "")
          .trimEnd();
        if (depth === 1 && dropTitle && title === undefined) {
          title = cleanText.replace(/`/g, "");
          return "";
        }
        const base = explicit ? explicit[1] : slugify(cleanText) || "section";
        const n = used.get(base) ?? 0;
        used.set(base, n + 1);
        const id = n ? `${base}-${n}` : base;
        if (depth === 2 || depth === 3)
          headings.push({ id, depth, text: cleanText.replace(/[`*]/g, "") });
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      },
      link({ href, title: linkTitle, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const target = resolveLink(href, { sourcePath, chapters });
        const titleAttr = linkTitle ? ` title="${escapeAttr(linkTitle)}"` : "";
        if (target.qb)
          return `<a href="#" data-site="${escapeAttr(target.qb)}"${titleAttr}>${inner}</a>`;
        if (target.external)
          return `<a href="${escapeAttr(target.href)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${inner}</a>`;
        return `<a href="${escapeAttr(target.href)}"${titleAttr}>${inner}</a>`;
      },
      table(token) {
        return `<div class="site-table-wrap" tabindex="0">${Renderer.prototype.table.call(this, token)}</div>`;
      },
    },
  });
  const body = source.replace(/<!--[\s\S]*?-->/g, "");
  let html = marked.parse(body);
  html = html.replace(
    /src="\/assets\/images\/([a-z0-9-]+\.svg)"/g,
    'data-site-img="$1"',
  );
  html = linkRules(html, rules);
  return { html, headings, title };
}

const words = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
const readMinutes = (html) => Math.max(1, Math.round(words(html) / 220));

function buildGuides(root) {
  const dir = path.join(root, "docs/site/src/articles");
  const articles = readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .map((file) => {
      const sourcePath = `docs/site/src/articles/${file}`;
      const { meta, body } = splitFrontmatter(
        readFileSync(path.join(dir, file), "utf8"),
      );
      const { html, headings } = renderMarkdown(body, { sourcePath });
      return {
        slug: file.replace(/\.md$/, ""),
        title: meta.title,
        kind: meta.category ?? "Concepts",
        date: new Date(meta.date).toISOString().slice(0, 10),
        description: String(meta.description ?? "").trim(),
        source: sourcePath,
        minutes: readMinutes(html),
        html,
        headings,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  // docs/scenarios.md holds two adoption paths; each becomes its own guide with the shared tail.
  const scenarios = readFileSync(
    path.join(root, "docs/scenarios.md"),
    "utf8",
  ).replace(/<!--[\s\S]*?-->/g, "");
  const sections = scenarios.split(/^(?=## )/m);
  const shared = sections
    .filter((s) => !/^## Scenario/.test(s) && s.startsWith("## "))
    .join("");
  const scenarioGuides = sections
    .filter((s) => /^## Scenario [AB]/.test(s))
    .map((section) => {
      const [heading, ...rest] = section.split("\n");
      const [, letter, name] = /^## Scenario ([AB])\s*[—-]\s*(.+)$/.exec(
        heading,
      );
      const { html, headings } = renderMarkdown(
        `${rest.join("\n")}\n${shared}`.replace(/^### /gm, "## "),
        {
          sourcePath: "docs/scenarios.md",
        },
      );
      return {
        slug: `scenario-${letter.toLowerCase()}`,
        title: `Scenario ${letter}: ${name.trim()}`,
        kind: "Scenario",
        date: null,
        description:
          rest.find((line) => line.trim() && !line.startsWith("#"))?.trim() ??
          "",
        source: "docs/scenarios.md",
        minutes: readMinutes(html),
        html,
        headings,
      };
    });
  return [...scenarioGuides, ...articles];
}

function buildSpec(root) {
  const specRoot = path.join(root, "packages/design-data-spec");
  const specDir = path.join(specRoot, "spec");
  const chapterFiles = readdirSync(specDir).filter((f) => f.endsWith(".md"));
  const chapterSlugs = new Set(chapterFiles.map((f) => f.replace(/\.md$/, "")));
  const rulesDoc = parseYaml(
    readFileSync(path.join(specRoot, "rules/rules.yaml"), "utf8"),
  );
  const ruleIds = new Set(rulesDoc.rules.map((r) => r.id));
  const indexSource = readFileSync(path.join(specDir, "index.md"), "utf8");
  const summaries = new Map();
  for (const m of indexSource.matchAll(
    /^\|\s*\[([^\]]+)\]\(([a-z0-9-]+)\.md\)\s*\|\s*(.+?)\s*\|$/gm,
  ))
    summaries.set(m[2], m[3]);

  const chapter = (slug) => {
    const sourcePath = `packages/design-data-spec/spec/${slug}.md`;
    const { html, headings, title } = renderMarkdown(
      readFileSync(path.join(specDir, `${slug}.md`), "utf8"),
      {
        sourcePath,
        chapters: chapterSlugs,
        rules: ruleIds,
        dropTitle: true,
      },
    );
    const ruleRefs = [
      ...new Set(
        [...html.matchAll(/data-site-rule="((?:SPEC|MANIFEST)-\d{3})"/g)].map(
          (m) => m[1],
        ),
      ),
    ];
    return {
      slug,
      title,
      summary: summaries.get(slug) ?? "",
      source: sourcePath,
      html,
      headings,
      rules: ruleRefs,
    };
  };

  const grouped = SPEC_GROUPS.flatMap((g) => g.chapters);
  const missing = [...chapterSlugs].filter(
    (s) => s !== "index" && !grouped.includes(s),
  );
  if (missing.length)
    throw new Error(`Spec chapters with no group: ${missing.join(", ")}`);

  const rules = rulesDoc.rules.map((r) => {
    const [file, anchor] = String(r.spec_ref ?? "").split("#");
    const chapterSlug = /spec\/([a-z0-9-]+)\.md$/.exec(file)?.[1];
    return {
      id: r.id,
      name: r.name,
      severity: r.severity,
      category: r.category,
      assert: r.assert,
      chapter:
        chapterSlug && chapterSlugs.has(chapterSlug) ? chapterSlug : undefined,
      anchor,
      introducedIn: r.introduced_in,
    };
  });

  const schemaDir = path.join(specRoot, "schemas");
  const schemaEntry = (dir, file, kind) => {
    const s = readJson(path.join(dir, file));
    const folder =
      kind === "token-type"
        ? "token-types"
        : kind === "value-type"
          ? "value-types"
          : "";
    return {
      file: path.posix.join(folder, file),
      kind,
      id: s.$id,
      title: s.title,
      description: s.description,
    };
  };
  const schemas = [
    ...jsonFiles(schemaDir).map((f) => schemaEntry(schemaDir, f, "schema")),
    ...jsonFiles(path.join(schemaDir, "token-types")).map((f) =>
      schemaEntry(path.join(schemaDir, "token-types"), f, "token-type"),
    ),
    ...jsonFiles(path.join(schemaDir, "value-types")).map((f) =>
      schemaEntry(path.join(schemaDir, "value-types"), f, "value-type"),
    ),
  ];

  const overview = chapter("index");
  const builtGroups = SPEC_GROUPS.map((g) => ({
    title: g.title,
    chapters: g.chapters.map(chapter),
  }));
  const stripHtml = (entry) => {
    const meta = { ...entry };
    delete meta.html;
    return meta;
  };
  const chapterFilesMap = {};
  for (const ch of [overview, ...builtGroups.flatMap((g) => g.chapters)]) {
    chapterFilesMap[`spec-chapters/${ch.slug}.json`] = {
      slug: ch.slug,
      html: ch.html,
    };
  }

  return {
    index: {
      version: rulesDoc.spec_version,
      overview: stripHtml(overview),
      groups: builtGroups.map((g) => ({
        title: g.title,
        chapters: g.chapters.map(stripHtml),
      })),
      rules,
      schemas,
    },
    chapters: chapterFilesMap,
  };
}

function countTermMatches(termId, components, tokens) {
  const q = termId.trim().toLowerCase();
  const slug = q.replace(/\s+/g, "-");
  if (!q) return { components: 0, tokens: 0 };
  let compCount = 0;
  for (const c of components) {
    if (c.lifecycle?.deprecatedIn) continue;
    if (c._haystack.includes(q)) compCount++;
  }
  let tokCount = 0;
  for (const t of tokens) {
    if (t.nameLower.includes(slug)) tokCount++;
  }
  return { components: compCount, tokens: tokCount };
}

function buildVocabulary(root, components = [], tokens = []) {
  const dir = path.join(root, "packages/design-data/registry");
  const liveComponents = components
    .filter((c) => !c.lifecycle?.deprecatedIn)
    .map((c) => ({
      ...c,
      _haystack: [
        c.name,
        c.displayName,
        c.category,
        ...c.anatomy.map((part) => part.name),
        ...c.states,
        ...Object.entries(c.options).flatMap(([key, spec]) => [
          key,
          ...(spec.values ?? []).map((v) => v.value),
        ]),
      ]
        .map((word) => String(word).toLowerCase())
        .join("\0"),
    }));
  const liveTokens = tokens
    .filter((t) => !t.deprecated)
    .map((t) => ({ nameLower: t.name.toLowerCase() }));

  return jsonFiles(dir).map((file) => {
    const data = readJson(path.join(dir, file));
    return {
      file: file.replace(/\.json$/, ""),
      description: data.description ?? "",
      values: (data.values ?? []).map((v) => {
        const counts =
          components.length || tokens.length
            ? countTermMatches(v.id, liveComponents, liveTokens)
            : undefined;
        return {
          id: v.id,
          label: v.label,
          description: v.description,
          definition:
            typeof v.definition === "string"
              ? v.definition
              : v.definition?.description,
          aliases: v.aliases?.length ? v.aliases : undefined,
          ...(counts && (counts.components > 0 || counts.tokens > 0)
            ? { counts }
            : {}),
        };
      }),
    };
  });
}

const HOMEBREW =
  "brew tap adobe/spectrum-design-data https://github.com/adobe/spectrum-design-data && brew install adobe/spectrum-design-data/design-data";

function buildPackages(root) {
  const inventory = readJson(path.join(root, ".ai/inventory.json")).projects;
  const cargoName = (file) =>
    /^name\s*=\s*"([^"]+)"/m.exec(readFileSync(file, "utf8"))?.[1];
  return inventory.map((p) => {
    const pkgFile = path.join(root, p.path, "package.json");
    const pkg = existsSync(pkgFile) ? readJson(pkgFile) : null;
    const cargoFile = path.join(root, p.path, "Cargo.toml");
    const cargo = existsSync(cargoFile) ? cargoName(cargoFile) : null;
    const name = pkg?.name ?? cargo ?? p.path.split("/").pop();
    const publishedToNpm = Boolean(pkg && p.published && !pkg.private);
    const brew = p.path === "sdk/cli" || p.path === "sdk/tui";
    const links = [];
    if (publishedToNpm)
      links.push({
        label: "npm",
        href: `https://www.npmjs.com/package/${name}`,
      });
    links.push({ label: "GitHub", href: `${REPO}/tree/main/${p.path}` });
    const group =
      /^docs\/(release-timeline|s2-tokens-viewer|s2-visualizer|visualizer|site)$/.test(
        p.path,
      )
        ? "web"
        : p.kind === "content" || p.kind === "area"
          ? p.kind
          : p.path === "sdk/core" || p.path.startsWith("sdk/plugins/site/")
            ? "internal"
            : "package";
    return {
      path: p.path,
      name,
      group,
      summary: p.summary,
      kind: p.kind,
      audience: p.audience,
      lifecycle: p.lifecycle,
      published: Boolean(p.published),
      install: publishedToNpm
        ? `npm install ${name}`
        : brew
          ? HOMEBREW
          : undefined,
      channel: publishedToNpm
        ? "npm"
        : brew
          ? "Homebrew"
          : p.path.startsWith("sdk/plugins/")
            ? "design-data plugin"
            : "Repository",
      links,
    };
  });
}

function buildPlatforms(root) {
  return readFileSync(
    path.join(root, "platforms/metrics/history.jsonl"),
    "utf8",
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function buildReleases(root) {
  const data = readJson(
    path.join(root, "docs/release-timeline/public/data/releases.json"),
  );
  return {
    stats: data.stats,
    releases: data.timeline.map((r) => ({
      date: r.date,
      type: r.type,
      version: r.version,
      tag: r.tag,
      feature: r.feature ?? undefined,
    })),
    features: data.snapshotFeatures.map((f) => ({
      feature: f.feature,
      count: f.count,
      first: f.releases[0]?.date,
      last: f.releases.at(-1)?.date,
    })),
  };
}

function buildBehaviors(root) {
  const dir = path.join(root, "packages/design-data/behaviors");
  return Object.fromEntries(
    jsonFiles(dir).map((file) => {
      const behavior = { ...readJson(path.join(dir, file)) };
      delete behavior.$schema;
      return [behavior.component ?? file.replace(/\.json$/, ""), behavior];
    }),
  );
}

// The 20 token-type schemas, small enough for the Tokens sheet to load beside each token.
function buildTokenTypes(root) {
  const dir = path.join(root, "packages/design-data-spec/schemas/token-types");
  return jsonFiles(dir).map((file) => {
    const schema = readJson(path.join(dir, file));
    return {
      type: file.replace(/\.json$/, ""),
      title: schema.title,
      description: schema.description,
      file: `packages/design-data-spec/schemas/token-types/${file}`,
    };
  });
}

export function buildDocs(root, { components = [], tokens = [] } = {}) {
  const spec = buildSpec(root);
  return {
    "token-types.json": buildTokenTypes(root),
    "guides.json": buildGuides(root),
    "spec.json": spec.index,
    ...spec.chapters,
    "vocabulary.json": buildVocabulary(root, components, tokens),
    "packages.json": buildPackages(root),
    "platforms.json": buildPlatforms(root),
    "releases.json": buildReleases(root),
    "behaviors.json": buildBehaviors(root),
  };
}

// Search entries for the long-form and reference sheets. Each opens its sheet in place.
export function buildDocsSearch(files) {
  const docs = [];
  for (const g of files["guides.json"]) {
    docs.push({
      kind: "page",
      title: g.title,
      detail: `Guide · ${g.description}`.slice(0, 200),
      keys: `guide article ${g.kind} ${g.headings.map((h) => h.text).join(" ")}`,
      to: {
        scene: "guides",
        ...(g.source.startsWith("docs/site/src/articles/")
          ? { collection: "articles" }
          : {}),
        guide: g.slug,
      },
    });
  }
  const spec = files["spec.json"];
  docs.push({
    kind: "page",
    title: "Specification",
    detail: `Draft ${spec.version}: chapters, rules, and schemas`,
    keys: "spec specification overview conformance",
    to: { scene: "spec" },
  });
  for (const group of spec.groups) {
    for (const c of group.chapters) {
      docs.push({
        kind: "page",
        title: `Spec › ${c.title}`,
        detail: c.summary,
        keys: `specification chapter ${c.slug} ${c.headings.map((h) => h.text).join(" ")}`,
        to: { scene: "spec", chapter: c.slug },
      });
    }
  }
  for (const r of spec.rules) {
    docs.push({
      kind: "page",
      title: `${r.id} ${r.name}`,
      detail: r.assert,
      keys: `rule ${r.severity} ${r.category}`,
      to: { scene: "spec", view: "rules", rule: r.id },
    });
  }
  docs.push({
    kind: "page",
    title: "Schemas",
    detail: `${spec.schemas.length} JSON Schemas in the specification`,
    keys: "json schema $id token types",
    to: { scene: "spec", view: "schemas" },
  });
  for (const v of files["vocabulary.json"]) {
    docs.push({
      kind: "page",
      title: `Vocabulary › ${v.file}`,
      detail: v.description,
      keys: `registry vocabulary ${v.file.replace(/-/g, " ")}`,
      to: { scene: "vocab", file: v.file },
    });
  }
  docs.push({
    kind: "page",
    title: "Platform alignment",
    detail: "How much of the foundation each platform ships",
    keys: "platforms ios react spectrum web components shipped overlap legacy",
    to: { scene: "platforms" },
  });
  docs.push({
    kind: "page",
    title: "Release history",
    detail: "Every pinned Spectrum tokens release over time",
    keys: "releases timeline versions beta snapshot",
    to: { scene: "platforms", view: "releases" },
  });
  docs.push({
    kind: "page",
    title: "Guides and tools",
    detail: "Guides, packages, the design-data CLI, and web tools",
    keys: "tools packages articles cli homebrew",
    to: { scene: "guides" },
  });
  return docs;
}
