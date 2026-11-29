// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Contract: every populated implementations[] entry (foundation components/*.json and
// platforms/<id>/extensions/implementations/*.json) names a package that resolves and a
// componentName that the installed package exports. No network: a package that is not
// installed is listed as skipped, never failed. shortcut: unstamped entries are checked
// only when installed; follow-up: lint stale entries / verifiedAgainst.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const jsonIn = (d) =>
  readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => join(d, f));

// group name -> files holding implementations[]
const groups = { foundation: jsonIn(join(root, "packages/design-data/components")) };
for (const p of readdirSync(join(root, "platforms"))) {
  try {
    groups[p] = jsonIn(join(root, "platforms", p, "extensions/implementations"));
  } catch {} // platform without implementation fragments
}

const pkgOf = (e) =>
  e.package ?? e.importPath?.split("/").slice(0, e.importPath.startsWith("@") ? 2 : 1).join("/");

// Real runtime import: s2 pulls .css (stubbed by a loader hook), spectrum-wc touches DOM
// globals at load (minimal shim). shortcut: a DOM-touching upgrade may need more shim.
register(
  "data:text/javascript," +
    encodeURIComponent(
      `export async function load(u, c, n) { if (/\\.css(\\?.*)?$/.test(u)) return { format: "module", source: "export default {};", shortCircuit: true }; return n(u, c); }`,
    ),
);
class El {
  addEventListener() {}
  removeEventListener() {}
  attachShadow() {
    return new El();
  }
  setAttribute() {}
  getAttribute() {}
}
const domShim = {
  window: globalThis,
  addEventListener() {},
  removeEventListener() {},
  document: {
    createTreeWalker: () => ({}), createElement: () => new El(), adoptedStyleSheets: [],
    addEventListener() {}, head: new El(), documentElement: new El(), body: new El(),
    createComment: () => ({}), createTextNode: () => ({}), importNode: () => ({}),
  },
  Document: El, DocumentFragment: El, HTMLElement: El, HTMLSlotElement: El, Element: El, Node: El,
  ShadowRoot: El, SVGElement: El, Event: class {}, CustomEvent: class {},
  CSSStyleSheet: class { replaceSync() {} },
  customElements: { define() {}, get() {}, whenDefined: async () => {} },
  MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  getComputedStyle: () => ({}), requestAnimationFrame: () => 0,
};
const installed = async (pkg) => {
  try {
    import.meta.resolve(pkg, pathToFileURL(join(root, "package.json")));
    return true;
  } catch {
    return false;
  }
};
const loaded = new Map();
async function load(spec) {
  if (!loaded.has(spec)) {
    const { warn, info, log } = console;
    console.warn = console.info = console.log = () => {};
    // The shim only for wc: a fake window breaks s2.
    const wc = spec.startsWith("@adobe/spectrum-wc");
    const saved = Object.fromEntries(Object.keys(domShim).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
    if (wc) Object.defineProperties(globalThis, Object.fromEntries(Object.entries(domShim).map(([k, value]) => [k, { value, configurable: true, writable: true }])));
    try {
      loaded.set(spec, await import(import.meta.resolve(spec, pathToFileURL(join(root, "package.json")))));
    } finally {
      if (wc) for (const [k, d] of Object.entries(saved)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k];
      Object.assign(console, { warn, info, log });
    }
  }
  return loaded.get(spec);
}

const allow = readJson(join(dirname(fileURLToPath(import.meta.url)), "implementations-contract.allow.json"));
const rel = (f) => f.slice(root.length + 1);

for (const [group, files] of Object.entries(groups)) {
  test(`implementations resolve to real exports: ${group}`, async () => {
    const skipped = [];
    const failed = [];
    let total = 0;
    let checked = 0;
    for (const file of files) {
      for (const e of readJson(file).implementations ?? []) {
        const pkg = pkgOf(e);
        if (!pkg) continue;
        total++;
        const where = `${rel(file)} ${e.componentName} (${pkg})`;
        let mod;
        try {
          mod = await load(e.importPath ?? pkg);
        } catch (err) {
          if (err.code === "ERR_MODULE_NOT_FOUND" || err.code === "ERR_PACKAGE_PATH_NOT_EXPORTED") {
            if (!(await installed(pkg))) {
              skipped.push(`not installed: ${where}`);
              continue;
            }
          }
          failed.push(`cannot load ${e.importPath ?? pkg}: ${where}: ${err.message}`);
          checked++;
          continue;
        }
        checked++;
        if (mod[e.componentName] === undefined) {
          const known = allow.knownFailures.find((k) => k.file === rel(file) && k.componentName === e.componentName);
          if (!known) failed.push(`not a runtime export: ${where}`);
        }
      }
    }
    if (skipped.length) console.log(`${group}: ${skipped.length} skipped\n${skipped.join("\n")}`);
    console.log(`${group}: ${checked} checked`);
    assert.deepEqual(failed, []);
    // Guard: a group with entries must check some, unless allow-listed (e.g. a Swift package).
    if (total > 0 && checked === 0) assert.ok(group in allow.unchecked, `${group}: ${total} entries, 0 checked`);
  });
}
