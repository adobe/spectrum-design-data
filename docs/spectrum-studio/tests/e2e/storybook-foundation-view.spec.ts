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

const storyUrl = (story: string) =>
  `/iframe.html?id=views-foundation-view-mode--${story}&viewMode=story`;

async function openStory(page: Page, story: string) {
  await page.goto(storyUrl(story));
  await expect(page.locator("#storybook-root")).toHaveAttribute(
    "data-play-complete",
    "true",
    { timeout: 30_000 },
  );
}

for (const story of [
  "color",
  "opacity",
  "typography",
  "icons",
  "spacing",
  "size",
  "radius",
  "elevation",
  "coming-soon",
])
  test(`View mode ${story} page renders from data and its interactions work`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openStory(page, story);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

test("View mode spacing leaves out scales hidden from publishing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, "spacing");
  // Published in the default data.
  await expect(
    page.locator("#foundation-view-how-spacing-scale-1"),
  ).toHaveCount(1);
  // Hidden from publishing in the default data.
  for (const id of [
    "spacing-scale-95a2557d-d4bb-4102-a129-2b1f33ddf5cc",
    "82fb3a3c-4a5e-4d88-b1ec-b4b9105204d4",
    "4fc8de62-537c-44da-8772-ec2bdbcc9b7c",
  ])
    await expect(page.locator(`#foundation-view-how-${id}`)).toHaveCount(0);
});

test("View mode opacity scale color is a single-choice picker with swatches", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, "opacity");
  const picker = page.getByRole("button", { name: /^Color/ });
  await expect(picker).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Color" })).toHaveCount(0);
  await picker.click();
  const listbox = page.getByRole("listbox");
  await expect(listbox).not.toHaveAttribute("aria-multiselectable", "true");
  const option = listbox.getByRole("option", { name: /^blue-400/ });
  await expect(option.locator("[data-scale-color-swatch]")).toBeVisible();
  await option.click();
  await expect(picker).toContainText("blue-400");
});

test("Typography card text follows the card surface's black or white color", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, "icons");
  const samples = page.locator(".cardVisual-specimens .valuePreview");
  await expect(samples.first()).toBeVisible();
  const colors = await samples.evaluateAll((elements) =>
    elements.map((element) => ({
      sample: getComputedStyle(element).color,
      card: getComputedStyle(element.closest(".cardVisual")!).color,
    })),
  );
  for (const { sample, card } of colors) {
    expect(["rgb(0, 0, 0)", "rgb(255, 255, 255)"]).toContain(card);
    expect(sample).toBe(card);
  }
});

test("Typography chart draws each sample at its full value size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, "typography");
  const glyphs = page.locator('.fvGrowth[data-glyph="text"] g');
  await expect(glyphs.first()).toBeVisible();
  const sizes = await glyphs.evaluateAll((groups) =>
    groups.map((group) => ({
      square: group.querySelector("rect")!.getAttribute("height"),
      text: group.querySelector("text")!.getAttribute("font-size"),
    })),
  );
  for (const { square, text } of sizes) expect(text).toBe(square);
});

test("View mode pages reflow without horizontal scrolling at a narrow width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 900 });
  await page.goto(storyUrl("narrow"));
  await expect(
    page.getByRole("heading", { level: 2, name: "How it works" }),
  ).toBeVisible({ timeout: 30_000 });
  const frame = page.locator("#storybook-root > div").first();
  const widths = await frame.evaluate((element) => ({
    scroll: element.scrollWidth,
    client: element.clientWidth,
  }));
  expect(widths.client).toBeLessThanOrEqual(480);
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
});
