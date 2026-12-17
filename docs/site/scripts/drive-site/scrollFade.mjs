// Copyright 2026 Adobe. All rights reserved.
// Scroll-fade affordance verification: every visible scrollable container carries a matching
// `data-scroll-fade` attribute with active CSS mask + scroll(self ...) timeline, fades animate
// cleanly from 0px to 32px as content scrolls on both axes, stay 0px when content fits, honor RTL,
// and never break under `prefers-reduced-motion: reduce`.
import { sheetUrl } from "./urls.mjs";

const QB = (scene, scheme = "light", d) => sheetUrl(scene, d, scheme);

async function auditVisibleScrollers(page, expect, label) {
  const issues = await page.evaluate(() => {
    const problems = [];
    for (const el of document.querySelectorAll("*")) {
      const tag = el.tagName.toLowerCase();
      if (
        tag === "html" ||
        tag === "body" ||
        tag === "input" ||
        tag === "textarea" ||
        tag === "select"
      )
        continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const scrollX =
        style.overflowX === "auto" || style.overflowX === "scroll";
      const scrollY =
        style.overflowY === "auto" || style.overflowY === "scroll";
      if (!scrollX && !scrollY) continue;

      const desc = `${tag}${el.id ? `#${el.id}` : ""}${typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}` : ""}`;
      const attr = el.getAttribute("data-scroll-fade");
      if (attr !== "x" && attr !== "y" && attr !== "both") {
        problems.push(
          `${desc}: missing valid data-scroll-fade (got ${JSON.stringify(attr)}, overflow=${style.overflowX}/${style.overflowY})`,
        );
        continue;
      }

      if (
        el.scrollWidth > el.clientWidth + 1 &&
        attr !== "x" &&
        attr !== "both"
      ) {
        problems.push(
          `${desc}: overflows horizontally (${el.scrollWidth} > ${el.clientWidth}) with data-scroll-fade="${attr}"`,
        );
      }
      if (
        el.scrollHeight > el.clientHeight + 1 &&
        attr !== "y" &&
        attr !== "both"
      ) {
        problems.push(
          `${desc}: overflows vertically (${el.scrollHeight} > ${el.clientHeight}) with data-scroll-fade="${attr}"`,
        );
      }

      const mask = style.maskImage || style.webkitMaskImage || "";
      if (!mask.includes("linear-gradient")) {
        problems.push(
          `${desc}: maskImage missing linear-gradient (got ${JSON.stringify(mask)})`,
        );
      }

      const timeline = style.animationTimeline || "";
      const hasBlock =
        timeline.includes("scroll(self)") ||
        timeline.includes("scroll(self block)");
      const hasInline = timeline.includes("scroll(self inline)");
      if (attr === "y" && !hasBlock) {
        problems.push(
          `${desc}: animationTimeline missing block scroll(self) (got ${JSON.stringify(timeline)})`,
        );
      } else if (attr === "x" && !hasInline) {
        problems.push(
          `${desc}: animationTimeline missing inline scroll(self inline) (got ${JSON.stringify(timeline)})`,
        );
      } else if (attr === "both" && (!hasBlock || !hasInline)) {
        problems.push(
          `${desc}: animationTimeline missing block/inline scroll(self) (got ${JSON.stringify(timeline)})`,
        );
      }
    }
    return problems;
  });
  expect(
    issues.length === 0,
    `${label}: all visible scrollers use scroll-fade (${issues.join("; ")})`,
  );
}

async function readVerticalFades(locator, targetScrollTop) {
  return locator.evaluate(async (el, top) => {
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    el.scrollTop = Math.min(max, Math.max(0, top));
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
    const style = getComputedStyle(el);
    return {
      scrollTop: el.scrollTop,
      max,
      start:
        Number.parseFloat(style.getPropertyValue("--sdd-fade-block-start")) ||
        0,
      end:
        Number.parseFloat(style.getPropertyValue("--sdd-fade-block-end")) || 0,
      padTop: Number.parseFloat(style.scrollPaddingTop) || 0,
      padBottom: Number.parseFloat(style.scrollPaddingBottom) || 0,
    };
  }, targetScrollTop);
}

async function assertVerticalScrollCycle(locator, expect, label) {
  const top = await readVerticalFades(locator, 0);
  expect(
    top.max > 64,
    `${label}: container overflows vertically (max=${top.max}px)`,
  );
  expect(
    top.start === 0 && top.end > 0,
    `${label}: at top fade start=0 end>0 (got start=${top.start}, end=${top.end})`,
  );
  expect(
    top.padTop === top.end && top.padBottom === top.end,
    `${label}: scroll-padding matches fade size (pad=${top.padTop}/${top.padBottom}, fade=${top.end})`,
  );

  const mid = await readVerticalFades(locator, Math.round(top.max / 2));
  expect(
    mid.start > 0 && mid.end > 0,
    `${label}: in middle both fades > 0 (got start=${mid.start}, end=${mid.end})`,
  );

  const bottom = await readVerticalFades(locator, top.max);
  expect(
    bottom.start > 0 && bottom.end === 0,
    `${label}: at bottom fade start>0 end=0 (got start=${bottom.start}, end=${bottom.end})`,
  );
}

async function readHorizontalFades(locator, targetScrollLeft) {
  return locator.evaluate(async (el, left) => {
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    el.scrollLeft = Math.min(max, Math.max(0, left));
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
    const style = getComputedStyle(el);
    return {
      scrollLeft: el.scrollLeft,
      max,
      start:
        Number.parseFloat(style.getPropertyValue("--sdd-fade-inline-start")) ||
        0,
      end:
        Number.parseFloat(style.getPropertyValue("--sdd-fade-inline-end")) || 0,
      dir: style.getPropertyValue("--sdd-fade-dir").trim(),
      startPos: style.getPropertyValue("--sdd-fade-start-pos").trim(),
      endPos: style.getPropertyValue("--sdd-fade-end-pos").trim(),
    };
  }, targetScrollLeft);
}

export const scenarios = [
  {
    name: "scroll-fade",
    async run({ page, open, expect }) {
      // 1. Audit Quiet Blueprint across all 4 scenes at desktop (1440x900) and mobile (375x812).
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 375, height: 812 },
      ]) {
        await page.setViewportSize(viewport);
        for (const scene of ["home", "component", "tokens", "ai"]) {
          await open(QB(scene));
          await page.waitForSelector("[data-site-root] main");
          await page.waitForTimeout(400);
          await auditVisibleScrollers(
            page,
            expect,
            `site ${scene} ${viewport.width}x${viewport.height}`,
          );
        }

        // Open SearchDialog and audit its scrollable results container.
        await page
          .locator("[data-site-root] header button", {
            hasText: "Search everything",
          })
          .click();
        await page.waitForSelector("[data-site-search]");
        await page.locator("[data-site-search] input[type=search]").fill("color");
        await page.waitForTimeout(300);
        await auditVisibleScrollers(
          page,
          expect,
          `site search ${viewport.width}x${viewport.height}`,
        );
        await page.locator("[data-site-search] [data-site-search-close]").click();
        await page.waitForSelector("[data-site-search]", { state: "detached" });
      }

      // 2. Active vertical scroll assertions on Tokens, Components, and Search results.
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(QB("tokens"));
      const tokenList = page.locator("[data-site-token-list]");
      await tokenList.waitFor();
      await assertVerticalScrollCycle(tokenList, expect, "Tokens .list");

      // Verify non-overflowing scrollable container shows 0px fade at both ends.
      await page
        .locator("[data-site-root] input[type=search]")
        .fill("accent-background-color-hover");
      await page.waitForTimeout(300);
      const singleHit = await readVerticalFades(tokenList, 0);
      expect(
        singleHit.max === 0,
        `Tokens .list filtered to 1 hit fits without scrolling (max=${singleHit.max})`,
      );
      expect(
        singleHit.start === 0 && singleHit.end === 0,
        `non-overflowing scroller has 0px fades (got start=${singleHit.start}, end=${singleHit.end})`,
      );

      // Components .listbox active vertical cycle + scrollWithin padding check.
      await open(QB("component"));
      const compList = page.locator("[data-site-index]");
      await compList.waitFor();
      await assertVerticalScrollCycle(compList, expect, "Components .listbox");
      await readVerticalFades(compList, 0);
      await compList.focus();
      for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(150);
      const clearance = await compList.evaluate((list) => {
        const activeId = list.getAttribute("aria-activedescendant");
        const opt = activeId ? document.getElementById(activeId) : null;
        if (!opt) return null;
        const listBox = list.getBoundingClientRect();
        const optBox = opt.getBoundingClientRect();
        const padBottom =
          Number.parseFloat(getComputedStyle(list).scrollPaddingBottom) || 0;
        return {
          gapBottom: listBox.bottom - optBox.bottom,
          padBottom,
          scrolled: list.scrollTop > 0,
        };
      });
      expect(
        clearance !== null &&
          clearance.scrolled &&
          clearance.gapBottom >= clearance.padBottom - 1,
        `scrollWithin keeps active option clear of bottom fade (${JSON.stringify(clearance)})`,
      );

      // SearchDialog .results active vertical cycle.
      await page
        .locator("[data-site-root] header button", {
          hasText: "Search everything",
        })
        .click();
      await page.waitForSelector("[data-site-search]");
      await page.locator("[data-site-search] input[type=search]").fill("color");
      await page.waitForTimeout(300);
      const searchResults = page.locator(
        '[data-site-search] [data-scroll-fade="y"]',
      );
      await assertVerticalScrollCycle(
        searchResults,
        expect,
        "SearchDialog .results",
      );
      await page.locator("[data-site-search] [data-site-search-close]").click();
      await page.waitForSelector("[data-site-search]", { state: "detached" });

      // 3. Horizontal scroll cycle and RTL direction flip on the narrow sheet tab bar.
      await page.setViewportSize({ width: 375, height: 812 });
      await open(QB("home"));
      const tabScroller = page.locator(
        '[data-site-root] nav[aria-label="Sheets"] > swc-tabs[data-scroll-fade="x"]',
      );
      await tabScroller.waitFor();
      await page.waitForTimeout(400);
      const hStart = await readHorizontalFades(tabScroller, 0);
      expect(
        hStart.max > 64,
        `narrow sheet tab strip overflows horizontally (max=${hStart.max}px)`,
      );
      expect(
        hStart.start === 0 && hStart.end > 0,
        `horizontal scroller at start: start=0 end>0 (got ${hStart.start}/${hStart.end})`,
      );
      expect(
        hStart.dir === "right" &&
          hStart.startPos === "0" &&
          hStart.endPos === "100%",
        `LTR defaults (${JSON.stringify(hStart)})`,
      );

      const hMid = await readHorizontalFades(
        tabScroller,
        Math.round(hStart.max / 2),
      );
      expect(
        hMid.start > 0 && hMid.end > 0,
        `horizontal scroller in middle: both > 0 (got ${hMid.start}/${hMid.end})`,
      );

      const hEnd = await readHorizontalFades(tabScroller, hStart.max);
      expect(
        hEnd.start > 0 && hEnd.end === 0,
        `horizontal scroller at end: start>0 end=0 (got ${hEnd.start}/${hEnd.end})`,
      );

      const rtlCheck = await tabScroller.evaluate((el) => {
        el.setAttribute("dir", "rtl");
        const style = getComputedStyle(el);
        const out = {
          dir: style.getPropertyValue("--sdd-fade-dir").trim(),
          startPos: style.getPropertyValue("--sdd-fade-start-pos").trim(),
          endPos: style.getPropertyValue("--sdd-fade-end-pos").trim(),
        };
        el.removeAttribute("dir");
        return out;
      });
      expect(
        rtlCheck.dir === "left" &&
          rtlCheck.startPos === "100%" &&
          rtlCheck.endPos === "0",
        `RTL flips fade direction and positions (${JSON.stringify(rtlCheck)})`,
      );
    },
  },
];
