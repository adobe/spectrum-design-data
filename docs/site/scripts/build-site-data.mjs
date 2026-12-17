// Copyright 2026 Adobe. All rights reserved.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLegacyProjection } from "../../../tools/markdown-generator/src/token-source.js";
import {
  buildComponents,
  buildSearch,
  buildTokenTerms,
  buildTokens,
  buildUsage,
} from "./site-data.mjs";
import { buildDocs, buildDocsSearch } from "./site-docs.mjs";
import { buildHubSearchFeeds } from "./hub-search-feed.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(SCRIPT_DIR, "..");
const REPO_ROOT = path.resolve(SITE_DIR, "../..");
const OUTPUT_DIR = path.join(SITE_DIR, "generated");
const UNRESOLVED_REFS_BASELINE_FILE = path.join(
  SCRIPT_DIR,
  "unresolved-refs-baseline.json",
);
const EMPTY_VISUAL_CATALOG = { components: [], compiled: {} };
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

export function formatUnresolvedRef(item) {
  return `${item.component} · ${item.context} · ${item.ref}`;
}

export function checkUnresolvedRefs(
  unmatched,
  baselineEntries = readJson(UNRESOLVED_REFS_BASELINE_FILE).entries,
) {
  const baseline = new Set(baselineEntries);
  const actual = unmatched.map(formatUnresolvedRef).sort();
  const actualSet = new Set(actual);
  const unexpected = actual.filter((entry) => !baseline.has(entry));
  if (unexpected.length > 0) {
    throw new Error(
      `New unresolved relationship $ref(s) (${unexpected.length}):\n  ${unexpected.join("\n  ")}`,
    );
  }
  const resolved = [...baseline]
    .filter((entry) => !actualSet.has(entry))
    .sort();
  return { count: actual.length, resolved };
}

function readJsonDirectory(directory) {
  return Object.fromEntries(
    readdirSync(directory)
      .filter((file) => file.endsWith(".json"))
      .sort()
      .map((file) => [file, readJson(path.join(directory, file))]),
  );
}

function collectSwcVars(directory, output = new Set()) {
  if (!existsSync(directory)) {
    throw new Error(
      `Spectrum Web Components package not found at ${directory}`,
    );
  }
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collectSwcVars(file, output);
    } else if (entry.name.endsWith(".css")) {
      const css = readFileSync(file, "utf8");
      for (const match of css.matchAll(/--swc-([a-z0-9-]+)\s*:/g)) {
        output.add(match[1]);
      }
    }
  }
  return output;
}

function collectVariantIndex(directories) {
  const byComponent = new Map();
  const pattern = /^(.+)-(light|dark)-([^.]+)\.json$/;
  for (const directory of directories) {
    if (!existsSync(directory)) continue;
    for (const component of readdirSync(directory, { withFileTypes: true })) {
      if (!component.isDirectory()) continue;
      let variants = byComponent.get(component.name);
      if (!variants) {
        variants = new Set();
        byComponent.set(component.name, variants);
      }
      for (const file of readdirSync(path.join(directory, component.name))) {
        if (pattern.test(file)) variants.add(file.slice(0, -".json".length));
      }
    }
  }
  return Object.fromEntries(
    [...byComponent.entries()]
      .filter(([, variants]) => variants.size > 0)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([component, variants]) => [component, [...variants].sort()]),
  );
}

function normalizeVisualInputs(
  { catalog, variantDirectories },
  requireVisuals,
) {
  const visualVariants = collectVariantIndex(variantDirectories);
  const compiledComponents = Object.keys(catalog.compiled ?? {});
  const missing = compiledComponents.filter(
    (name) => !visualVariants[name]?.length,
  );
  if (compiledComponents.length === 0 || missing.length > 0) {
    if (requireVisuals) {
      throw new Error(
        `Visual variants missing for ${missing.length ? missing.join(", ") : "all compiled components"}`,
      );
    }
    return {
      catalog: { ...EMPTY_VISUAL_CATALOG },
      variantDirectories: [],
      visualVariants: {},
    };
  }
  return { catalog, variantDirectories, visualVariants };
}

export function loadVisualInputs({
  catalogFile,
  variantsDir,
  requireVisuals = false,
}) {
  const hasCatalog = existsSync(catalogFile);
  const hasVariants = existsSync(variantsDir);
  if (requireVisuals && (!hasCatalog || !hasVariants)) {
    const missing = [
      ...(hasCatalog ? [] : [catalogFile]),
      ...(hasVariants ? [] : [variantsDir]),
    ];
    throw new Error(
      `Visual assets are required but missing: ${missing.join(", ")}`,
    );
  }
  if (!hasCatalog || !hasVariants) {
    return {
      catalog: { ...EMPTY_VISUAL_CATALOG },
      variantDirectories: [],
      visualVariants: {},
    };
  }

  const catalog = readJson(catalogFile);
  if (
    !Array.isArray(catalog.components) ||
    !catalog.compiled ||
    typeof catalog.compiled !== "object" ||
    Array.isArray(catalog.compiled)
  ) {
    throw new Error(`Invalid visual catalog at ${catalogFile}`);
  }
  return normalizeVisualInputs(
    { catalog, variantDirectories: [variantsDir] },
    requireVisuals,
  );
}

function readProvenance(root) {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  const sourceDateEpoch = process.env.SOURCE_DATE_EPOCH;
  let committedAt;
  if (sourceDateEpoch === undefined) {
    committedAt = execFileSync("git", ["show", "-s", "--format=%cI", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
  } else {
    const seconds = Number(sourceDateEpoch);
    if (!Number.isSafeInteger(seconds) || seconds < 0) {
      throw new Error("SOURCE_DATE_EPOCH must be a non-negative integer");
    }
    committedAt = new Date(seconds * 1000).toISOString();
  }
  return { commit, committedAt };
}

export function buildAll({
  root = REPO_ROOT,
  tokenFiles,
  catalog,
  variantDirectories,
  swcVars,
  provenance,
  requireVisuals = false,
} = {}) {
  const repoRoot = path.resolve(root);
  const dataRoot = path.join(repoRoot, "packages/design-data");
  const legacyFiles = tokenFiles ?? Object.fromEntries(loadLegacyProjection());
  const swcDirectory = path.join(repoRoot, "node_modules/@adobe/spectrum-wc");
  const variables = swcVars ?? collectSwcVars(swcDirectory);
  if (variables.size === 0) {
    throw new Error(`No --swc-* variables found in ${swcDirectory}`);
  }
  const visualInputs = catalog
    ? normalizeVisualInputs(
        { catalog, variantDirectories: variantDirectories ?? [] },
        requireVisuals,
      )
    : loadVisualInputs({
        catalogFile: path.join(repoRoot, "sdk/wasm-visual/catalog.json"),
        variantsDir: path.join(repoRoot, "sdk/wasm-visual/variants"),
        requireVisuals,
      });
  const dataProvenance = provenance ?? readProvenance(repoRoot);
  const { all, entries: tokens } = buildTokens(legacyFiles, variables);
  const {
    usage,
    live: relationships,
    unmatched,
  } = buildUsage(
    all,
    Object.values(readJsonDirectory(path.join(dataRoot, "relationships"))),
  );
  const visuals = Object.fromEntries(
    Object.entries(readJsonDirectory(path.join(dataRoot, "visuals"))).map(
      ([file, data]) => [file.replace(/\.json$/, ""), data],
    ),
  );
  const visualVariants = visualInputs.visualVariants;
  const components = buildComponents(
    Object.values(readJsonDirectory(path.join(dataRoot, "components"))),
    visualInputs.catalog,
    visuals,
  );
  const bindingCounts = new Map();
  for (const entry of Object.values(usage)) {
    for (const use of entry.usedBy) {
      bindingCounts.set(
        use.component,
        (bindingCounts.get(use.component) ?? 0) + 1,
      );
    }
  }
  for (const component of components) {
    component.bindingCount = bindingCounts.get(component.name) ?? 0;
  }
  const liveTokens = tokens.filter((token) => !token.deprecated);
  const deprecatedTokens = tokens.filter((token) => Boolean(token.deprecated));
  const registry = readJsonDirectory(path.join(dataRoot, "registry"));
  const docs = buildDocs(repoRoot, { components, tokens });
  const tokenTerms = buildTokenTerms(registry);
  const search = [
    ...buildSearch(components, usage, registry),
    ...buildDocsSearch(docs),
  ];
  const archived = components.filter(
    (component) => component.lifecycle?.deprecatedIn,
  ).length;
  const tokensVersion = readJson(
    path.join(repoRoot, "packages/tokens/package.json"),
  ).version;
  const stats = {
    tokens: tokens.length,
    live: liveTokens.length,
    deprecated: deprecatedTokens.length,
    renamed: deprecatedTokens.filter((token) => token.deprecated?.renamed)
      .length,
    components: components.length,
    liveComponents: components.length - archived,
    archived,
    drawn: components.filter((component) => component.hasVisual).length,
    relationships,
    unmatched,
    searchDocs: search.length,
    tokensVersion,
    registryFiles: Object.keys(registry).length,
    registryTerms: Object.values(registry).reduce(
      (count, file) => count + (file.values?.length ?? 0),
      0,
    ),
    drawingUnit: Number.parseFloat(
      liveTokens.find((token) => token.name === "spacing-100").modes.any.value,
    ),
    specRules: docs["spec.json"].rules.length,
    specChapters: docs["spec.json"].groups.reduce(
      (count, group) => count + group.chapters.length,
      0,
    ),
    specSchemas: docs["spec.json"].schemas.length,
    guides: docs["guides.json"].length,
  };
  const publicFiles = buildHubSearchFeeds({
    components,
    liveTokens,
    usage,
    docs,
    aiMarkdown: readFileSync(
      path.join(repoRoot, "docs/site/src/pages/ai.md"),
      "utf8",
    ),
    provenance: dataProvenance,
    tokensVersion,
  });
  const statsFile = { ...stats };
  delete statsFile.unmatched;
  return {
    files: {
      "provenance.json": dataProvenance,
      "tokens.json": liveTokens,
      "tokens-deprecated.json": deprecatedTokens,
      "usage.json": usage,
      "components.json": components,
      "search.json": search,
      "token-terms.json": tokenTerms,
      "visual-variants.json": visualVariants,
      "stats.json": statsFile,
      ...docs,
    },
    publicFiles,
    stats,
  };
}

function writeOutputs(files, publicFiles, check) {
  const outputs = [
    ...Object.entries(files).map(([name, data]) => ({
      label: name,
      target: path.join(OUTPUT_DIR, name),
      data,
    })),
    ...Object.entries(publicFiles).map(([name, data]) => ({
      label: `public/${name}`,
      target: path.join(OUTPUT_DIR, "public", name),
      data,
    })),
  ];
  const stale = [];
  for (const { label, target, data } of outputs) {
    const text = `${JSON.stringify(data)}\n`;
    if (check) {
      if (!existsSync(target) || readFileSync(target, "utf8") !== text) {
        stale.push(label);
      }
    } else {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, text);
    }
  }
  return stale;
}

function run() {
  const flags = new Set(process.argv.slice(2));
  const unknown = [...flags].filter(
    (flag) => flag !== "--check" && flag !== "--require-visuals",
  );
  if (unknown.length > 0) {
    throw new Error(`Unknown build-site-data options: ${unknown.join(", ")}`);
  }

  const { files, publicFiles, stats } = buildAll({
    requireVisuals: flags.has("--require-visuals"),
  });
  const refStatus = checkUnresolvedRefs(stats.unmatched);
  const stale = writeOutputs(files, publicFiles, flags.has("--check"));
  const { unmatched, ...counts } = stats;
  if (flags.has("--check")) {
    if (stale.length > 0) {
      console.error(
        `Stale site data: ${stale.join(", ")}. Run site:build-data.`,
      );
      process.exitCode = 1;
      return;
    }
    console.log("Site data is current.");
  } else {
    console.log(JSON.stringify(counts));
    if (refStatus.resolved.length > 0) {
      console.log(
        `Unresolved relationship $refs dropped to ${unmatched.length}; ${refStatus.resolved.length} baseline entry(s) can be removed from scripts/unresolved-refs-baseline.json.`,
      );
    }
  }
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  run();
}
