// Copyright 2026 Adobe. All rights reserved.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sheetUrl } from "./urls.mjs";

const SITE_DIR = path.resolve(
  fileURLToPath(new URL("../..", import.meta.url)),
);
const route = (scene, scheme = "light", detail) =>
  sheetUrl(scene, detail, scheme);

export const scenarios = [
  {
    name: "shell",
    async run({ page, open, expect, base }) {
      for (const width of [1440, 375]) {
        await page.setViewportSize({ width, height: 900 });
        for (const scheme of ["light", "dark"]) {
          for (const scene of ["home", "ai"]) {
            await open(route(scene, scheme));
            await page.waitForSelector("[data-site-root] main");
            await page.waitForTimeout(600);
            const tabs = await page
              .locator("[data-site-root] swc-tab")
              .allInnerTexts();
            expect(
              tabs.map((tab) => tab.trim()).join("|") ===
                "Overview|Components|Tokens|Vocabulary|Platforms|Guides and tools|AI setup|Specification",
              `tab labels at ${width} ${scheme}: ${tabs.join("|")}`,
            );
            const text = await page.locator("[data-site-root] main").innerText();
            for (const noise of [/\b0\d\b/, /\b[A-Z]{3}-\d/, /Sheet \d+ of/]) {
              expect(
                !noise.test(text),
                `${scene} at ${width} ${scheme} has no ${noise}`,
              );
            }
          }
        }
      }

      await page.setViewportSize({ width: 1440, height: 900 });
      await open(route("home"));
      await page.waitForSelector('[data-site-root] [role="button"]');
      await page
        .locator('[data-site-root] [role="button"]', {
          hasText: "Tokens and modes",
        })
        .click();
      await page.waitForTimeout(300);
      const explanation = await page
        .locator('[data-site-root] section[aria-label="Layer explanation"]')
        .innerText();
      expect(
        explanation.includes("Tokens and modes"),
        "clicking Tokens and modes shows its explanation",
      );
      await page
        .locator(
          '[data-site-root] section[aria-label="Layer explanation"] swc-button',
        )
        .click();
      await page.waitForTimeout(800);
      expect(
        new URL(page.url()).pathname.includes("/tokens/"),
        "the tokens layer action opens Tokens",
      );

      await open("tokens/blue-1000/");
      await page.waitForSelector("[data-site-token-list]");
      expect(
        new URL(page.url()).pathname ===
          new URL("tokens/blue-1000/", base).pathname &&
          (await page
            .locator('[data-site-root] section[aria-label^="Token "] h2')
            .innerText()) === "blue-1000",
        "an unlisted token URL restores the blue-1000 detail",
      );

      const spec = JSON.parse(
        readFileSync(path.join(SITE_DIR, "generated/spec.json"), "utf8"),
      );
      const docCount = spec.schemas.filter(
        (schema) => schema.kind === "schema",
      ).length;
      const tokenTypeCount = spec.schemas.filter(
        (schema) => schema.kind === "token-type",
      ).length;
      const valueTypeCount = spec.schemas.filter(
        (schema) => schema.kind === "value-type",
      ).length;
      const expectedSchemaSummary = `${spec.schemas.length} JSON Schemas (${docCount} document schemas, ${tokenTypeCount} token types, ${valueTypeCount} value types).`;
      await open("spec/schemas/");
      await page.waitForFunction(
        (summary) =>
          document
            .querySelector("[data-site-root] main")
            ?.textContent?.includes(summary),
        expectedSchemaSummary,
      );
      const schemaLink = page
        .locator(
          '[data-site-root] main a[href^="https://opensource.adobe.com/spectrum-design-data/schemas/"]',
        )
        .first();
      await schemaLink.waitFor();
      const schemaHref = await schemaLink.getAttribute("href");
      expect(schemaHref !== null, "schema $id links to its hosted JSON");
      expect(
        (await schemaLink.getAttribute("target")) === "_blank",
        "schema $id opens in a new tab",
      );
      const localSchemaPath = new URL(schemaHref).pathname.slice(
        new URL(base).pathname.length,
      );
      const response = await page.request.get(
        new URL(localSchemaPath, base).href,
      );
      expect(response.status() === 200, "hosted schema URL returns HTTP 200");
      const schema = await response.json();
      expect(
        schema.$id === schemaHref,
        "hosted schema response matches its linked $id",
      );

      await open(route("ai"));
      await page.waitForSelector("[data-site-root] swc-button");
      await page
        .locator("[data-site-root] swc-button", { hasText: "Copy config" })
        .first()
        .click();
      await page.waitForTimeout(300);
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      expect(
        copied.includes("mcpServers") || copied.includes('"servers"'),
        "Copy config copies the MCP config",
      );
    },
  },
];
