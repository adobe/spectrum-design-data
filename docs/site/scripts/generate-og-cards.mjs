// Copyright 2026 Adobe. All rights reserved.
import { execFile } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { promisify } from "node:util";
import { Resvg } from "@resvg/resvg-js";

const run = promisify(execFile);
const { values } = parseArgs({ options: { dir: { type: "string" } } });
const siteDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const repoRoot = path.resolve(siteDir, "../..");
const outputDir = values.dir
  ? path.resolve(values.dir)
  : path.resolve(repoRoot, "site");
const dataRoot = path.join(repoRoot, "packages/design-data");
const font = path.join(
  repoRoot,
  "sdk/plugins/png/src/fonts/SourceSans3VF-Upright.ttf",
);
const cli =
  process.env.DESIGN_DATA_BIN ||
  path.join(
    process.env.CARGO_TARGET_DIR || path.join(repoRoot, "sdk/target"),
    "debug/design-data",
  );
if (!existsSync(cli)) {
  throw new Error(`design-data CLI not found at ${cli}; run sdk:build first`);
}

const CARD = { width: 1200, height: 630 };
const PANEL = { x: 80, y: 70, width: 1040, height: 470 };
const PREVIEW_BOX = { width: 760, height: 330 };
const MARK =
  '<path fill="#eb1000" d="m297.58 444.05-36.45-101.4h-91.46l76.87-193.53 116.65 294.93h138.52L316.8 0H186.23L0 444.05Z"/>';

function pngSize(buffer) {
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function cardSvg(preview) {
  const { width, height } = pngSize(preview);
  const scale = Math.min(
    PREVIEW_BOX.width / width,
    PREVIEW_BOX.height / height,
  );
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const x = Math.round(PANEL.x + (PANEL.width - w) / 2);
  const y = Math.round(PANEL.y + (PANEL.height - h) / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${CARD.width}" height="${CARD.height}" viewBox="0 0 ${CARD.width} ${CARD.height}">
<rect width="${CARD.width}" height="${CARD.height}" fill="#f5f5f5"/>
<rect x="${PANEL.x}" y="${PANEL.y}" width="${PANEL.width}" height="${PANEL.height}" rx="24" fill="#ffffff"/>
<image x="${x}" y="${y}" width="${w}" height="${h}" xlink:href="data:image/png;base64,${preview.toString("base64")}"/>
<g transform="translate(80 565) scale(0.07)">${MARK}</g>
<rect y="618" width="${CARD.width}" height="12" fill="#eb1000"/>
</svg>`;
}

const slugs = readdirSync(path.join(dataRoot, "visuals"))
  .filter((file) => file.endsWith(".json"))
  .map((file) => file.slice(0, -".json".length))
  .sort();
const cardsDir = path.join(outputDir, "og/components");
mkdirSync(cardsDir, { recursive: true });
const tmp = await mkdtemp(path.join(os.tmpdir(), "og-cards-"));

async function render(slug) {
  const previewFile = path.join(tmp, `${slug}.png`);
  try {
    await run(
      cli,
      [
        "render",
        slug,
        "--path",
        dataRoot,
        "--format",
        "png",
        "--pixel-ratio",
        "4",
        "--font",
        font,
        "-o",
        previewFile,
      ],
      { cwd: repoRoot },
    );
    const card = new Resvg(cardSvg(readFileSync(previewFile)), {
      font: { loadSystemFonts: false },
    }).render();
    writeFileSync(path.join(cardsDir, `${slug}.png`), card.asPng());
    return true;
  } catch (error) {
    console.warn(
      `og card skipped for ${slug}: ${String(error.stderr || error.message)
        .trim()
        .split("\n")
        .slice(-2)
        .join(" | ")}`,
    );
    return false;
  }
}

let next = 0;
let made = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < slugs.length) {
      if (await render(slugs[next++])) made++;
    }
  }),
);
await rm(tmp, { recursive: true, force: true });
console.log(`Generated ${made} of ${slugs.length} component social cards.`);
if (made < slugs.length) {
  console.error(`${slugs.length - made} og card(s) failed to render.`);
  process.exitCode = 1;
}
