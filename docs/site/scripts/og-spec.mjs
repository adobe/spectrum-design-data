// Copyright 2026 Adobe. All rights reserved.
// Social cards for spec chapters: the chapter title over its header illustration (app/drawings/spec).
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { blueprintFrame, CARD } from "./og-blueprint.mjs";

const INK = "#292929";
const PAPER = "#ffffff";
// The bundled font is the only one loaded, so the drawing's mono labels use it too.
const FAMILY = "SourceSans3VF";

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// resvg-js draws the variable font at its lightest weight and ignores `font-weight`, so each
// <text> gets a stroke in its own color: heavier for bold, a hair for regular.
function embolden(markup) {
  return markup.replace(/<text\b([^>]*)>/g, (tag, attrs) => {
    const size = Number(attrs.match(/font-size="([\d.]+)"/)?.[1] ?? 24);
    const bold = /font-weight="(?:700|bold)"/.test(attrs);
    const fill = /class="[^"]*sdd-bg/.test(attrs)
      ? PAPER
      : (attrs.match(/fill="([^"]+)"/)?.[1] ?? INK);
    const width = (size * (bold ? 0.045 : 0.02)).toFixed(2);
    return `<text${attrs} stroke="${fill}" stroke-width="${width}" stroke-linejoin="round">`;
  });
}

// Turns a themable header drawing (currentColor and SWC custom properties) into static SVG
// markup that resvg can draw, nested at the given box.
function drawing(svg, box) {
  const viewBox = svg.match(/viewBox="([^"]+)"/)[1];
  const inner = svg
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "");
  const body = inner
    .replaceAll("currentColor", INK)
    .replaceAll("var(--swc-background-base-color)", PAPER)
    .replaceAll("var(--swc-font-family)", FAMILY)
    .replaceAll("var(--swc-code-font-family-stack)", FAMILY);
  return `<svg x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">${embolden(body)}</svg>`;
}

export function specCardSvg(title, svg) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD.width}" height="${CARD.height}" viewBox="0 0 ${CARD.width} ${CARD.height}">
${blueprintFrame()}
${embolden(`<text x="70" y="100" font-family="${FAMILY}" font-size="26" fill="#6e6e6e">Spectrum Design Data specification</text>
<text x="70" y="160" font-family="${FAMILY}" font-size="56" font-weight="700" fill="${INK}">${escapeXml(title)}</text>`)}
${drawing(svg, { x: 70, y: 190, width: 1060, height: 310 })}
</svg>`;
}

// Writes og/spec/<slug>.png for every chapter that has a header drawing. Returns the count.
export function generateSpecCards({ siteDir, outputDir, fontFile }) {
  const drawingsDir = path.join(siteDir, "app/drawings/spec");
  const feedFile = path.join(siteDir, "generated/public/search-hub.json");
  if (!existsSync(feedFile))
    throw new Error(
      `spec cards need ${feedFile}; run the site data build (moon run site:build-data) first`,
    );
  const feed = JSON.parse(readFileSync(feedFile, "utf8"));
  const titles = new Map(
    feed.records.flatMap((record) => {
      const slug = new URL(record.url).pathname.match(
        /\/spec\/([^/]+)\/$/,
      )?.[1];
      return slug ? [[slug, String(record.pageTitle).split(" · ")[0]]] : [];
    }),
  );
  const cardsDir = path.join(outputDir, "og/spec");
  mkdirSync(cardsDir, { recursive: true });
  let made = 0;
  for (const file of readdirSync(drawingsDir).filter((f) =>
    f.endsWith(".svg"),
  )) {
    const slug = file.slice(0, -".svg".length);
    const title = titles.get(slug);
    if (!title) throw new Error(`spec card: no chapter titled ${slug}`);
    const svg = readFileSync(path.join(drawingsDir, file), "utf8");
    const png = new Resvg(specCardSvg(title, svg), {
      font: { fontFiles: [fontFile], loadSystemFonts: false },
    })
      .render()
      .asPng();
    writeFileSync(path.join(cardsDir, `${slug}.png`), png);
    made++;
  }
  return made;
}
