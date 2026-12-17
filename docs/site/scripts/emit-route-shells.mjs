// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { routeShellPath } from "./route-shell-path.mjs";

const { values } = parseArgs({
  options: { dir: { type: "string" } },
});
const siteDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDir = values.dir
  ? path.resolve(values.dir)
  : path.resolve(siteDir, "../../site");
const template = readFileSync(path.join(outputDir, "index.html"), "utf8");
const feed = JSON.parse(
  readFileSync(path.join(siteDir, "generated/public/search-hub.json"), "utf8"),
);
const seen = new Set();

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function withMetadata(html, record) {
  const title = escapeHtml(record.pageTitle || record.title);
  const description = escapeHtml(
    String(record.description || record.content).slice(0, 160),
  );
  const canonical = escapeHtml(record.url);
  assert.match(html, /<title>[\s\S]*?<\/title>/i, "index.html needs a title");
  let output = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${title}</title>`,
  );
  assert.match(
    output,
    /<meta\s+name="description"[^>]*>/i,
    "index.html needs a description",
  );
  output = output.replace(
    /<meta\s+name="description"[^>]*>/i,
    `<meta name="description" content="${description}" />`,
  );
  const canonicalTag = `<link rel="canonical" href="${canonical}" />`;
  if (/<link\s+rel="canonical"/i.test(output)) {
    output = output.replace(/<link\s+rel="canonical"[^>]*>/i, canonicalTag);
  } else {
    output = output.replace("</head>", `    ${canonicalTag}\n  </head>`);
  }
  assert.ok(
    output.includes(canonicalTag),
    `route shell for ${record.url} needs a canonical URL`,
  );
  return output;
}

let emitted = 0;
for (const record of feed.records) {
  const destination = routeShellPath(record.url, outputDir);
  const relative = path.relative(outputDir, destination);
  assert.equal(seen.has(relative), false, `duplicate route shell: ${relative}`);
  seen.add(relative);
  mkdirSync(path.dirname(destination), { recursive: true });
  writeFileSync(destination, withMetadata(template, record));
  emitted++;
}

console.log(`Emitted ${emitted} route shells in ${outputDir}.`);
