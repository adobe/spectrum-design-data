// Copyright 2026 Adobe. All rights reserved.
import { expect, test, type Page } from "@playwright/test";

const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const collected: string[] = [];
  errors.set(page, collected);
  page.on("pageerror", (error) => collected.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().startsWith("Failed to load resource:")
    )
      collected.push(message.text());
  });
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});
for (const story of [
  "views-component-editor--editing",
  "views-component-editor--grid",
  "views-component-editor--add-menu",
  "views-component-editor--zoomed",
  "views-component-editor--read-only",
]) {
  test(`${story} completes its interaction`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`/iframe.html?id=${story}&viewMode=story`);
    await expect(page.locator("#storybook-root")).toHaveAttribute(
      "data-play-complete",
      "true",
      { timeout: 60_000 },
    );
  });
}
