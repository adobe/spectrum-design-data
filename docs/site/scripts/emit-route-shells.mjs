// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { routeShellPath } from "./route-shell-path.mjs";
import { CANONICAL_SITE_ORIGIN } from "./site-config.mjs";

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

const DEFAULT_SOCIAL_IMAGE = `${CANONICAL_SITE_ORIGIN}/og-default.png`;

function socialImage(record) {
  const { pathname } = new URL(record.url);
  for (const kind of ["components", "spec"]) {
    const slug = pathname.match(new RegExp(`/${kind}/([^/]+)/$`))?.[1];
    if (slug && existsSync(path.join(outputDir, `og/${kind}/${slug}.png`)))
      return `${CANONICAL_SITE_ORIGIN}/og/${kind}/${slug}.png`;
  }
  return DEFAULT_SOCIAL_IMAGE;
}

function socialTags({ title, description, canonical, image }) {
  const meta = (attr, name, content) =>
    `    <meta ${attr}="${name}" content="${content}" />`;
  return [
    meta("property", "og:title", title),
    meta("property", "og:description", description),
    meta("property", "og:url", canonical),
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", "Spectrum Design Data"),
    meta("property", "og:image", image),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", title),
    meta("name", "twitter:description", description),
    meta("name", "twitter:image", image),
  ].join("\n");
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
  output = output
    .replace(/\s*<meta\s+(?:property="og:|name="twitter:)[^>]*>/gi, "")
    .replace(
      "</head>",
      () =>
        `${socialTags({ title, description, canonical, image: socialImage(record) })}
  </head>`,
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
