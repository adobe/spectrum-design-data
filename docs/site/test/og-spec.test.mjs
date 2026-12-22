// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { generateSpecCards, specCardSvg } from "../scripts/og-spec.mjs";

const siteDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const fontFile = path.resolve(
  siteDir,
  "../../sdk/plugins/png/src/fonts/SourceSans3VF-Upright.ttf",
);

test("every spec header drawing gets a 1200x630 social card", () => {
  const out = mkdtempSync(path.join(os.tmpdir(), "og-spec-"));
  try {
    const made = generateSpecCards({ siteDir, outputDir: out, fontFile });
    const drawings = readdirSync(
      path.join(siteDir, "app/drawings/spec"),
    ).filter((file) => file.endsWith(".svg"));
    assert.ok(drawings.length > 0);
    assert.equal(made, drawings.length);
    for (const file of drawings) {
      const png = readFileSync(
        path.join(out, "og/spec", file.replace(/\.svg$/, ".png")),
      );
      assert.equal(
        `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`,
        "1200x630",
      );
      assert.ok(png.length < 1_000_000);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("a spec card draws static colors and the escaped chapter title", () => {
  const svg = readFileSync(
    path.join(siteDir, "app/drawings/spec/taxonomy.svg"),
    "utf8",
  );
  const card = specCardSvg("A & B", svg);
  assert.ok(card.includes("A &amp; B"));
  assert.ok(!card.includes("var(--swc"));
  assert.ok(!card.includes("currentColor"));
});

test("a missing data build fails with a message that names the fix", () => {
  const empty = mkdtempSync(path.join(os.tmpdir(), "og-spec-empty-"));
  try {
    assert.throws(
      () => generateSpecCards({ siteDir: empty, outputDir: empty, fontFile }),
      /site data build/,
    );
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test("every wide header drawing has a narrow layout with the same themable colors", () => {
  const dir = path.join(siteDir, "app/drawings/spec");
  const wide = readdirSync(dir).filter((file) => file.endsWith(".svg"));
  for (const file of wide) {
    const narrowPath = path.join(dir, "narrow", file);
    assert.ok(
      existsSync(narrowPath),
      `${file} needs app/drawings/spec/narrow/${file} (this test requires a narrow layout for every header drawing)`,
    );
    const narrow = readFileSync(narrowPath, "utf8");
    assert.ok(
      narrow.includes("currentColor"),
      `${file} narrow draws in currentColor`,
    );
    assert.ok(
      !/#[0-9a-f]{3,6}\b/i.test(narrow),
      `${file} narrow has no literal colors`,
    );
  }
});
