// Copyright 2026 Adobe. All rights reserved.
import { expect, type Page } from "@playwright/test";

/** The Category picker's trigger; its name ends with the "Category" side label. */
export function tokenCategoryPicker(page: Page) {
  return page.getByRole("button", { name: /Category$/ }).first();
}

export async function selectTokenCategory(page: Page, name: string) {
  const picker = tokenCategoryPicker(page);
  await expect(picker).toBeVisible();
  await picker.click();
  await page.getByRole("option", { name, exact: true }).click();
  await expect(picker).toContainText(name);
}
