// Copyright 2026 Adobe. All rights reserved.
// QB-6: deprecated names lead to replacements, hits show their tier, ramps draw, and uses link back.
import { sheetUrl } from "./urls.mjs";

const QB = (d, scheme = "light") => sheetUrl("tokens", d, scheme);
const detailTitle = (page) =>
  page.locator('[data-site-root] section[aria-label^="Token "] h2').innerText();

export const scenarios = [
  {
    name: "tokens",
    async run({
      page,
      open,
      expect,
      perfMode,
      perf,
      throttle,
      startInteractions,
      longestInteraction,
      context,
      watch,
    }) {
      await open(QB("t/accent-background-color-hover"));
      await page.waitForSelector("[data-site-token-list]");
      await page.waitForSelector('[data-site-primer="open"]');
      await page
        .locator('[data-site-primer="open"] swc-action-button', {
          hasText: "Elevated card shadow",
        })
        .click();
      await page.waitForSelector('[data-site-specimen="shadow"]');
      expect(
        (await detailTitle(page)) === "drop-shadow-elevated",
        "Primer preset selects drop-shadow-elevated",
      );
      await page
        .locator('[data-site-primer="open"] swc-button', {
          hasText: "Hide guide",
        })
        .click();
      await page.waitForSelector('[data-site-primer="hidden"]');
      await page.reload();
      await page.waitForSelector('[data-site-primer="hidden"]');

      await open(QB("t/accent-background-color-hover"));
      await page.waitForSelector("[data-site-token-list]");
      await page.waitForSelector('[data-site-specimen="background-color"]');
      await page.locator('[data-site-anatomy-part="accent"]').hover();
      await page.waitForSelector('[data-site-anatomy-popover="accent"]');
      await page.keyboard.press("Escape");
      await page.waitForTimeout(100);
      expect(
        (await page.locator("[data-site-anatomy-popover]").count()) === 0,
        "Escape dismisses hover-opened inline token name popover without focus",
      );
      await page.locator('[data-site-anatomy-part="hover"]').focus();
      await page.waitForSelector('[data-site-anatomy-popover="hover"]');
      await page.keyboard.press("Escape");
      await page.waitForTimeout(100);
      expect(
        (await page.locator("[data-site-anatomy-popover]").count()) === 0,
        "Escape dismisses the inline token name popover",
      );
      expect(
        (await detailTitle(page)) === "accent-background-color-hover",
        "Inline segments preserve the exact token headline text",
      );
      await page
        .locator("[data-site-root] swc-button", { hasText: "Copy CSS var" })
        .click();
      expect(
        (await page.evaluate(() => navigator.clipboard.readText())) ===
          "var(--spectrum-accent-background-color-hover)",
        "Copy CSS var copies --spectrum-* by default",
      );
      await page
        .locator("[data-site-root] label", { hasText: "--swc-*" })
        .click();
      await page
        .locator("[data-site-root] swc-button", { hasText: "Copy CSS var" })
        .click();
      expect(
        (await page.evaluate(() => navigator.clipboard.readText())) ===
          "var(--swc-accent-background-color-hover)",
        "Copy as --swc-* copies the SWC custom property",
      );
      await page
        .locator('[data-site-siblings="state"] button', { hasText: "Down" })
        .click();
      await page.waitForTimeout(200);
      expect(
        (await detailTitle(page)) === "accent-background-color-down",
        "Sibling state chip selects accent-background-color-down",
      );
      await page.locator('[data-site-cascade-node="blue-1000"]').first().click();
      await page.waitForSelector('[data-site-token-popover="blue-1000"]');
      expect(
        (await detailTitle(page)) === "accent-background-color-down",
        "Clicking a cascade station peeks in a popover without replacing the token",
      );
      expect(
        !page.url().includes("priv=1"),
        "Peeking at a private cascade station does not silently mutate Scope",
      );
      await page
        .locator('[data-site-token-popover="blue-1000"] swc-button', {
          hasText: "Inspect full token",
        })
        .click();
      await page.waitForTimeout(300);
      expect(
        (await detailTitle(page)) === "blue-1000",
        "Inspect full token inside the cascade popover switches to blue-1000",
      );
      await page.waitForSelector("[data-site-private-guidance]");
      await open(QB("t/drop-shadow-elevated"));
      await page.waitForSelector('[data-site-specimen="shadow"]');
      expect(
        (await page.locator("[data-site-shadow-layers] > li").count()) === 3,
        "drop-shadow-elevated shows 3 resolved shadow layers",
      );
      const shadowRowHeight = await page
        .locator("[data-site-token-list] [role=option]", {
          hasText: /^drop-shadow-emphasized/,
        })
        .first()
        .evaluate((el) => el.getBoundingClientRect().height);
      expect(
        shadowRowHeight < 64,
        `drop-shadow-emphasized list row stays compact (${shadowRowHeight.toFixed(0)}px)`,
      );
      await open(QB("t/accent-background-color-hover"));
      await page.waitForSelector("[data-site-token-list]");
      await page
        .locator("[data-site-root] input[type=search]")
        .fill("error text");
      await page.waitForTimeout(300);
      expect(
        (await page
          .locator("[data-site-token-list] [role=option]", {
            hasText: "negative-content-color-default",
          })
          .count()) >= 1,
        "error text synonym finds negative-content-color-default",
      );
      await page.locator("[data-site-root] input[type=search]").fill("#E9F4FF");
      await page.waitForTimeout(300);
      await page.waitForSelector("[data-site-nearest]");
      expect(
        (await page.locator("[data-site-nearest] li").count()) === 5,
        "pasted hex with no exact match shows 5 closest Spectrum tokens",
      );
      expect(
        (await page.locator("[data-site-token-filters]").count()) === 0,
        "Token filters side panel is closed by default",
      );
      await page.locator("[data-site-token-filters-toggle]").click();
      await page.waitForSelector("[data-site-token-filters]");
      const moreFiltersDetails = page.locator("[data-site-root] details", {
        hasText: "More filters",
      });
      expect(
        await moreFiltersDetails.evaluate((el) => el.open),
        "More filters is expanded by default when filters open",
      );
      const componentSelect = page
        .locator('[data-site-token-filters] [aria-haspopup="listbox"]')
        .first();
      await componentSelect.scrollIntoViewIfNeeded();
      const scrollBeforeSelect = await page.evaluate(() => window.scrollY);
      await componentSelect.click();
      await page.waitForTimeout(150);
      const scrollAfterSelect = await page.evaluate(() => window.scrollY);
      expect(
        Math.abs(scrollAfterSelect - scrollBeforeSelect) <= 1,
        `Opening AnimatedSelect does not jump window scroll (${scrollBeforeSelect} -> ${scrollAfterSelect})`,
      );
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      await page.locator("[data-site-root] label", { hasText: "Show" }).click();
      await page.locator("[data-site-token-filters-toggle]").click();
      expect(
        (await page.locator("[data-site-token-filters]").count()) === 0,
        "Clicking filter toggle again closes the side panel",
      );
      await page
        .locator("[data-site-root] input[type=search]")
        .fill("component-height-100");
      await page.waitForTimeout(500);
      await page
        .locator("[data-site-token-list] [role=option]", {
          hasText: /^component-height-100/,
        })
        .click();
      await page.waitForSelector("[data-site-deprecated]");
      await page
        .locator("[data-site-deprecated] button", {
          hasText: "base-height-medium",
        })
        .click();
      await page.waitForSelector(
        '[data-site-token-popover="base-height-medium"]',
      );
      await page
        .locator('[data-site-token-popover="base-height-medium"] swc-button', {
          hasText: "Switch to replacement",
        })
        .click();
      await page.waitForTimeout(400);
      expect(
        (await detailTitle(page)) === "base-height-medium",
        "Switch to replacement inside the popover selects base-height-medium",
      );
      await page.locator("[data-site-root] input[type=search]").fill("#274dea");
      await page.waitForTimeout(500);
      const groups = await page
        .locator("[data-site-token-list] [role=group]")
        .count();
      const rows = await page
        .locator("[data-site-token-list] [role=option]")
        .count();
      expect(
        groups >= 2 && rows >= 10,
        `#274dea rows sit under tier headings (${rows} rows in ${groups} groups)`,
      );
      await open(QB("t/blue-1000?view=ramps", "dark"));
      await page.waitForTimeout(800);
      expect(
        (
          await page
            .locator('[data-site-root] section[aria-label="Color ramps"]')
            .innerText()
        ).includes("blue"),
        "Ramps draws the blue family in dark",
      );
      const badLabels = await page
        .locator('[data-site-static-ramps] button[aria-label*="undefined"]')
        .count();
      expect(
        badLabels === 0,
        "Static palette swatches have zero undefined aria-labels",
      );
      const emptyStaticBg = await page
        .locator("[data-site-static-ramps] button span")
        .evaluateAll((els) => els.filter((el) => !el.style.background).length);
      expect(
        emptyStaticBg === 0,
        "Static palette swatches have zero blank tiles",
      );
      await page.locator("[data-site-root] input[type=search]").fill("blue");
      await page.waitForTimeout(300);
      const hasRedAfterFilter = (
        await page
          .locator('[data-site-root] section[aria-label="Color ramps"]')
          .innerText()
      ).includes("red-100");
      expect(
        !hasRedAfterFilter,
        "Search filter narrows Color gallery families",
      );
      await open(QB("t/size-2000?view=scale"));
      await page.waitForSelector("[data-site-width-scale]");
      const w1600 = await page
        .locator('[data-site-size-bar="size-1600"]')
        .evaluate((el) => el.getBoundingClientRect().width);
      const w2000 = await page
        .locator('[data-site-size-bar="size-2000"]')
        .evaluate((el) => el.getBoundingClientRect().width);
      expect(
        w2000 > w1600,
        `size-2000 (${w2000.toFixed(0)}px) is strictly wider than size-1600 (${w1600.toFixed(0)}px)`,
      );
      await open(QB("t/font-size-1500?view=type"));
      await page.waitForSelector('[data-site-type-token="font-size-1500"]');
      await page.waitForSelector('[data-site-type-token="component-m-regular"]');
      await open(QB("t/base-height-medium"));
      await page.waitForSelector("[data-site-used-by]");
      await page
        .locator("[data-site-used-by] > li", { hasText: /^Button/ })
        .locator("button", { hasText: "container" })
        .first()
        .click();
      await page.waitForSelector(
        '[data-site-component-dialog="button"] [data-site-plan]',
      );
      expect(
        new URL(page.url()).pathname.includes("/tokens/"),
        "Used by opens a preview modal without leaving the Tokens sheet",
      );
      expect(
        (await page
          .locator(
            '[data-site-component-dialog="button"] [data-site-plan] [data-site-hatched]',
          )
          .count()) === 1,
        "Used by previews Button with the container hatched",
      );
      await page
        .locator('[data-site-component-dialog="button"] swc-button', {
          hasText: "Open Button page",
        })
        .click();
      await page.waitForSelector("[data-site-root] main [data-site-plan]");
      expect(
        new URL(page.url()).pathname.includes("/components/") &&
          (await page.locator("[data-site-plan] [data-site-hatched]").count()) ===
            1,
        "Open Button page navigates to Button with the container hatched",
      );
      await open(QB("t/blue-700?q=blue"));
      await page.waitForSelector("[data-site-token-list]");
      await page
        .locator("[data-site-root] swc-button", { hasText: "Copy link" })
        .click();
      const link = await page.evaluate(() => navigator.clipboard.readText());
      const fresh = watch(await context.newPage());
      await fresh.goto(link);
      await fresh.waitForSelector("[data-site-token-list]");
      expect(
        (await fresh
          .locator('[data-site-root] section[aria-label^="Token "] h2')
          .innerText()) === "blue-700",
        "Copy link reopens the same token",
      );

      // Narrow viewport parity (375x812) and bracket stepping.
      const narrow = watch(await context.newPage());
      await narrow.setViewportSize({ width: 375, height: 812 });
      await open(QB("t/accent-background-color-hover"), narrow);
      await narrow.waitForSelector("[data-site-token-index-toggle]");
      const toggleVisible = await narrow
        .locator("[data-site-token-index-toggle]")
        .isVisible();
      expect(
        toggleVisible,
        "Narrow viewport collapses the token index into a button",
      );
      const overflow = await narrow.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(!overflow, "Narrow viewport has zero horizontal overflow");
      const beforeStep = await narrow
        .locator('[data-site-root] section[aria-label^="Token "] h2')
        .innerText();
      await narrow.keyboard.press("]");
      await narrow.waitForTimeout(200);
      const afterStep = await narrow
        .locator('[data-site-root] section[aria-label^="Token "] h2')
        .innerText();
      expect(
        afterStep !== beforeStep,
        `Pressing ] steps from ${beforeStep} to ${afterStep}`,
      );
      await narrow.locator("[data-site-token-index-toggle]").click();
      await narrow.waitForSelector("[data-site-token-list]");
      await narrow.close();
      await fresh.close();
      if (perfMode) {
        await open(QB("t/accent-background-color-hover"));
        await page.waitForSelector("[data-site-token-list]");
        await throttle();
        await startInteractions();
        await page.locator("[data-site-root] input[type=search]").fill("");
        await page
          .locator("[data-site-root] input[type=search]")
          .pressSequentially("accent-background", { delay: 60 });
        await page.waitForTimeout(500);
        perf.push(
          `Tokens sheet, longest input or keydown while typing accent-background, 4x throttle: ${(await longestInteraction(["keydown", "keypress", "input", "keyup"])).toFixed(0)} ms`,
        );
      }
    },
  },
];
