// Copyright 2026 Adobe. All rights reserved.
// Builds the global search index once: generated data docs, token docs from tokens.json, and docs
// for the Overview and AI setup sheets taken from the same data those sheets render.
import { inventory, loadDeprecatedTokens, loadTokens } from "../data";
import { page, prompt, restartNote } from "../scenes/AiSetupScene";
import { splitInventory } from "../utils/packages";
import { indexDocs, type IndexedDoc, type SearchDoc } from "./rank";

function pageDocs(): SearchDoc[] {
  const docs: SearchDoc[] = [
    {
      kind: "page",
      title: "Overview",
      detail: "Spectrum, drawn from its data",
      keys: "home five layers where this data sits",
      to: { scene: "home" },
    },
    {
      kind: "page",
      title: "Components",
      detail: "Every component, drawn in plan",
      keys: "blueprint index",
      to: { scene: "component" },
    },
    {
      kind: "page",
      title: "Tokens",
      detail: "Every token, its cascade, and who uses it",
      keys: "ramps scale palette",
      to: { scene: "tokens" },
    },
    {
      kind: "page",
      title: "Color ramps",
      detail: "Tokens, colors gallery",
      keys: "colors palette semantic layers",
      to: { scene: "tokens", view: "ramps" },
    },
    {
      kind: "page",
      title: "Sizes to scale",
      detail: "Tokens, sizes and space gallery",
      keys: "spacing radius border height width",
      to: { scene: "tokens", view: "scale" },
    },
    {
      kind: "page",
      title: "Typography",
      detail: "Tokens, typography gallery",
      keys: "font size heading body type scale",
      to: { scene: "tokens", view: "type" },
    },
    {
      kind: "page",
      title: "Token dependency graph",
      detail: "Tokens, interactive alias and component graph",
      keys: "graph visualizer dependency chain alias impact",
      to: { scene: "tokens", view: "graph" },
    },
    {
      kind: "page",
      title: "Vocabulary",
      detail: "Registry dictionary of shared terms, sizes, and states",
      keys: "registry glossary anatomy terms taxonomy",
      to: { scene: "vocab" },
    },
    {
      kind: "page",
      title: "All specification rules",
      detail: "Complete catalog of SPEC validation rules",
      keys: "spec rules validation conformance error warning",
      to: { scene: "spec", view: "rules" },
    },
    {
      kind: "page",
      title: "AI setup",
      detail: "Connect an AI client to Spectrum Design Data",
      keys: `mcp server plugin ${prompt ?? ""} ${restartNote}`,
      to: { scene: "ai" },
    },
  ];
  for (const client of page.clients) {
    docs.push({
      kind: "page",
      title: `AI setup › ${client.name}`,
      detail: client.location,
      keys: `${client.config} ${client.command ?? ""} mcp server`,
      to: { scene: "ai", client: client.id },
    });
    if (client.pluginSteps.length) {
      docs.push({
        kind: "page",
        title: `AI setup › ${client.name} plugin`,
        detail: client.pluginSteps
          .map((step) => step.code ?? step.label)
          .join(" · "),
        to: { scene: "ai", client: client.id, install: "plugin" },
      });
    }
  }
  docs.push({
    kind: "page",
    title: "AI setup › Skill only",
    detail: "npx skills add adobe/spectrum-design-data",
    keys: "skill npx skills add offline lookup cursor remote rule",
    to: { scene: "ai", install: "skill" },
  });
  for (const project of splitInventory(inventory).shown) {
    docs.push({
      kind: "page",
      title: project.path,
      detail: project.summary,
      keys: "package",
      packagePath: project.path,
      to: { scene: "guides" },
    });
  }
  return docs;
}

let index: Promise<IndexedDoc[]> | undefined;
let cachedIndex: IndexedDoc[] | null = null;
let fullIndex: Promise<IndexedDoc[]> | undefined;
let cachedFullIndex: IndexedDoc[] | null = null;

export function peekSearchDocs(): IndexedDoc[] | null {
  return cachedFullIndex ?? cachedIndex;
}

export function loadSearchDocs() {
  if (!index) {
    index = Promise.all([
      import("../../generated/search.json").then(
        (m) => m.default as unknown as SearchDoc[],
      ),
      loadTokens(),
    ])
      .then(([data, tokens]) => {
        cachedIndex = indexDocs([...pageDocs(), ...data], tokens);
        return cachedIndex;
      })
      .catch((error: unknown) => {
        index = undefined;
        throw error;
      });
  }
  return index;
}

// Appends deprecated token search docs once the user actually opens Search, keeping
// tokens-deprecated.json (352 KB) out of idle background page loads.
export function loadFullSearchDocs() {
  if (!fullIndex) {
    fullIndex = Promise.all([loadSearchDocs(), loadDeprecatedTokens()])
      .then(([base, deprecated]) => {
        cachedFullIndex = [...base, ...indexDocs([], deprecated)];
        return cachedFullIndex;
      })
      .catch((error: unknown) => {
        fullIndex = undefined;
        throw error;
      });
  }
  return fullIndex;
}
