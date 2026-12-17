// Copyright 2026 Adobe. All rights reserved.
// End-to-end checks for the in-context overlays audit (O-01 through O-13) on the site.
import { sheetUrl } from "./urls.mjs";

const QB = (scene, d, scheme = "light") => sheetUrl(scene, d, scheme);

export const scenarios = [
  {
    name: "overlays",
    async run({ page, open, expect }) {
      // O-01 & O-10: Components spec table and SVG dimension marks open TokenQuickPopover without leaving Components.
      await open(QB("component", "c/button"));
      await page.waitForSelector("[data-site-plan]");
      await page.evaluate(() => window.scrollTo(0, 400));
      const compScroll = await page.evaluate(() => window.scrollY);
      const firstTokenBtn = page.locator("[data-site-root] table button").first();
      const firstTokenName = (await firstTokenBtn.innerText()).trim();
      await firstTokenBtn.click();
      await page.waitForSelector(`[data-site-token-popover="${firstTokenName}"]`);
      expect(
        new URL(page.url()).pathname.includes("/components/"),
        "O-01: clicking a Spec token keeps the user on Components",
      );
      expect(
        (await page.evaluate(() => window.scrollY)) === compScroll,
        "O-01: opening the token popover preserves scroll position",
      );
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-site-token-popover]", {
        state: "detached",
      });

      // O-10: Clicking a blueprint dimension mark opens the token popover.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('[data-site-plan] [data-site-mark="dim"]').first().click();
      await page.waitForSelector("[data-site-token-popover]");
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-site-token-popover]", {
        state: "detached",
      });

      // O-05: Slot and Used-in links open ComponentPreviewDialog and preserve filter when appropriate.
      await open(QB("component", "c/button-group?q=group"));
      await page.waitForSelector("[data-site-plan]");
      await page
        .locator("[data-site-root] main swc-tab", { hasText: "Options" })
        .click();
      const slotPreview = page
        .locator("[data-site-root] ul button", { hasText: /^Button$/ })
        .first();
      await slotPreview.scrollIntoViewIfNeeded();
      await slotPreview.click();
      await page.waitForSelector(
        '[data-site-component-dialog="button"] [data-site-plan]',
      );
      expect(
        page.url().includes("q%3Dgroup") || page.url().includes("q=group"),
        "O-05: opening slot preview preserves active sidebar query",
      );
      await page
        .locator('[data-site-component-dialog="button"] swc-close-button')
        .click();
      await page.waitForSelector("[data-site-component-dialog]", {
        state: "detached",
      });

      // O-03: Tokens primer step 1 opens ComponentPreviewDialog without leaving Tokens.
      await open(QB("tokens", "t/accent-background-color-hover"));
      await page.waitForSelector("[data-site-token-list]");
      const showGuide = page.locator('[data-site-primer="hidden"] swc-button', {
        hasText: "Show guide",
      });
      if ((await showGuide.count()) > 0) await showGuide.click();
      await page.waitForSelector('[data-site-primer="open"]');
      await page
        .locator('[data-site-primer="open"] button', {
          hasText: "Button › container",
        })
        .click();
      await page.waitForSelector(
        '[data-site-component-dialog="button"] [data-site-plan]',
      );
      expect(
        new URL(page.url()).pathname.includes("/tokens/"),
        "O-03: primer step 1 keeps the user on Tokens",
      );
      await page
        .locator('[data-site-component-dialog="button"] swc-close-button')
        .click();
      await page.waitForSelector("[data-site-component-dialog]", {
        state: "detached",
      });

      // O-07 & O-08: Composite sub-tokens and Referenced by open TokenQuickPopover without replacing the active token.
      await open(QB("tokens", "t/drop-shadow-elevated"));
      await page.waitForSelector("[data-site-shadow-layers]");
      const shadowTokenBtn = page
        .locator("[data-site-shadow-layers] button")
        .first();
      const shadowSubToken = (await shadowTokenBtn.innerText()).trim();
      await shadowTokenBtn.click();
      await page.waitForSelector(`[data-site-token-popover="${shadowSubToken}"]`);
      expect(
        (await page
          .locator('[data-site-root] section[aria-label^="Token "] h2')
          .innerText()) === "drop-shadow-elevated",
        "O-07: shadow sub-token peeks without replacing drop-shadow-elevated",
      );
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-site-token-popover]", {
        state: "detached",
      });

      // O-09: Visual galleries open TokenDetailDialog at full width and step with Previous/Next without mutating priv=1.
      await open(
        QB("tokens", "t/accent-background-color-hover?view=ramps", "dark"),
      );
      await page.waitForSelector("[data-site-static-ramps]");
      const inlineDetailCount = await page
        .locator("[data-site-root] main [data-site-anatomy]")
        .count();
      expect(
        inlineDetailCount === 0,
        "O-09: Colors gallery omits the off-screen inline detail column",
      );
      await page.locator("[data-site-static-ramps] button").first().click();
      await page.waitForSelector("[data-site-token-dialog]");
      expect(
        !page.url().includes("priv=1"),
        "O-09: inspecting a static palette swatch in the gallery modal does not mutate Scope",
      );
      const openedToken = await page
        .locator("[data-site-token-dialog]")
        .getAttribute("data-site-token-dialog");
      await page
        .locator("[data-site-token-dialog] swc-action-button", {
          hasText: "Next",
        })
        .click();
      await page.waitForTimeout(150);
      const steppedToken = await page
        .locator("[data-site-token-dialog]")
        .getAttribute("data-site-token-dialog");
      expect(
        Boolean(steppedToken) && steppedToken !== openedToken,
        "O-09: Next steps to the adjacent gallery token inside the modal",
      );
      await page.locator("[data-site-token-dialog] swc-close-button").click();
      await page.waitForSelector("[data-site-token-dialog]", {
        state: "detached",
      });

      // O-04 & O-11: Search glossary ("pill") opens in-modal detail view instead of an empty Components sidebar.
      await open(QB("tokens", "t/accent-background-color-hover"));
      await page.waitForSelector("[data-site-token-list]");
      await page
        .locator("[data-site-root] header button", {
          hasText: "Search everything",
        })
        .click();
      await page.waitForSelector("[data-site-search] [role=combobox]");
      await page.locator("[data-site-search] [role=combobox]").fill("pill");
      await page.waitForTimeout(250);
      await page
        .locator("[data-site-search] [role=option]", { hasText: "Pill" })
        .first()
        .click();
      await page.waitForSelector('[data-site-search-detail="term"]');
      expect(
        new URL(page.url()).pathname.includes("/tokens/"),
        "O-04: clicking a Glossary hit keeps the user on Tokens inside Search",
      );
      await page
        .locator("[data-site-search] swc-action-button", {
          hasText: "Back to results",
        })
        .click();
      await page.waitForSelector("[data-site-search] [role=combobox]");
      await page.locator("[data-site-search] [role=combobox]").fill("isQuiet");
      await page.waitForTimeout(250);
      await page
        .locator("[data-site-search] [role=option]", { hasText: "isQuiet" })
        .first()
        .click();
      await page.waitForSelector('[data-site-search-detail="option"]');
      await page.locator("[data-site-search] swc-close-button").click();
      await page.waitForSelector("[data-site-search]", { state: "detached" });

      // O-12: External links open in a new tab across Overview, Components, and AI setup.
      await open(QB("home"));
      await page.locator('[data-site-eco-node="guidelines"]').click();
      await page
        .locator(
          '[data-site-eco-popover="guidelines"] a[target="_blank"][rel*="noopener"]',
        )
        .waitFor();
      await page.keyboard.press("Escape");
      await open(QB("component", "c/button"));
      const detailsTrigger = page.locator("[data-site-details-trigger]");
      await detailsTrigger.waitFor();
      const headerHeightBefore = await detailsTrigger.evaluate(
        (el) => el.closest("header")?.getBoundingClientRect().height ?? 0,
      );
      await page.evaluate(() => {
        window.__headerHeightMax = 0;
        const header = document
          .querySelector("[data-site-details-trigger]")
          ?.closest("header");
        const sample = () => {
          const h = header?.getBoundingClientRect().height ?? 0;
          if (h > window.__headerHeightMax) window.__headerHeightMax = h;
          if (window.__headerSampleActive) requestAnimationFrame(sample);
        };
        window.__headerSampleActive = true;
        requestAnimationFrame(sample);
      });
      await detailsTrigger.click();
      await page
        .locator(
          '[data-site-root] main a[target="_blank"][rel*="noopener"]:visible',
        )
        .first()
        .waitFor();
      const headerHeightMax = await page.evaluate(() => {
        window.__headerSampleActive = false;
        return window.__headerHeightMax;
      });
      expect(
        headerHeightMax <= headerHeightBefore + 0.5,
        `Details popover does not shift header height (${headerHeightBefore}px -> ${headerHeightMax}px)`,
      );
      await detailsTrigger.click();
      await page.waitForSelector("swc-popover", { state: "detached" });
      expect(
        (await detailsTrigger.getAttribute("aria-expanded")) === "false" &&
          (await detailsTrigger.getAttribute("aria-haspopup")) === "dialog",
        "Clicking Details again closes the popover and preserves trigger ARIA",
      );
      await detailsTrigger.click();
      await page.waitForSelector("swc-popover[open]");
      await page.locator("[data-site-summary-facts] button").first().click();
      await page.waitForSelector("swc-popover[open]");
      expect(
        (await detailsTrigger.getAttribute("aria-expanded")) === "false",
        "Clicking a Shape fact button switches from Details in one click",
      );
      await page.keyboard.press("Escape");
      await page.waitForSelector("swc-popover", { state: "detached" });
      await open(QB("ai", "ai/github-copilot-app?install=plugin"));
      await page.waitForSelector("[data-site-install-compare]");
      const aiExternalCount = await page
        .locator('[data-site-root] main a[target="_blank"][rel*="noopener"]')
        .count();
      expect(
        aiExternalCount >= 2,
        "O-12: Copilot app plugin links open in a new tab",
      );

      // Accessibility: exactly one h1 on every sheet and skip link targeting #site-main.
      for (const [scene, waitSel] of [
        ["home", '[data-site-eco-node="data"]'],
        ["component", "[data-site-plan]"],
        ["tokens", "[data-site-token-list]"],
        ["ai", "[data-site-install-compare]"],
      ]) {
        await open(QB(scene));
        await page.waitForSelector(waitSel);
        const h1Count = await page.locator("[data-site-root] main h1").count();
        expect(
          h1Count === 1,
          `${scene} sheet has exactly one <h1> (got ${h1Count})`,
        );
        const skipHref = await page
          .locator('[data-site-root] a[href="#site-main"]')
          .first()
          .getAttribute("href");
        expect(
          skipHref === "#site-main",
          `${scene} sheet has a skip link targeting #site-main`,
        );
        expect(
          (await page
            .locator('[data-site-root] main#site-main[tabindex="-1"]')
            .count()) === 1,
          `${scene} main landmark accepts focus via #site-main`,
        );
      }

      // Dynamic document.title per sheet in promoted product mode.
      for (const [route, expectedTitle, waitSel] of [
        [QB("home"), "Spectrum Design Data", '[data-site-eco-node="data"]'],
        [
          QB("component"),
          "Components · Spectrum Design Data",
          "[data-site-plan]",
        ],
        [QB("tokens"), "Tokens · Spectrum Design Data", "[data-site-token-list]"],
        [
          QB("ai"),
          "AI setup · Spectrum Design Data",
          "[data-site-install-compare]",
        ],
        [
          QB("home", "g"),
          "Guides and tools · Spectrum Design Data",
          "[data-site-guides-index]",
        ],
      ]) {
        await open(route);
        await page.waitForSelector(waitSel);
        await page.waitForTimeout(100);
        const actualTitle = await page.title();
        expect(
          actualTitle === expectedTitle,
          `product title for "${route}" is "${expectedTitle}" (got "${actualTitle}")`,
        );
      }

      // Overview EcosystemElevation boxes open anchored popovers via click and keyboard Enter, and dismiss on Escape.
      await open(QB("home"));
      await page.waitForSelector('[data-site-eco-node="guidelines"]');
      await page.locator('[data-site-eco-node="guidelines"]').click();
      await page.waitForSelector('[data-site-eco-popover="guidelines"]');
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-site-eco-popover]", {
        state: "detached",
      });
      const focusedAfterEsc = await page.evaluate(() =>
        document.activeElement?.getAttribute("data-site-eco-node"),
      );
      expect(
        focusedAfterEsc === "guidelines",
        `Escape returns focus to the ecosystem SVG trigger (got ${focusedAfterEsc})`,
      );

      await page.locator('[data-site-eco-node="data"]').focus();
      await page.keyboard.press("Enter");
      await page.waitForSelector('[data-site-eco-popover="data"]');
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-site-eco-popover]", {
        state: "detached",
      });

      // Guides and tools "Left off this list" accordion renders deprecated, maintainer, and demo groups.
      await open(QB("home", "g"));
      await page.waitForSelector("[data-site-omitted-packages]");
      const depCount = await page
        .locator('[data-site-omitted-group="deprecated"]')
        .count();
      const maintCount = await page
        .locator('[data-site-omitted-group="maintainer"]')
        .count();
      const demoCount = await page
        .locator('[data-site-omitted-group="demo"]')
        .count();
      expect(
        depCount > 0 && maintCount > 0 && demoCount > 0,
        `Guides and tools omitted list renders all three groups (deprecated=${depCount}, maintainer=${maintCount}, demo=${demoCount})`,
      );

      // Phone viewport (375x812) Colors gallery: zero horizontal overflow, zero clipped chips, all chips >= 24x24px.
      await page.setViewportSize({ width: 375, height: 812 });
      await open(QB("tokens", "t/accent-background-color-hover?view=ramps"));
      await page.waitForSelector("[data-site-static-ramps]");
      await page.waitForTimeout(200);
      const mobileMetrics = await page.evaluate(() => {
        const overflow =
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth;
        const chips = [
          ...document.querySelectorAll(
            'section[aria-label="Color ramps"] button[title]',
          ),
        ];
        const clipped = chips.filter(
          (el) => el.getBoundingClientRect().right > 375.5,
        ).length;
        const undersized = chips.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width < 24 || r.height < 24;
        }).length;
        return { overflow, total: chips.length, clipped, undersized };
      });
      expect(
        !mobileMetrics.overflow,
        "375px Colors gallery has zero horizontal overflow",
      );
      expect(
        mobileMetrics.total > 0,
        `375px Colors gallery renders color chips (got ${mobileMetrics.total})`,
      );
      expect(
        mobileMetrics.clipped === 0,
        `375px Colors gallery clips zero chips past 375px (got ${mobileMetrics.clipped})`,
      );
      expect(
        mobileMetrics.undersized === 0,
        `375px Colors gallery chips are all >= 24x24px (got ${mobileMetrics.undersized} undersized)`,
      );
    },
  },
];
