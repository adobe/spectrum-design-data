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
  await expect(page.locator("#view-mode-how-spacing-scale-1")).toHaveCount(1);
  // Hidden from publishing in the default data.
  for (const id of [
    "spacing-scale-95a2557d-d4bb-4102-a129-2b1f33ddf5cc",
    "82fb3a3c-4a5e-4d88-b1ec-b4b9105204d4",
    "4fc8de62-537c-44da-8772-ec2bdbcc9b7c",
  ])
    await expect(page.locator(`#view-mode-how-${id}`)).toHaveCount(0);
});

for (const story of ["size", "spacing"])
  test(`View mode ${story} table shows full-size previews without horizontal scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openStory(page, story);
    await page.keyboard.press("Escape");
    const table = page.locator(".foundationTokenTable").first();
    const shapes = table.locator(
      '[data-value-preview="block"] .valuePreviewShape',
    );
    await expect(shapes.first()).toBeVisible();
    const measurements = await shapes.evaluateAll((elements) =>
      elements.map((shape) => {
        const preview = shape.closest<HTMLElement>(".valuePreview")!;
        const cell = shape.closest<HTMLElement>('[role="gridcell"]')!;
        const bounds = shape.getBoundingClientRect();
        const cellBounds = cell.getBoundingClientRect();
        return {
          expected: Number.parseFloat((shape as HTMLElement).style.width),
          width: bounds.width,
          previewWidth: preview.getBoundingClientRect().width,
          fitsCell:
            bounds.left >= cellBounds.left && bounds.right <= cellBounds.right,
        };
      }),
    );
    expect(measurements.some(({ width }) => width > 80)).toBe(true);
    for (const { expected, width, previewWidth, fitsCell } of measurements) {
      expect(width).toBeCloseTo(expected, 1);
      expect(previewWidth).toBeGreaterThanOrEqual(width);
      expect(fitsCell).toBe(true);
    }

    await page.setViewportSize({ width: 480, height: 900 });
    await expect
      .poll(() =>
        table.evaluate((element) => {
          const candidates = [element, ...element.querySelectorAll("*")];
          return candidates.every(
            (node) =>
              !["auto", "scroll"].includes(getComputedStyle(node).overflowX) ||
              node.scrollWidth <= node.clientWidth + 1,
          );
        }),
      )
      .toBe(true);
    const frame = page.locator("#storybook-root > div").first();
    const widths = await frame.evaluate((element) => ({
      scroll: element.scrollWidth,
      client: element.clientWidth,
    }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.client);
    for (const name of ["Name", "Preview", "Value"])
      await expect(
        table.getByRole("columnheader", { name, exact: true }),
      ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Description" }),
    ).toHaveCount(0);
  });

test("View mode opacity scale color is a filterable token picker with swatches", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, "opacity");
  const field = page.getByRole("combobox", { name: "Color" });
  await expect(field).toBeVisible();
  await field.fill("blue-4");
  const listbox = page.getByRole("listbox");
  await expect(listbox).not.toHaveAttribute("aria-multiselectable", "true");
  const option = listbox.getByRole("option", { name: /^blue-400/ });
  await expect(option.locator("[data-token-swatch]")).toBeVisible();
  await expect(listbox.getByRole("option", { name: /^red-/ })).toHaveCount(0);
  await option.click();
  const prefix = page.locator(".tokenComboBoxPrefix [data-token-swatch]");
  await expect(prefix).toBeVisible();
  await expect(page.locator(".tokenComboBoxPrefix")).toContainText("blue-400");
});

test("Typography card text follows the card surface's black or white color", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, "overview-cards");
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

test("Workflow icon labels and large samples fit their column at different widths", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, "icons");
  const ramp = page.getByRole("list", { name: /^workflow icons sizes$/i });
  const base = ramp.getByRole("listitem").filter({ hasText: "(base)" });
  const label = base.locator(".iconScaleLabel");
  await expect(label).toContainText("workflow-icon-size-100 (base)");

  const fits = () =>
    base.evaluate((row) => {
      const side = row.closest(".iconScaleSide")!.getBoundingClientRect();
      const label = row.querySelector(".iconScaleLabel")!;
      const range = document.createRange();
      range.selectNodeContents(label);
      return [...range.getClientRects()].every(
        (rect) => rect.left >= side.left - 1 && rect.right <= side.right + 1,
      );
    });
  await expect.poll(fits).toBe(true);

  await base.locator(".tokenNameTag").evaluate((tag) => {
    tag.textContent = "workflow-icon-size-with-a-considerably-longer-name-100";
  });
  await base.evaluate((row) => {
    const slot = row.firstElementChild as HTMLElement;
    slot.style.width = "256px";
    slot.style.minHeight = "256px";
    const icon = slot.querySelector("svg");
    if (icon) {
      icon.style.width = "256px";
      icon.style.height = "256px";
    }
  });
  for (const width of [1280, 480]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(fits).toBe(true);
    const bounds = await ramp.evaluate((element) => {
      const side = element.closest(".iconScaleSide")!.getBoundingClientRect();
      const row = element.querySelector('[data-icon-step="100"]')!;
      const icon = row.firstElementChild!.getBoundingClientRect();
      return { columnWidth: side.width, iconWidth: icon.width };
    });
    expect(bounds.iconWidth).toBe(256);
    expect(bounds.columnWidth).toBeGreaterThanOrEqual(bounds.iconWidth);
    if (width === 480) {
      const stacked = await ramp.evaluate((element) => {
        const side = element.closest(".iconScaleSide")!;
        return (
          side.nextElementSibling!.getBoundingClientRect().top >=
          side.getBoundingClientRect().bottom
        );
      });
      expect(stacked).toBe(true);
    }
    const frame = page.locator("#storybook-root > div").first();
    expect(
      await frame.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
  }
});

test("Typography chart draws each sample at its full value size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStory(page, "typography");
  const glyphs = page.locator(
    '.fvGrowth[data-glyph="text"] svg[role="img"] > g',
  );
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
    page.getByRole("heading", { level: 2, name: /^How .+ works?$/ }).first(),
  ).toBeVisible({ timeout: 30_000 });
  const frame = page.locator("#storybook-root > div").first();
  const widths = await frame.evaluate((element) => ({
    scroll: element.scrollWidth,
    client: element.clientWidth,
  }));
  expect(widths.client).toBeLessThanOrEqual(480);
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
});
