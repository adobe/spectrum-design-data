#!/usr/bin/env node
// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

/**
 * Offline lookup over the Spectrum snapshot in ../references/. Node builtins only, no
 * network. Output is JSON on stdout; errors go to stderr with exit code 1.
 * Usage: node scripts/lookup.mjs help
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const refs = join(dirname(fileURLToPath(import.meta.url)), "..", "references");
const MODE_SETS = ["colorScheme", "scale", "contrast"];
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 200;

class UsageError extends Error {}

/** An argument echoed in an error message, capped so a long input stays readable. */
const clip = (value, max = 80) => {
  const text = String(value);
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

const readText = (rel) => readFileSync(join(refs, rel), "utf-8");
const readJson = (rel) => JSON.parse(readText(rel));
const asString = (v) => (typeof v === "string" ? v : "");

const HELP = `Offline Spectrum lookup (snapshot in references/). Output is JSON.

  primer                          modes, tiers, components, taxonomy (design-data-primer)
  token <name|prefix|filter>      search active tokens (design-data-query / -resolve)
        filter: name=accent-*,colorScheme=dark  (keys: name, colorScheme, scale,
        contrast, state, property; "," = AND, "*" = wildcard)
        flags: --colorScheme dark --scale mobile --contrast high --mode <any mode>
               --limit N (default ${DEFAULT_LIMIT}, max ${MAX_LIMIT})
  component <id>                  declaration (design-data-component)
  component search <query>        find components (design-data-component-search)
        flags: --category <c> --limit N (default 10)
  bindings <component> [state]    token bindings per state, light/desktop
                                  (design-data-component-tokens, view "states")
        flags: --limit N (default 40)
  guideline list                  slug, title, url (design-data-guideline-list)
  guideline <slug>                title and spectrum.adobe.com url (no page content)
  help

Never read references/tokens.tsv whole: it is about 30K tokens.`;

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const key = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      let value = eq === -1 ? undefined : arg.slice(eq + 1);
      if (value === undefined) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) {
          throw new UsageError(`--${clip(key)} needs a value`);
        }
        value = next;
        i++;
      }
      flags[key] = value;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function limitFrom(flags, fallback) {
  if (flags.limit === undefined) return fallback;
  const n = Math.trunc(Number(flags.limit));
  if (!Number.isFinite(n) || n < 1) {
    throw new UsageError(`--limit must be a positive integer`);
  }
  return Math.min(n, MAX_LIMIT);
}

// ── primer ────────────────────────────────────────────────────────────────

const primer = () => readJson("primer.json");

// ── tokens ────────────────────────────────────────────────────────────────

let tokenRows;
/** Rows of tokens.tsv as { name, modes, value }, parsed once. */
function loadTokens() {
  if (tokenRows) return tokenRows;
  tokenRows = readText("tokens.tsv")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf("\t");
      const full = line.slice(0, tab);
      const bracket = full.indexOf("[");
      const modes = {};
      if (bracket !== -1) {
        for (const pair of full.slice(bracket + 1, -1).split(",")) {
          const [k, v] = pair.split("=");
          modes[k] = v;
        }
      }
      return {
        name: bracket === -1 ? full : full.slice(0, bracket),
        modes,
        value: JSON.parse(line.slice(tab + 1)),
      };
    });
  return tokenRows;
}

const globToRegExp = (pattern) =>
  new RegExp(
    `^${pattern
      .split("*")
      .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}$`,
    "i",
  );

const isModeValues = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).length > 0 &&
  Object.entries(value).every(
    ([k, v]) => MODE_SETS.includes(k) && v && typeof v === "object",
  );

/** The shape design-data-query returns for a token: name, value or values, pinned modes. */
function shapeToken(row, modeFlags) {
  const out = { name: row.name };
  let value = row.value;
  if (isModeValues(value)) {
    // A mode that was asked for collapses its set to that single value, like design-data-resolve.
    const sets = Object.entries(value);
    const collapsed = sets.map(([set, byMode]) =>
      modeFlags[set] !== undefined && byMode[modeFlags[set]] !== undefined
        ? [set, byMode[modeFlags[set]], true]
        : [set, byMode, false],
    );
    if (collapsed.length === 1 && collapsed[0][2]) out.value = collapsed[0][1];
    else out.values = Object.fromEntries(collapsed.map(([s, v]) => [s, v]));
  } else {
    out.value = value;
  }
  for (const set of MODE_SETS) if (row.modes[set]) out[set] = row.modes[set];
  return out;
}

function tokenCommand(positional, flags) {
  const query = positional.join(" ").trim();
  if (!query) throw new UsageError("token needs a name, prefix or filter");
  const limit = limitFrom(flags, DEFAULT_LIMIT);

  const modeFlags = {};
  for (const set of MODE_SETS) if (flags[set]) modeFlags[set] = flags[set];
  if (flags.mode) {
    const p = primer();
    const set = MODE_SETS.find((s) => p.modeSets[s].includes(flags.mode));
    if (!set) {
      throw new UsageError(
        `--mode ${clip(flags.mode)} is not a known mode (${MODE_SETS.flatMap(
          (s) => p.modeSets[s],
        ).join(", ")})`,
      );
    }
    modeFlags[set] = flags.mode;
  }

  const filters = [];
  let nameQuery = "";
  if (query.includes("=")) {
    for (const part of query.split(",")) {
      const eq = part.indexOf("=");
      if (eq === -1)
        throw new UsageError(`bad filter "${clip(part)}": use key=value`);
      const key = part.slice(0, eq).trim();
      const value = part.slice(eq + 1).trim();
      if (key === "name") nameQuery = value;
      else if (MODE_SETS.includes(key)) modeFlags[key] = value;
      else if (key === "state" || key === "property")
        filters.push([key, value]);
      else {
        throw new UsageError(
          `filter key "${clip(key)}" is not available offline (name, colorScheme, scale, contrast, state, property); use the bindings command for a component, or the MCP design-data-query tool`,
        );
      }
    }
  } else {
    nameQuery = query;
  }

  let rows = loadTokens().filter((row) =>
    Object.entries(modeFlags).every(
      ([set, want]) => row.modes[set] === undefined || row.modes[set] === want,
    ),
  );
  for (const [key, value] of filters) {
    const re = globToRegExp(value.includes("*") ? value : `*${value}*`);
    if (key === "state") {
      const seg = new RegExp(
        `(^|-)${value.replace(/[.+?^${}()|[\]\\*]/g, "\\$&")}(-|$)`,
        "i",
      );
      rows = rows.filter((r) => seg.test(r.name));
    } else {
      rows = rows.filter((r) => re.test(r.name));
    }
  }

  let matchedBy = "all";
  if (nameQuery) {
    const lower = nameQuery.toLowerCase();
    if (nameQuery.includes("*")) {
      const re = globToRegExp(nameQuery);
      rows = rows.filter((r) => re.test(r.name));
      matchedBy = "glob";
    } else {
      const exact = rows.filter((r) => r.name.toLowerCase() === lower);
      const prefix = rows.filter((r) => r.name.toLowerCase().startsWith(lower));
      const contains = rows.filter((r) => r.name.toLowerCase().includes(lower));
      if (exact.length) [rows, matchedBy] = [exact, "exact"];
      else if (prefix.length) [rows, matchedBy] = [prefix, "prefix"];
      else [rows, matchedBy] = [contains, "substring"];
    }
  }

  rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const shown = rows.slice(0, limit);
  const out = {
    total: rows.length,
    shown: shown.length,
    matchedBy,
    tokens: shown.map((r) => shapeToken(r, modeFlags)),
  };
  if (rows.length === 0) {
    out.note =
      "Not in the active snapshot. The snapshot omits deprecated tokens, so this name may be deprecated or renamed; it may also be a typo (try a shorter prefix, or `token '*part*'`). The MCP design-data-query tool lists deprecated tokens.";
  } else if (matchedBy === "prefix" || matchedBy === "substring") {
    out.note = `No token is named exactly "${nameQuery}" in the active snapshot; these are ${matchedBy} matches. If you meant that exact name it may be deprecated (the snapshot omits deprecated tokens).`;
  }
  if (rows.length > shown.length) {
    out.hint = `Showing ${shown.length} of ${rows.length}. Narrow the query (colorScheme=, scale=, a longer prefix) instead of raising --limit.`;
  }
  return out;
}

// ── components ────────────────────────────────────────────────────────────

const componentIds = () => readJson("components/index.json").map((r) => r[0]);

function assertId(id, what) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) {
    throw new UsageError(`Invalid ${what} id: "${clip(id)}"`);
  }
}

function loadComponent(id) {
  assertId(id, "component");
  const rel = `components/${id}.json`;
  if (existsSync(join(refs, rel))) return readJson(rel);
  const inPrimer = primer().components.includes(id);
  if (inPrimer) {
    return {
      id,
      declared: false,
      note: "A taxonomy value tokens use, but the data has no component declaration for it.",
    };
  }
  const near = componentIds().filter((c) => c.includes(id) || id.includes(c));
  throw new UsageError(
    `Not found: "${clip(id)}" in components. Use \`component search <query>\` or \`primer\` for component ids.` +
      (near.length ? ` Similar: ${near.slice(0, 8).join(", ")}.` : ""),
  );
}

const STOPWORDS = new Set(
  "the and for from with that this are was has have can any into your you not but all use".split(
    " ",
  ),
);
const queryWords = (q) => [
  ...new Set(
    q
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w)),
  ),
];
const wordIndex = (text, word) =>
  text.search(new RegExp(`(^|[^a-z0-9])${word}`));
function snippetAround(text, index) {
  const start = Math.max(0, index - 60);
  const slice = text.slice(start, start + 200).replace(/\s+/g, " ");
  return (start > 0 ? "…" : "") + slice.trim();
}

/** design-data-component-search over name and description (the snapshot has no doc text). */
function searchComponents(query, { category, limit = 10 }) {
  const words = queryWords(query);
  if (!words.length) return [];
  const phrase = query.trim().toLowerCase();
  const docs = componentIds().map((id) => loadComponent(id));
  const hostsOf = new Map();
  for (const doc of docs) {
    for (const part of doc.anatomy ?? []) {
      if (!part.component || part.component === doc.name) continue;
      hostsOf.set(part.component, [
        ...new Set([...(hostsOf.get(part.component) ?? []), doc.name]),
      ]);
    }
  }
  const scored = [];
  for (const doc of docs) {
    const componentCategory = doc.meta?.category ?? "uncategorized";
    if (category && componentCategory !== category) continue;
    const id = asString(doc.name);
    const displayName = asString(doc.displayName) || id;
    const name = displayName.toLowerCase();
    const description = asString(doc.description);
    const descriptionLower = description.toLowerCase();
    const hits = words.filter((w) =>
      [name, descriptionLower].some((f) => wordIndex(f, w) >= 0),
    );
    if (!hits.length) continue;
    const inDescription = hits
      .map((w) => wordIndex(descriptionLower, w))
      .filter((i) => i >= 0);
    const snippet = snippetAround(
      description,
      inDescription.length ? Math.min(...inDescription) : 0,
    );
    const tier =
      name === phrase || words.includes(name)
        ? 0
        : hits.some((w) => wordIndex(name, w) >= 0)
          ? 1
          : 2;
    scored.push({
      all: hits.length === words.length,
      tier,
      count: hits.length,
      result: {
        id,
        displayName,
        category: componentCategory,
        snippet,
        ...(doc.subcomponent === true && { subcomponent: true }),
        ...(hostsOf.has(id) && { usedIn: hostsOf.get(id) }),
      },
    });
  }
  const pool = scored.some((s) => s.all) ? scored.filter((s) => s.all) : scored;
  return pool
    .sort((a, b) => a.tier - b.tier || b.count - a.count)
    .slice(0, limit)
    .map((s) => s.result);
}

function componentCommand(positional, flags) {
  if (positional[0] === "search") {
    const query = positional.slice(1).join(" ").trim();
    if (!query) throw new UsageError("component search needs a query");
    const results = searchComponents(query, {
      category: flags.category,
      limit: limitFrom(flags, 10),
    });
    return { results, total: results.length };
  }
  if (positional.length !== 1) {
    throw new UsageError(
      "component needs one id, or `component search <query>`",
    );
  }
  return loadComponent(positional[0]);
}

// ── bindings ──────────────────────────────────────────────────────────────

function bindingsCommand(positional, flags) {
  const [id, state] = positional;
  if (!id || positional.length > 2) {
    throw new UsageError("bindings needs <component> [state]");
  }
  assertId(id, "component");
  const limit = limitFrom(flags, 40);
  const file = `bindings/${id}.json`;
  if (!existsSync(join(refs, file))) {
    if (primer().components.includes(id)) {
      return {
        component: id,
        view: "states",
        total: 0,
        rows: [],
        note: `No token bindings for "${id}" in the snapshot (the data has none, or it is a taxonomy value with no declaration).`,
      };
    }
    throw new UsageError(
      `No bindings for "${id}". Use \`component search <query>\` or \`primer\` for component ids.`,
    );
  }
  const view = readJson(file);
  let rows = view.rows;
  const out = { ...view };
  const stateColumns = [
    ...new Set(
      rows.flatMap((r) =>
        Object.keys(r).filter(
          (k) =>
            ![
              "context",
              "part",
              "attribute",
              "property",
              "default",
              "disabled",
            ].includes(k),
        ),
      ),
    ),
  ];
  out.states = stateColumns;
  if (state) {
    if (
      state !== "default" &&
      state !== "disabled" &&
      !stateColumns.includes(state)
    ) {
      out.rows = [];
      out.total = 0;
      out.note = `No row has state "${state}". States with bindings: ${
        stateColumns.join(", ") || "none"
      } (plus default and disabled). A state not listed in a row uses its default.`;
      return out;
    }
    rows = rows
      .filter((r) => r[state] !== undefined)
      .map(({ context, part, attribute, property, [state]: value }) => ({
        context,
        ...(part !== undefined && { part }),
        ...(attribute !== undefined && { attribute }),
        ...(property !== undefined && { property }),
        [state]: value,
      }));
    out.state = state;
  }
  out.total = rows.length;
  out.shown = Math.min(rows.length, limit);
  out.rows = rows.slice(0, limit);
  if (rows.length > limit) {
    out.hint = `Showing ${limit} of ${rows.length}. Pass a state, or raise --limit.`;
  }
  return out;
}

// ── guidelines ────────────────────────────────────────────────────────────

/** Only spectrum.adobe.com links are public; the index also holds intranet and staging hosts. */
const isPublicUrl = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "spectrum.adobe.com";
  } catch {
    return false;
  }
};

const NO_PUBLIC_LINK =
  "No public link is available for this guideline (the source is not on spectrum.adobe.com). Give the title only, or use the MCP design-data-guideline tool.";

function publicEntry({ slug, title, url }) {
  return isPublicUrl(url)
    ? { slug, title, url }
    : { slug, title, public: false };
}

function guidelineCommand(positional) {
  const index = readJson("guidelines/index.json");
  const [first] = positional;
  if (first === undefined)
    throw new UsageError("guideline needs `list` or a slug");
  if (first === "list" && positional.length === 1) {
    const guidelines = index.map(publicEntry);
    const hidden = guidelines.filter((g) => g.public === false).length;
    return {
      guidelines,
      total: guidelines.length,
      ...(hidden && {
        note: `${hidden} entries have public: false and no url: no public link is available for them.`,
      }),
    };
  }
  assertId(first, "guideline");
  const hit = index.find((g) => g.slug === first);
  if (!hit) {
    const near = index
      .filter((g) => g.slug.includes(first))
      .map((g) => g.slug)
      .slice(0, 8);
    throw new UsageError(
      `Not found: "${clip(first)}" in guidelines. Run \`guideline list\`.` +
        (near.length ? ` Similar: ${near.join(", ")}.` : ""),
    );
  }
  const entry = publicEntry(hit);
  return {
    ...entry,
    note:
      entry.public === false
        ? NO_PUBLIC_LINK
        : "The snapshot has no guideline page content. Open the url, or use the MCP design-data-guideline tool.",
  };
}

// ── main ──────────────────────────────────────────────────────────────────

function run(argv) {
  const [command, ...rest] = argv;
  if (command === undefined || command === "help" || command === "--help") {
    return HELP;
  }
  const { positional, flags } = parseArgs(rest);
  switch (command) {
    case "primer":
      return primer();
    case "token":
      return tokenCommand(positional, flags);
    case "component":
      return componentCommand(positional, flags);
    case "bindings":
      return bindingsCommand(positional, flags);
    case "guideline":
      return guidelineCommand(positional);
    default:
      throw new UsageError(`Unknown command "${clip(command)}". Run \`help\`.`);
  }
}

try {
  const result = run(process.argv.slice(2));
  process.stdout.write(
    typeof result === "string" ? `${result}\n` : `${JSON.stringify(result)}\n`,
  );
} catch (err) {
  process.stderr.write(`lookup: ${err.message}\n`);
  process.exitCode = 1;
}
