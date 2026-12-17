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

async function openStory(page: Page, story: string, width = 1280) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(
    `/iframe.html?id=views-modes-view-mode--${story}&viewMode=story`,
  );
  await expect(page.locator("#storybook-root")).toHaveAttribute(
    "data-play-complete",
    "true",
    { timeout: 30_000 },
  );
}

for (const story of ["default", "blank-descriptions", "empty"])
  test(`Modes View mode ${story} renders from data`, async ({ page }) => {
    await openStory(page, story);
  });

test("Modes View mode places each preview beside its details, stacking when narrow", async ({
  page,
}) => {
  for (const [width, beside] of [
    [1280, true],
    [560, false],
  ] as const) {
    await openStory(page, "default", width);
    const mode = page.locator('[data-component="ModesViewMode"]').first();
    const preview = (await mode.locator(".modesViewPreview").boundingBox())!;
    const details = (await mode.locator(".modesViewDetails").boundingBox())!;
    expect(preview.height).toBeGreaterThan(0);
    if (beside)
      expect(details.x).toBeGreaterThan(preview.x + preview.width - 1);
    else expect(details.y).toBeGreaterThan(preview.y + preview.height - 1);
  }
});
