// Copyright 2026 Adobe. All rights reserved.
// QB-4: every drawn component renders a labeled plan with no overlapping labels.
import { readFileSync } from "node:fs";
import { sheetUrl } from "./urls.mjs";

const QB = (scheme, d) => sheetUrl("component", d, scheme);
const drawn = JSON.parse(
  readFileSync("generated/components.json", "utf8"),
).filter((c) => c.hasVisual);

async function checkPlan(page, name, expect) {
  await page.waitForSelector("[data-site-plan], [data-site-empty-plan]", {
    timeout: 15000,
  });
  const result = await page.evaluate(() => {
    const plan = document.querySelector("[data-site-plan]");
    if (!plan) return { outlines: 0, overlaps: [] };
    const boxes = [...plan.querySelectorAll("[data-site-label]")].map((node) => ({
      text: node.textContent,
      box: node.getBoundingClientRect(),
    }));
    const overlaps = [];
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        if (
          a.box.left < b.box.right - 1 &&
          b.box.left < a.box.right - 1 &&
          a.box.top < b.box.bottom - 1 &&
          b.box.top < a.box.bottom - 1
        )
          overlaps.push(`${a.text} × ${b.text}`);
      }
    });
    return { outlines: plan.querySelectorAll("rect").length, overlaps };
  });
  expect(result.outlines > 0, `${name} has outlines`);
  expect(
    result.overlaps.length === 0,
    `${name} labels don't overlap: ${result.overlaps.join(", ")}`,
  );
}

export const scenarios = [
  {
    name: "plan",
    async run({ page, open, expect }) {
      for (const component of drawn) {
        await open(QB("light", `c/${component.name}`));
        await checkPlan(page, component.name, expect);
      }
      await page.setViewportSize({ width: 375, height: 800 });
      for (const name of [
        "button",
        "text-field",
        "slider",
        "standard-dialog",
      ]) {
        await open(QB("dark", `c/${name}`));
        await checkPlan(page, `${name} at 375`, expect);
      }
    },
  },
];
