// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Renders the same badge and button cases against dist-legacy and dist-dd in Chromium, compares the
// computed styles of the host and every shadow element, and compares the screenshots pixel by pixel.
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const reportDir = process.argv[2];
mkdirSync(reportDir, { recursive: true });
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
};
const serve = (dir) =>
  new Promise((ok) => {
    const s = createServer((req, res) => {
      const f = join(
        dir,
        req.url === "/"
          ? "index.html"
          : decodeURIComponent(req.url.split("?")[0]),
      );
      if (!existsSync(f)) return (res.writeHead(404), res.end());
      res.writeHead(200, {
        "content-type": types[extname(f)] ?? "application/octet-stream",
      });
      res.end(readFileSync(f));
    }).listen(0, () => ok({ s, url: `http://localhost:${s.address().port}/` }));
  });

const sizes = ["s", "m", "l", "xl"];
const themes = ["light", "dark"];
const cases = [];
const BADGE_SEMANTIC = [
  "accent",
  "informative",
  "neutral",
  "positive",
  "notice",
  "negative",
];
const BADGE_COLOR = [
  "fuchsia",
  "indigo",
  "magenta",
  "purple",
  "seafoam",
  "yellow",
  "gray",
  "red",
  "orange",
  "chartreuse",
  "celery",
  "green",
  "cyan",
  "blue",
  "pink",
  "turquoise",
  "brown",
  "cinnamon",
  "silver",
];
for (const theme of themes) {
  for (const variant of [...BADGE_SEMANTIC, ...BADGE_COLOR]) {
    for (const size of variant === "neutral" || BADGE_SEMANTIC.includes(variant)
      ? sizes
      : ["m"]) {
      cases.push({
        id: `badge|${variant}|${size}|${theme}|default`,
        html: `<swc-badge variant="${variant}" size="${size}">Label</swc-badge>`,
        theme,
        state: "default",
        sel: "swc-badge",
      });
    }
  }
  cases.push({
    id: `badge|neutral|m|${theme}|mobile-scale`,
    html: `<swc-badge variant="neutral" size="m">Label</swc-badge>`,
    theme,
    scale: "mobile",
    state: "default",
    sel: "swc-badge",
  });
  for (const variant of ["primary", "secondary", "accent", "negative"]) {
    for (const fill of ["fill", "outline"]) {
      for (const size of sizes) {
        for (const state of [
          "default",
          "hover",
          "down",
          "focus-visible",
          "disabled",
        ]) {
          const dis = state === "disabled" ? " disabled" : "";
          cases.push({
            id: `button|${variant}|${fill}|${size}|${theme}|${state}`,
            html: `<swc-button variant="${variant}" fill-style="${fill}" size="${size}"${dis}>Button</swc-button>`,
            theme,
            state,
            sel: "swc-button",
          });
        }
      }
    }
  }
  cases.push({
    id: `button|primary|fill|m|${theme}|mobile-scale`,
    html: `<swc-button variant="primary" size="m">Button</swc-button>`,
    theme,
    scale: "mobile",
    state: "default",
    sel: "swc-button",
  });
  for (const color of ["white", "black"]) {
    for (const variant of ["primary", "secondary"]) {
      for (const fill of ["fill", "outline"]) {
        cases.push({
          id: `button|static-${color}|${variant}|${fill}|m|${theme}|default`,
          html: `<div style="padding:12px;background:${color === "white" ? "#262626" : "#e6e6e6"}"><swc-button static-color="${color}" variant="${variant}" fill-style="${fill}">Button</swc-button></div>`,
          theme,
          state: "default",
          sel: "swc-button",
        });
      }
    }
  }
}

const PROPS = [
  "color",
  "background-color",
  "border-top-color",
  "border-top-width",
  "border-top-style",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-left-radius",
  "border-bottom-right-radius",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "min-height",
  "min-width",
  "width",
  "height",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "column-gap",
  "row-gap",
  "opacity",
  "box-shadow",
  "outline-color",
  "outline-width",
  "outline-style",
  "outline-offset",
  "cursor",
  "text-decoration-line",
];

async function collect(page, sel) {
  return page.evaluate(
    ([sel, props]) => {
      const host = document.querySelector(sel);
      const out = [];
      const read = (el, path) => {
        const cs = getComputedStyle(el);
        out.push({
          path,
          props: Object.fromEntries(
            props.map((p) => [p, cs.getPropertyValue(p)]),
          ),
        });
      };
      read(host, sel);
      for (const el of host.shadowRoot?.querySelectorAll("*") ?? []) {
        if (["STYLE", "SLOT"].includes(el.tagName) && el.tagName === "STYLE")
          continue;
        read(
          el,
          `${sel}>${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""}`,
        );
      }
      return out;
    },
    [sel, PROPS],
  );
}

const browser = await chromium.launch();
const results = {};
for (const [name, dir] of [
  ["legacy", "dist-legacy"],
  ["dd", "dist-dd"],
]) {
  const { s, url } = await serve(join(process.cwd(), dir));
  const page = await browser.newPage({
    viewport: { width: 700, height: 300 },
    deviceScaleFactor: 2,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => typeof window.mount === "function");
  mkdirSync(join(reportDir, "shots", name), { recursive: true });
  results[name] = {};
  for (const c of cases) {
    await page.mouse.move(0, 0);
    await page.evaluate(
      ([h, t, sc]) => window.mount(h, t, sc ?? "desktop"),
      [c.html, c.theme, c.scale],
    );
    await page.evaluate(() => document.activeElement?.blur());
    await page.waitForTimeout(30);
    if (c.state === "hover" || c.state === "down") {
      await page.hover(c.sel);
      if (c.state === "down") await page.mouse.down();
    }
    if (c.state === "focus-visible") await page.keyboard.press("Tab");
    await page.waitForTimeout(260);
    const box = await page.locator(c.sel).first().boundingBox();
    const file = join(
      reportDir,
      "shots",
      name,
      `${c.id.replace(/\|/g, "_")}.png`,
    );
    await page.screenshot({
      path: file,
      clip: {
        x: Math.max(0, box.x - 8),
        y: Math.max(0, box.y - 8),
        width: box.width + 16,
        height: box.height + 16,
      },
    });
    if (c.state === "down") await page.mouse.up();
    results[name][c.id] = await collect(page, c.sel);
  }
  if (errors.length) console.error(name, "page errors:", errors.slice(0, 3));
  await page.close();
  s.close();
}
await browser.close();

const summary = {
  cases: cases.length,
  computedEqual: 0,
  pixelEqual: 0,
  computedDiffs: [],
  pixelDiffs: [],
  perComponent: {},
};
for (const c of cases) {
  const comp = c.id.split("|")[0];
  const pc = (summary.perComponent[comp] ??= {
    cases: 0,
    computedEqual: 0,
    pixelEqual: 0,
  });
  pc.cases++;
  const a = results.legacy[c.id];
  const b = results.dd[c.id];
  const diffs = [];
  a.forEach((el, i) => {
    for (const p of PROPS)
      if (el.props[p] !== b[i]?.props[p])
        diffs.push({
          element: el.path,
          prop: p,
          legacy: el.props[p],
          dd: b[i]?.props[p],
        });
  });
  if (a.length !== b.length)
    diffs.push({
      element: "structure",
      prop: "count",
      legacy: a.length,
      dd: b.length,
    });
  if (diffs.length === 0) (summary.computedEqual++, pc.computedEqual++);
  else summary.computedDiffs.push({ id: c.id, diffs });
  const f = `${c.id.replace(/\|/g, "_")}.png`;
  const pa = PNG.sync.read(readFileSync(join(reportDir, "shots/legacy", f)));
  const pb = PNG.sync.read(readFileSync(join(reportDir, "shots/dd", f)));
  let n = -1;
  if (pa.width === pb.width && pa.height === pb.height) {
    const d = new PNG({ width: pa.width, height: pa.height });
    n = pixelmatch(pa.data, pb.data, d.data, pa.width, pa.height, {
      threshold: 0,
    });
    if (n > 0) {
      mkdirSync(join(reportDir, "shots/diff"), { recursive: true });
      writeFileSync(join(reportDir, "shots/diff", f), PNG.sync.write(d));
    }
  }
  if (n === 0) (summary.pixelEqual++, pc.pixelEqual++);
  else summary.pixelDiffs.push({ id: c.id, pixels: n });
}
writeFileSync(
  join(reportDir, "component-compare.json"),
  JSON.stringify({ summary, results }, null, 1),
);
console.log(
  JSON.stringify(
    {
      cases: summary.cases,
      computedEqual: summary.computedEqual,
      pixelEqual: summary.pixelEqual,
      perComponent: summary.perComponent,
      computedDiffCases: summary.computedDiffs.length,
      pixelDiffCases: summary.pixelDiffs.length,
    },
    null,
    1,
  ),
);
