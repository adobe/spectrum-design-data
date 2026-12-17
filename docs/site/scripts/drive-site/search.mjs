// Copyright 2026 Adobe. All rights reserved.
// QB-7: one shortcut, a few letters, and Enter reach any sheet; Back returns; compare opens one dialog.
import { sheetUrl } from "./urls.mjs";

const QB = (scene, colorScheme = "light") =>
  sheetUrl(scene, undefined, colorScheme);
const mod = process.platform === "darwin" ? "Meta" : "Control";

async function dialogChrome(page) {
  return page.locator("[data-site-search]").evaluate((el) => {
    const cs = getComputedStyle(el);
    const backdrop = getComputedStyle(el, "::backdrop");
    return {
      width: cs.borderTopWidth,
      style: cs.borderTopStyle,
      color: cs.borderTopColor,
      backdropColor: backdrop.backgroundColor,
    };
  });
}

async function search(page, query) {
  await page.keyboard.press(`${mod}+k`);
  await page.waitForSelector("[data-site-search] [role=combobox]");
  await page.keyboard.type(query);
  await page.waitForTimeout(400);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
}

export const scenarios = [
  {
    name: "search",
    async run({ page, open, expect, perfMode, perf }) {
      await open(QB("home"));
      await page.waitForSelector("[data-site-root] main");
      await page.waitForTimeout(800);
      const lightShortcutBg = await page
        .locator('[data-site-shortcut][data-variant="subtle"] kbd')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(
        lightShortcutBg !== "rgba(0, 0, 0, 0)" &&
          lightShortcutBg !== "transparent",
        `keyboard shortcut caps have a subtle background in light mode (got ${lightShortcutBg})`,
      );
      await page.keyboard.press(`${mod}+k`);
      await page.waitForSelector("[data-site-search] [role=combobox]");
      const lightChrome = await dialogChrome(page);
      expect(
        lightChrome.style === "solid" &&
          lightChrome.width === "1px" &&
          lightChrome.color !== "rgba(0, 0, 0, 0)" &&
          lightChrome.color !== "transparent",
        `search dialog has a subtle border in light mode (got ${JSON.stringify(lightChrome)})`,
      );
      expect(
        lightChrome.backdropColor !== "rgba(0, 0, 0, 0)" &&
          lightChrome.backdropColor !== "transparent",
        `search dialog has a subtle scrim in light mode (got ${JSON.stringify(lightChrome)})`,
      );
      await page.keyboard.press("Escape");
      await open(QB("home", "dark"));
      await page.waitForSelector("[data-site-root] main");
      await page.keyboard.press(`${mod}+k`);
      await page.waitForSelector("[data-site-search] [role=combobox]");
      const darkChrome = await dialogChrome(page);
      expect(
        darkChrome.width === "0px" || darkChrome.color === "rgba(0, 0, 0, 0)",
        `search dialog has no visible border in dark mode (got ${JSON.stringify(darkChrome)})`,
      );
      expect(
        darkChrome.backdropColor === "rgba(0, 0, 0, 0)",
        `search dialog has no tinted scrim in dark mode (got ${JSON.stringify(darkChrome)})`,
      );
      await page.keyboard.press("Escape");
      await open(QB("home"));
      await page.waitForSelector("[data-site-root] main");
      await search(page, "slider");
      expect(
        (await page.locator("[data-site-root] main h1").innerText()).trim() ===
          "Slider",
        "slider opens the Slider blueprint",
      );
      await search(page, "accent-background-color-hover");
      expect(
        (await page
          .locator('[data-site-root] section[aria-label^="Token "] h2')
          .innerText()) === "accent-background-color-hover",
        "a token name opens it on Tokens",
      );
      await search(page, "mcp.json");
      expect(
        new URL(page.url()).pathname.includes("/ai/"),
        "mcp.json opens AI setup",
      );
      await page.goBack();
      await page.waitForTimeout(800);
      expect(
        new URL(page.url()).pathname.includes("/tokens/"),
        "Back returns to the token",
      );
      if (perfMode) {
        await open(QB("home"));
        await page.waitForTimeout(2500);
        await page.keyboard.press(`${mod}+k`);
        await page.waitForSelector("[data-site-search] [role=combobox]");
        await page.waitForTimeout(1000);
        const times = [];
        for (const q of [
          "b",
          "bu",
          "but",
          "butt",
          "butto",
          "button",
          "blue",
          "#274dea",
          "32px",
          "spacing icon label",
        ]) {
          await page.locator("[data-site-search] [role=combobox]").fill(q);
          await page.waitForTimeout(150);
          times.push(
            Number(
              await page
                .locator("[data-site-search]")
                .getAttribute("data-site-rank-ms"),
            ),
          );
        }
        times.sort((a, b) => a - b);
        perf.push(
          `rank time per keystroke over all docs: median ${times[5].toFixed(1)} ms, max ${times.at(-1).toFixed(1)} ms`,
        );
      }
    },
  },
];
