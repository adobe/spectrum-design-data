// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Turns a spec sheet (and changelog) into `use_figma` payloads: JavaScript an agent sends to
// the Figma MCP, one call per file, in order. `use_figma` keeps no state between calls and has
// no UI, so every payload carries the renderer core (code.js without its plugin shell) plus the
// slice of the sheet it draws. The sheet is built under a "(building)" name by the first
// payload and takes its final name in the last one, so a failed run keeps the previous render.
//
// Usage: node payloads.mjs <sheet.json> [--changelog <file>] [--pages Layout,Color] -o <dir>

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
/** `use_figma` accepts 50,000 characters of code; keep a margin for the call wrapper. */
export const LIMIT = 44000;

/** code.js minus the desktop plugin shell and full-line comments. */
export function coreSource(
  source = readFileSync(join(here, "code.js"), "utf8"),
) {
  const begin = source.indexOf("// shell:begin");
  const end = source.indexOf("// shell:end");
  if (begin < 0 || end < begin) throw new Error("code.js has no shell markers");
  return (source.slice(0, begin) + source.slice(end + "// shell:end".length))
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n")
    .replace(/\n{2,}/g, "\n");
}

const pick = (o, keys) =>
  Object.fromEntries(
    keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]),
  );

const NODE_KEYS = [
  "part",
  "kind",
  "x",
  "y",
  "w",
  "h",
  "fill",
  "stroke",
  "stroke_width",
  "radius",
  "radii",
  "text",
  "font_size",
  "font_weight",
  "color",
  "icon",
  "rotation",
];

/** A block reduced to the fields the renderer reads (see code.js). */
export function slimBlock(b) {
  const r = b.render;
  return {
    title: b.title,
    titleSource: b.titleSource,
    badges: b.badges,
    rows: b.rows.map((row) => ({
      conditions: row.conditions,
      items: row.items.map((i) => ({
        marker: i.marker,
        label: i.label,
        source: i.source,
        token: { name: i.token.name },
        values: i.values,
      })),
    })),
    render: r && {
      view: r.view,
      request: { options: pick(r.request.options, ["staticColor"]) },
      scene: {
        nodes: r.scene.nodes.map((n) => pick(n, NODE_KEYS)),
        measurements: (r.scene.measurements ?? []).map((m) => ({
          ...pick(m, ["kind", "x", "y", "w", "h"]),
          token: { value: m.token.value },
        })),
      },
      markers: r.markers,
      measurements: r.measurements.map((m) => pick(m, ["index", "label"])),
    },
  };
}

/** A gallery's items reduced to titles and the scene nodes their cells draw. */
const slimGallery = (b) =>
  b.kind === "gallery"
    ? {
        items: b.items.map((i) => ({
          title: i.title,
          render: {
            view: i.render.view,
            scene: {
              nodes: i.render.scene.nodes.map((n) => pick(n, NODE_KEYS)),
            },
          },
        })),
      }
    : {};

/** A section reduced to what its frame draws. */
export function slimSection(s) {
  return {
    ...pick(s, ["key", "title"]),
    blocks: s.blocks
      .filter((b) => b.kind !== "diagram")
      .map((b) => ({
        ...slimGallery(b),
        ...pick(b, [
          "kind",
          "id",
          "title",
          "paragraphs",
          "bullets",
          "do",
          "dont",
          "columns",
          "rows",
          "hint",
          "caption",
          "columns",
          "cell",
        ]),
      })),
  };
}

/** A section's blocks in the pieces code.js draws (`splitBlocks`): the payload unit. */
function sectionPieces(section) {
  const chunk = 25;
  return section.blocks.flatMap((b) => {
    if (b.kind === "table" && b.rows.length > chunk) {
      const out = [];
      for (let i = 0; i < b.rows.length; i += chunk)
        out.push({
          ...b,
          title: i ? b.title + " (continued)" : b.title,
          rows: b.rows.slice(i, i + chunk),
        });
      return out;
    }
    if (b.kind !== "gallery" || b.items.length <= b.columns) return [b];
    const rows = [];
    for (let i = 0; i < b.items.length; i += b.columns)
      rows.push(b.items.slice(i, i + b.columns));
    return rows.map((items, i) =>
      i ? { ...b, title: "", caption: undefined, items } : { ...b, items },
    );
  });
}

/** A changelog reduced to what the changelog frame lists; commits without entries drop out. */
export function slimChangelog(c) {
  return {
    baseline: c.baseline ? { release: c.baseline.release } : null,
    releases: c.releases.map((r) => ({
      ...pick(r, ["version", "bump", "release", "date"]),
      commits: r.commits
        .filter((cm) => cm.entries.length)
        .map((cm) => ({
          date: cm.date,
          source: pick(cm.source, [
            "type",
            "number",
            "title",
            "sha",
            "subject",
          ]),
          entries: cm.entries.map((e) => ({ class: e.class })),
        })),
    })),
  };
}

/** The changelog as pieces drawn in order, newest release first, so none outgrows a payload. */
export function changelogPieces(c, budget) {
  const version = c.releases.length
    ? c.releases[c.releases.length - 1].version
    : "";
  const pieces = [];
  for (const rel of c.releases.slice().reverse()) {
    const groups = [[]];
    let size = 0;
    for (const cm of rel.commits) {
      const n = JSON.stringify(cm).length;
      if (size + n > budget && groups.at(-1).length) {
        groups.push([]);
        size = 0;
      }
      groups.at(-1).push(cm);
      size += n;
    }
    groups.forEach((commits, i) =>
      pieces.push({
        baseline: c.baseline,
        version,
        releases: [{ ...rel, commits, ...(i ? { cont: true } : {}) }],
      }),
    );
  }
  return pieces.length
    ? pieces
    : [{ baseline: c.baseline, version, releases: [] }];
}

const json = (v) => JSON.stringify(v);

function callSource(c) {
  switch (c.fn) {
    case "begin":
      return `results.push(await beginSheet(META, ${json(c.pages)}));`;
    case "changelog":
      return `results.push(await appendChangelog(META, ${json(c.data)}${c.more ? ", true" : ""}));`;
    case "section":
      return `results.push(await appendSection(META, ${json(c.section)}${c.more ? ", true" : ""}));`;
    case "blocks":
      return `results.push(await appendBlocks(META, ${json(c.page)}, ${json(c.blocks)}));`;
    default:
      return "results.push(await finishSheet(META));";
  }
}

const describe = (c) =>
  c.fn === "section"
    ? `section ${c.section.key}${c.more ? " (more)" : ""}`
    : c.fn === "blocks"
      ? `blocks ${c.page} x${c.blocks.length}`
      : c.fn;

/**
 * Payloads for one sheet. `pages` limits the pages drawn (default all). Each payload is
 * `{ code, steps, chars }`; run them in order, one `use_figma` call each.
 */
export function buildPayloads({ sheet, changelog, pages, limit = LIMIT }) {
  const core = coreSource();
  const drawn = sheet.pages.filter((p) => !pages || pages.includes(p.title));
  const meta = {
    ...pick(sheet, ["displayName", "size", "block", "datasetRevision"]),
    pages: drawn.map((p) => ({ title: p.title })),
  };
  const head = `${core}\nconst META = ${json(meta)};\nconst results = [];\n`;
  const tail = "return results;\n";
  const base = head.length + tail.length;
  const sizeOf = (calls) =>
    base + calls.reduce((n, c) => n + callSource(c).length + 1, 0);

  const units = [{ fn: "begin", pages: drawn.map((p) => p.title) }];
  if (changelog)
    changelogPieces(slimChangelog(changelog), limit - base - 1000).forEach(
      (data, i) => units.push({ fn: "changelog", more: i > 0, data }),
    );
  for (const p of drawn)
    for (const b of p.blocks)
      units.push({ fn: "blocks", page: p.title, blocks: [slimBlock(b)] });
  // Sections follow the pages, in sheet order; a page subset draws none (as in code.js).
  if (!pages)
    for (const s of sheet.sections ?? [])
      sectionPieces(slimSection(s)).forEach((b, i) =>
        units.push({
          fn: "section",
          more: i > 0,
          section: { ...pick(s, ["key", "title"]), blocks: [b] },
        }),
      );
  units.push({ fn: "finish" });

  const payloads = [];
  let calls = [];
  const flush = () => {
    if (!calls.length) return;
    const body = calls.map(callSource).join("\n");
    payloads.push({
      code: `${head}${body}\n${tail}`,
      steps: calls.map(describe),
      chars: sizeOf(calls),
    });
    calls = [];
  };
  for (const u of units) {
    const last = calls[calls.length - 1];
    const merged =
      u.fn === "blocks" && last?.fn === "blocks" && last.page === u.page
        ? [
            ...calls.slice(0, -1),
            { ...last, blocks: [...last.blocks, ...u.blocks] },
          ]
        : [...calls, u];
    if (sizeOf(merged) <= limit) {
      calls = merged;
      continue;
    }
    flush();
    if (sizeOf([u]) > limit)
      throw new Error(
        `${describe(u)} alone is ${sizeOf([u])} characters; the limit is ${limit}`,
      );
    calls = [u];
  }
  flush();
  return payloads;
}

function main(argv) {
  const args = { out: null, changelog: null, pages: null, sheet: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-o") args.out = argv[++i];
    else if (a === "--changelog") args.changelog = argv[++i];
    else if (a === "--pages") args.pages = argv[++i].split(",");
    else args.sheet = a;
  }
  if (!args.sheet || !args.out)
    throw new Error(
      "usage: payloads.mjs <sheet.json> [--changelog f] [--pages a,b] -o <dir>",
    );
  const read = (p) => JSON.parse(readFileSync(p, "utf8"));
  const sheet = read(args.sheet);
  const payloads = buildPayloads({
    sheet,
    changelog: args.changelog ? read(args.changelog) : null,
    pages: args.pages,
  });
  mkdirSync(args.out, { recursive: true });
  const files = payloads.map((p, i) => {
    const file = `${sheet.component}-${String(i + 1).padStart(2, "0")}.js`;
    writeFileSync(join(args.out, file), p.code);
    return { file, chars: p.chars, steps: p.steps };
  });
  writeFileSync(
    join(args.out, `${sheet.component}.manifest.json`),
    JSON.stringify(
      {
        component: sheet.component,
        displayName: sheet.displayName,
        limit: LIMIT,
        payloads: files,
      },
      null,
      2,
    ) + "\n",
  );
  console.error(
    `wrote ${files.length} payload(s) for ${sheet.component} to ${args.out}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main(process.argv.slice(2));
