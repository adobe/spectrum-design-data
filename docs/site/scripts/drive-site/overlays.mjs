// Copyright 2026 Adobe. All rights reserved.
// End-to-end checks for the in-context overlays audit (O-01 through O-13) on Quiet blueprint.
import { sheetUrl } from "./urls.mjs";

const QB = (scene, d, scheme = "light") => sheetUrl(scene, d, scheme);

export const scenarios = [
  {
    name: "overlays",
    async run({ page, open, expect }) {
      // O-01 & O-10: Components spec table and SVG dimension marks open TokenQuickPopover without leaving Components.
      await open(QB("component", "c/button"));
      await page.waitForSelector("[data-qb-plan]");
      await page.evaluate(() => window.scrollTo(0, 400));
      const compScroll = await page.evaluate(() => window.scrollY);
      const firstTokenBtn = page.locator("[data-qb-root] table button").first();
      const firstTokenName = (await firstTokenBtn.innerText()).trim();
      await firstTokenBtn.click();
      await page.waitForSelector(`[data-qb-token-popover="${firstTokenName}"]`);
      expect(
        new URL(page.url()).pathname.includes("/components/"),
        "O-01: clicking a Spec token keeps the user on Components",
      );
      expect(
        (await page.evaluate(() => window.scrollY)) === compScroll,
        "O-01: opening the token popover preserves scroll position",
      );
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-qb-token-popover]", {
        state: "detached",
      });

      // O-10: Clicking a blueprint dimension mark opens the token popover.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('[data-qb-plan] [data-qb-mark="dim"]').first().click();
      await page.waitForSelector("[data-qb-token-popover]");
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-qb-token-popover]", {
        state: "detached",
      });

      // O-05: Slot and Used-in links open ComponentPreviewDialog and preserve filter when appropriate.
      await open(QB("component", "c/button-group?q=group"));
      await page.waitForSelector("[data-qb-plan]");
      await page
        .locator("[data-qb-root] main swc-tab", { hasText: "Options" })
        .click();
      const slotPreview = page
        .locator("[data-qb-root] ul button", { hasText: /^Button$/ })
        .first();
      await slotPreview.scrollIntoViewIfNeeded();
      await slotPreview.click();
      await page.waitForSelector(
        '[data-qb-component-dialog="button"] [data-qb-plan]',
      );
      expect(
        page.url().includes("q%3Dgroup") || page.url().includes("q=group"),
        "O-05: opening slot preview preserves active sidebar query",
      );
      await page
        .locator('[data-qb-component-dialog="button"] swc-close-button')
        .click();
      await page.waitForSelector("[data-qb-component-dialog]", {
        state: "detached",
      });

      // O-03: Tokens primer step 1 opens ComponentPreviewDialog without leaving Tokens.
      await open(QB("tokens", "t/accent-background-color-hover"));
      await page.waitForSelector("[data-qb-token-list]");
      const showGuide = page.locator('[data-qb-primer="hidden"] swc-button', {
        hasText: "Show guide",
      });
      if ((await showGuide.count()) > 0) await showGuide.click();
      await page.waitForSelector('[data-qb-primer="open"]');
      await page
        .locator('[data-qb-primer="open"] button', {
          hasText: "Button › container",
        })
        .click();
      await page.waitForSelector(
        '[data-qb-component-dialog="button"] [data-qb-plan]',
      );
      expect(
        new URL(page.url()).pathname.includes("/tokens/"),
        "O-03: primer step 1 keeps the user on Tokens",
      );
      await page
        .locator('[data-qb-component-dialog="button"] swc-close-button')
        .click();
      await page.waitForSelector("[data-qb-component-dialog]", {
        state: "detached",
      });

      // O-07 & O-08: Composite sub-tokens and Referenced by open TokenQuickPopover without replacing the active token.
      await open(QB("tokens", "t/drop-shadow-elevated"));
      await page.waitForSelector("[data-qb-shadow-layers]");
      const shadowTokenBtn = page
        .locator("[data-qb-shadow-layers] button")
        .first();
      const shadowSubToken = (await shadowTokenBtn.innerText()).trim();
      await shadowTokenBtn.click();
      await page.waitForSelector(`[data-qb-token-popover="${shadowSubToken}"]`);
      expect(
        (await page
          .locator('[data-qb-root] section[aria-label^="Token "] h2')
          .innerText()) === "drop-shadow-elevated",
        "O-07: shadow sub-token peeks without replacing drop-shadow-elevated",
      );
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-qb-token-popover]", {
        state: "detached",
      });

      // O-09: Visual galleries open TokenDetailDialog at full width and step with Previous/Next without mutating priv=1.
      await open(
        QB("tokens", "t/accent-background-color-hover?view=ramps", "dark"),
      );
      await page.waitForSelector("[data-qb-static-ramps]");
      const inlineDetailCount = await page
        .locator("[data-qb-root] main [data-qb-anatomy]")
        .count();
      expect(
        inlineDetailCount === 0,
        "O-09: Colors gallery omits the off-screen inline detail column",
      );
      await page.locator("[data-qb-static-ramps] button").first().click();
      await page.waitForSelector("[data-qb-token-dialog]");
      expect(
        !page.url().includes("priv=1"),
        "O-09: inspecting a static palette swatch in the gallery modal does not mutate Scope",
      );
      const openedToken = await page
        .locator("[data-qb-token-dialog]")
        .getAttribute("data-qb-token-dialog");
      await page
        .locator("[data-qb-token-dialog] swc-action-button", {
          hasText: "Next",
        })
        .click();
      await page.waitForTimeout(150);
      const steppedToken = await page
        .locator("[data-qb-token-dialog]")
        .getAttribute("data-qb-token-dialog");
      expect(
        Boolean(steppedToken) && steppedToken !== openedToken,
        "O-09: Next steps to the adjacent gallery token inside the modal",
      );
      await page.locator("[data-qb-token-dialog] swc-close-button").click();
      await page.waitForSelector("[data-qb-token-dialog]", {
        state: "detached",
      });

      // O-04 & O-11: Search glossary ("pill") opens in-modal detail view instead of an empty Components sidebar.
      await open(QB("tokens", "t/accent-background-color-hover"));
      await page.waitForSelector("[data-qb-token-list]");
      await page
        .locator("[data-qb-root] header button", {
          hasText: "Search everything",
        })
        .click();
      await page.waitForSelector("[data-qb-search] [role=combobox]");
      await page.locator("[data-qb-search] [role=combobox]").fill("pill");
      await page.waitForTimeout(250);
      await page
        .locator("[data-qb-search] [role=option]", { hasText: "Pill" })
        .first()
        .click();
      await page.waitForSelector('[data-qb-search-detail="term"]');
      expect(
        new URL(page.url()).pathname.includes("/tokens/"),
        "O-04: clicking a Glossary hit keeps the user on Tokens inside Search",
      );
      await page
        .locator("[data-qb-search] swc-action-button", {
          hasText: "Back to results",
        })
        .click();
      await page.waitForSelector("[data-qb-search] [role=combobox]");
      await page.locator("[data-qb-search] [role=combobox]").fill("isQuiet");
      await page.waitForTimeout(250);
      await page
        .locator("[data-qb-search] [role=option]", { hasText: "isQuiet" })
        .first()
        .click();
      await page.waitForSelector('[data-qb-search-detail="option"]');
      await page.locator("[data-qb-search] swc-close-button").click();
      await page.waitForSelector("[data-qb-search]", { state: "detached" });

      // O-12: External links open in a new tab across Overview, Components, and AI setup.
      await open(QB("home"));
      await page.locator('[data-qb-eco-node="guidelines"]').click();
      await page
        .locator(
          '[data-qb-eco-popover="guidelines"] a[target="_blank"][rel*="noopener"]',
        )
        .waitFor();
      await page.keyboard.press("Escape");
      await open(QB("component", "c/button"));
      await page.locator("[data-qb-details-trigger]").click();
      await page
        .locator(
          '[data-qb-root] main a[target="_blank"][rel*="noopener"]:visible',
        )
        .first()
        .waitFor();
      await open(QB("ai", "ai/github-copilot-app?install=plugin"));
      await page.waitForSelector("[data-qb-install-compare]");
      const aiExternalCount = await page
        .locator('[data-qb-root] main a[target="_blank"][rel*="noopener"]')
        .count();
      expect(
        aiExternalCount >= 2,
        "O-12: Copilot app plugin links open in a new tab",
      );

      // Accessibility: exactly one h1 on every sheet and skip link targeting #qb-main.
      for (const [scene, waitSel] of [
        ["home", '[data-qb-eco-node="data"]'],
        ["component", "[data-qb-plan]"],
        ["tokens", "[data-qb-token-list]"],
        ["ai", "[data-qb-install-compare]"],
      ]) {
        await open(QB(scene));
        await page.waitForSelector(waitSel);
        const h1Count = await page.locator("[data-qb-root] main h1").count();
        expect(
          h1Count === 1,
          `${scene} sheet has exactly one <h1> (got ${h1Count})`,
        );
        const skipHref = await page
          .locator('[data-qb-root] a[href="#qb-main"]')
          .first()
          .getAttribute("href");
        expect(
          skipHref === "#qb-main",
          `${scene} sheet has a skip link targeting #qb-main`,
        );
        expect(
          (await page
            .locator('[data-qb-root] main#qb-main[tabindex="-1"]')
            .count()) === 1,
          `${scene} main landmark accepts focus via #qb-main`,
        );
      }

      // Dynamic document.title per sheet in promoted product mode.
      for (const [route, expectedTitle, waitSel] of [
        [QB("home"), "Spectrum Design Data", '[data-qb-eco-node="data"]'],
        [
          QB("component"),
          "Components · Spectrum Design Data",
          "[data-qb-plan]",
        ],
        [QB("tokens"), "Tokens · Spectrum Design Data", "[data-qb-token-list]"],
        [
          QB("ai"),
          "AI setup · Spectrum Design Data",
          "[data-qb-install-compare]",
        ],
        [
          QB("home", "g"),
          "Guides and tools · Spectrum Design Data",
          "[data-qb-guides-index]",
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
      await page.waitForSelector('[data-qb-eco-node="guidelines"]');
      await page.locator('[data-qb-eco-node="guidelines"]').click();
      await page.waitForSelector('[data-qb-eco-popover="guidelines"]');
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-qb-eco-popover]", {
        state: "detached",
      });
      const focusedAfterEsc = await page.evaluate(() =>
        document.activeElement?.getAttribute("data-qb-eco-node"),
      );
      expect(
        focusedAfterEsc === "guidelines",
        `Escape returns focus to the ecosystem SVG trigger (got ${focusedAfterEsc})`,
      );

      await page.locator('[data-qb-eco-node="data"]').focus();
      await page.keyboard.press("Enter");
      await page.waitForSelector('[data-qb-eco-popover="data"]');
      await page.keyboard.press("Escape");
      await page.waitForSelector("[data-qb-eco-popover]", {
        state: "detached",
      });

      // Guides and tools "Left off this list" accordion renders deprecated, maintainer, and demo groups.
      await open(QB("home", "g"));
      await page.waitForSelector("[data-qb-omitted-packages]");
      const depCount = await page
        .locator('[data-qb-omitted-group="deprecated"]')
        .count();
      const maintCount = await page
        .locator('[data-qb-omitted-group="maintainer"]')
        .count();
      const demoCount = await page
        .locator('[data-qb-omitted-group="demo"]')
        .count();
      expect(
        depCount > 0 && maintCount > 0 && demoCount > 0,
        `Guides and tools omitted list renders all three groups (deprecated=${depCount}, maintainer=${maintCount}, demo=${demoCount})`,
      );

      // Phone viewport (375x812) Colors gallery: zero horizontal overflow, zero clipped chips, all chips >= 24x24px.
      await page.setViewportSize({ width: 375, height: 812 });
      await open(QB("tokens", "t/accent-background-color-hover?view=ramps"));
      await page.waitForSelector("[data-qb-static-ramps]");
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
