// Copyright 2026 Adobe. All rights reserved.
// Drives Quiet blueprint in a real browser and checks what a reviewer would check.
//
//   node scripts/drive-site.mjs                       # every scenario
//   node scripts/drive-site.mjs --scenario tokens,search
//   node scripts/drive-site.mjs --scenario components --perf
//   node scripts/drive-site.mjs --url https://localhost:5173/
//
// Scenarios live in scripts/drive-site/*.mjs, one file per sheet. Each prints PASS or FAIL with the
// failed predicate; console and network errors fail except the expected Pages 404 for unlisted
// token and registry paths. --perf throttles the typing and stepping probes by 4x.
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { createServer } from "vite";

const { values } = parseArgs({
  options: {
    scenario: { type: "string", default: "all" },
    url: { type: "string" },
    perf: { type: "boolean", default: false },
  },
});
const rootDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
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

let server = null;
let base = values.url;
if (!base) {
  server = await createServer({
    root: rootDir,
    server: { port: 0, strictPort: false, open: false },
    logLevel: "error",
  });
  await server.listen();
  base = server.resolvedUrls?.local[0];
  if (!base) throw new Error("Vite did not provide a local URL.");
}
base = base.endsWith("/") ? base : `${base}/`;
const isExpectedFallback404 = (url) => {
  const pathname = new URL(url).pathname;
  const basePath = new URL(base).pathname;
  if (!pathname.startsWith(basePath)) return false;
  const segments = pathname.slice(basePath.length).split("/").filter(Boolean);
  return (
    (segments[0] === "tokens" || segments[0] === "registry") &&
    segments.length >= 2 &&
    segments.every((segment) => /^[a-z0-9][a-z0-9-]*$/.test(segment))
  );
};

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
      window.__qbEvents = [];
      new PerformanceObserver((list) =>
        window.__qbEvents.push(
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
          ...window.__qbEvents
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
await server?.close();
process.exit(failed ? 1 : 0);
