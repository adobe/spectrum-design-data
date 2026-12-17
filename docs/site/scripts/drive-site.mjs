// Copyright 2026 Adobe. All rights reserved.
// Drives the site in a real browser and checks what a reviewer would check.
//
//   node scripts/drive-site.mjs                       # every scenario against <repo>/site
//   node scripts/drive-site.mjs --dir ./site-preview  # drive a specific built directory
//   node scripts/drive-site.mjs --scenario tokens,search
//   node scripts/drive-site.mjs --scenario components --perf
//   node scripts/drive-site.mjs --dev                 # drive Vite's dev server instead
//   node scripts/drive-site.mjs --url http://127.0.0.1:8765/spectrum-design-data/
//
// Scenarios live in scripts/drive-site/*.mjs, one file per sheet. Each prints PASS or FAIL with the
// failed predicate; console and network errors fail except the expected Pages 404 for unlisted
// token and registry paths. --perf throttles the typing and stepping probes by 4x.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { createServer as createViteServer } from "vite";
import { createPreviewServer } from "./preview-site.mjs";
import { SITE_BASE_PATH } from "./site-config.mjs";
import { isUnlistedFallbackRoute } from "./static-contracts.mjs";

const { values } = parseArgs({
  options: {
    scenario: { type: "string", default: "all" },
    dir: { type: "string" },
    url: { type: "string" },
    dev: { type: "boolean", default: false },
    perf: { type: "boolean", default: false },
  },
});
const rootDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const targetDir = values.dir
  ? path.resolve(values.dir)
  : path.resolve(rootDir, "../../site");
process.chdir(rootDir);
const dir = path.join(rootDir, "scripts/drive-site");

const scenarios = [];
for (const file of readdirSync(dir)
  .filter((f) => f.endsWith(".mjs"))
  .sort()) {
  const module = await import(pathToFileURL(path.join(dir, file)).href);
  if (Array.isArray(module.scenarios)) scenarios.push(...module.scenarios);
}
const wanted =
  values.scenario === "all"
    ? scenarios
    : scenarios.filter((s) => values.scenario.split(",").includes(s.name));
if (wanted.length === 0) {
  console.error(
    `No scenario named ${values.scenario}. Known: ${scenarios.map((s) => s.name).join(", ")}`,
  );
  process.exit(1);
}

let viteServer = null;
let previewServer = null;
let base = values.url;
if (!base && values.dev) {
  viteServer = await createViteServer({
    root: rootDir,
    server: { port: 0, strictPort: false, open: false },
    logLevel: "error",
  });
  await viteServer.listen();
  base = viteServer.resolvedUrls?.local[0];
  if (!base) throw new Error("Vite did not provide a local URL.");
} else if (!base) {
  if (!existsSync(path.join(targetDir, "index.html"))) {
    console.error(
      `No built site found at ${targetDir} (missing index.html).\n` +
        "Run `moon run site:build` first, or pass `--dir <path>`, `--url <url>`, or `--dev`.",
    );
    process.exit(1);
  }
  previewServer = createPreviewServer({
    dir: targetDir,
    basePath: SITE_BASE_PATH,
  });
  await new Promise((resolve) => previewServer.listen(0, "127.0.0.1", resolve));
  const address = previewServer.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  base = `http://127.0.0.1:${port}${SITE_BASE_PATH}`;
}
base = base.endsWith("/") ? base : `${base}/`;
const isExpectedFallback404 = (url) =>
  isUnlistedFallbackRoute(url, new URL(base).pathname);

const browser = await chromium.launch();
let failed = 0;

class Check extends Error {}
const expect = (condition, predicate) => {
  if (!condition) throw new Check(predicate);
};

for (const scenario of wanted) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(base).origin,
  });
  const errors = [];
  const networkErrors = [];
  let expectedDocument404s = 0;
  const watch = (page) => {
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      if (
        expectedDocument404s > 0 &&
        text.includes(
          "Failed to load resource: the server responded with a status of 404",
        )
      ) {
        expectedDocument404s--;
        return;
      }
      errors.push(text);
    });
    page.on("requestfailed", (request) => {
      const failure = request.failure();
      if (failure?.errorText === "net::ERR_ABORTED") return;
      networkErrors.push(
        `${request.method()} ${request.url()} (${failure?.errorText ?? "request failed"})`,
      );
    });
    page.on("response", (response) => {
      const request = response.request();
      const expectedFallback =
        request.resourceType() === "document" &&
        response.status() === 404 &&
        isExpectedFallback404(response.url());
      if (expectedFallback) {
        expectedDocument404s++;
        return;
      }
      if (response.status() < 400) return;
      networkErrors.push(
        `${request.method()} ${response.url()} (HTTP ${response.status()})`,
      );
    });
    return page;
  };
  const page = watch(await context.newPage());
  const open = async (route, target = page) => {
    const url = /^https?:\/\//i.test(route)
      ? route
      : route.startsWith("/")
        ? new URL(route, new URL(base).origin).href
        : new URL(route, base).href;
    await target.goto(url);
  };
  const throttle = async (target = page) => {
    const cdp = await context.newCDPSession(target);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  };
  // The longest interaction since `start`, from Event Timing entries; it stands in for INP.
  const startInteractions = (target = page) =>
    target.evaluate(() => {
      window.__siteEvents = [];
      new PerformanceObserver((list) =>
        window.__siteEvents.push(
          ...list
            .getEntries()
            .map((e) => ({ name: e.name, duration: e.duration })),
        ),
      ).observe({
        type: "event",
        durationThreshold: 16,
        buffered: false,
      });
    });
  const longestInteraction = (names, target = page) =>
    target.evaluate(
      (wanted) =>
        Math.max(
          0,
          ...window.__siteEvents
            .filter((e) => wanted.includes(e.name))
            .map((e) => e.duration),
        ),
      names,
    );
  const perf = [];
  const started = Date.now();
  try {
    await scenario.run({
      page,
      context,
      open,
      expect,
      base,
      perfMode: values.perf,
      throttle,
      startInteractions,
      longestInteraction,
      perf,
      watch,
    });
    const failures = [];
    if (errors.length > 0) {
      failures.push(`console: ${errors.slice(0, 3).join(" | ")}`);
    }
    if (networkErrors.length > 0) {
      failures.push(`network: ${networkErrors.slice(0, 3).join(" | ")}`);
    }
    expect(failures.length === 0, failures.join("; "));
    console.log(`PASS ${scenario.name} (${Date.now() - started} ms)`);
  } catch (error) {
    failed++;
    console.log(
      `FAIL ${scenario.name}: ${error instanceof Check ? error.message : (error.stack ?? error)}`,
    );
  }
  for (const line of perf) console.log(`  perf ${scenario.name}: ${line}`);
  await context.close();
}

await browser.close();
await viteServer?.close();
if (previewServer) {
  await new Promise((resolve) => previewServer.close(resolve));
}
process.exit(failed ? 1 : 0);
