// Copyright 2026 Adobe. All rights reserved.
import { expect, test, type Page } from "@playwright/test";

const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const collected: string[] = [];
  errors.set(page, collected);
  page.on("pageerror", (error) => collected.push(error.message));
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

async function openStory(page: Page, story: string) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(
    `/iframe.html?id=views-registry-view-mode--${story}&viewMode=story`,
  );
  await expect(page.locator("#storybook-root")).toHaveAttribute(
    "data-play-complete",
    "true",
    { timeout: 30_000 },
  );
}

for (const story of [
  "default",
  "deprecated-term",
  "no-descriptions",
  "filtered",
  "no-results",
  "shipped-data",
])
  test(`Registry View mode ${story} renders from data and its interactions work`, async ({
    page,
  }) => {
    await openStory(page, story);
  });

test("Registry View mode toolbar stays pinned and names the current category", async ({
  page,
}) => {
  await openStory(page, "shipped-data");
  const scroller = page.locator(".viewModePage");
  const toolbar = page.locator(".taxonomyViewToolbar");
  await scroller.evaluate((element) => element.scrollTo(0, 0));
  const start = await toolbar.boundingBox();
  await scroller.evaluate((element) =>
    element.scrollTo(0, element.scrollHeight / 2),
  );
  await expect(page.locator(".taxonomyViewCurrent")).not.toHaveText("");
  const scrolled = await toolbar.boundingBox();
  const top = (await scroller.boundingBox())!.y;
  expect(start!.y).toBeGreaterThan(top);
  expect(Math.abs(scrolled!.y - top)).toBeLessThanOrEqual(1);
});
