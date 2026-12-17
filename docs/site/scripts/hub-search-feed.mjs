// Copyright 2026 Adobe. All rights reserved.
// Pure builders for the Algolia-ready search feeds and canonical path resolver.
// No filesystem or network access here so tests can exercise every function directly.
import {
  CANONICAL_BASE_PATH,
  CANONICAL_SITE_ORIGIN,
} from "./site-config.mjs";
import { resolveCanonicalPath } from "./hub-search/canonical-path.mjs";
import {
  buildTopLevelSpecs,
  makeRecord,
  parseAiClients,
} from "./hub-search/records.mjs";

export { CANONICAL_BASE_PATH, CANONICAL_SITE_ORIGIN, resolveCanonicalPath };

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
