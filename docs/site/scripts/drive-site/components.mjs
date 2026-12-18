// Copyright 2026 Adobe. All rights reserved.
// QB-5: stepping the index redraws, filters narrow it, parts hatch, and narrow sheets fold the index.
import { sheetUrl } from "./urls.mjs";

const QB = (d, scheme = "light") => sheetUrl("component", d, scheme);
const title = (page) => page.locator("[data-site-root] main h1").innerText();
const selected = (page) =>
  page.locator("[data-site-index] [role=option][aria-selected=true]").innerText();

export const scenarios = [
  {
    name: "components",
    async run({
      page,
      open,
      expect,
      perfMode,
      perf,
      throttle,
      startInteractions,
      longestInteraction,
    }) {
      await open(QB("c/button"));
      await page.waitForSelector("[data-site-plan]");
      await page.locator("[data-site-index]").focus();
      for (let i = 0; i < 5; i++) {
        await page.keyboard.press("ArrowDown");
        await page.waitForTimeout(250);
        expect(
          (await selected(page)).trim() === (await title(page)).trim(),
          `step ${i + 1}: the selection and the sheet agree`,
        );
      }
      const before = await title(page);
      await page.locator("[data-site-root] main h1").click();
      await page.keyboard.press("]");
      await page.waitForTimeout(300);
      expect((await title(page)) !== before, "] steps to the next component");
      await page.locator("[data-site-root] input[type=search]").fill("sli");
      await page.waitForTimeout(300);
      expect(
        (await page
          .locator("[data-site-index] [role=option]", { hasText: /^Slider$/ })
          .count()) === 1,
        "the filter keeps Slider",
      );
      for (const detail of ["c/button", "c/button?sec=guidelines"]) {
        await open(QB(detail));
        await page.waitForSelector("[data-site-plan]");
        await page.waitForTimeout(300);
        const indicator = await page
          .locator("[data-site-section-bar] swc-tabs")
          .evaluate((tabs) => {
            const tab = tabs.querySelector(
              `swc-tab[tab-id="${tabs.selected}"]`,
            );
            const bar = tabs.shadowRoot?.querySelector(".selection-indicator");
            const tr = tab.getBoundingClientRect();
            const ir = bar.getBoundingClientRect();
            return {
              selected: tabs.selected,
              deltaLeft: Math.abs(ir.left - tr.left),
              deltaWidth: Math.abs(ir.width - tr.width),
            };
          });
        expect(
          indicator.deltaLeft <= 1 && indicator.deltaWidth <= 1,
          `${detail} tab indicator aligns with active tab (got ${JSON.stringify(indicator)})`,
        );
      }
      await open(QB("c/button"));
      await page.waitForSelector("[data-site-plan]");
      await page
        .locator("[data-site-parts] li:has(button[aria-pressed])", {
          hasText: "label",
        })
        .hover();
      await page.waitForTimeout(200);
      expect(
        (await page.locator("[data-site-plan] [data-site-hatched]").count()) === 1,
        "pointing at the label part hatches it",
      );
      const colorBefore = await page
        .locator("[data-site-root] table")
        .first()
        .innerText();
      await page.locator("[data-site-root] label", { hasText: "Hover" }).click();
      await page.waitForTimeout(800);
      const colorAfter = await page
        .locator("[data-site-root] table")
        .first()
        .innerText();
      expect(colorBefore !== colorAfter, "Hover changes a spec value");
      await open(QB("c/card"));
      await page.waitForTimeout(800);
      expect(
        (await page.locator("[data-site-root] main").innerText()).includes(
          "no visual recipe",
        ),
        "Card says it has no recipe",
      );
      for (const component of ["action-bar", "avatar-group"]) {
        await open(QB(`c/${component}`));
        await page.waitForSelector("[data-site-plan]");
        expect(
          (await page.locator("[data-site-plan] rect").count()) > 0,
          `${component} draws a non-empty WASM plan`,
        );
      }
      await page.setViewportSize({ width: 375, height: 800 });
      await open(QB("c/button", "dark"));
      await page.waitForSelector("[data-site-plan]");
      await page.locator("[data-site-root] aside button[aria-expanded]").click();
      await page
        .locator("[data-site-index] [role=option]", { hasText: /^Switch$/ })
        .click();
      await page
        .waitForFunction(
          () =>
            document
              .querySelector("[data-site-root] main h1")
              ?.textContent?.trim() === "Switch",
          null,
          { timeout: 5000 },
        )
        .catch(() => {});
      await page.waitForSelector("[data-site-plan]");
      expect(
        (await title(page)).trim() === "Switch",
        "the folded index picks Switch at 375 px",
      );
      if (perfMode) {
        await page.setViewportSize({ width: 1440, height: 900 });
        await open(QB("c/accordion"));
        await page.waitForSelector("[data-site-plan]");
        await throttle();
        await page.locator("[data-site-index]").focus();
        await startInteractions();
        for (let i = 0; i < 20; i++) {
          await page.keyboard.press("ArrowDown");
          await page.waitForTimeout(120);
        }
        perf.push(
          `longest keydown while stepping 20 components, 4x throttle: ${(await longestInteraction(["keydown"])).toFixed(0)} ms`,
        );
      }
    },
  },
];
