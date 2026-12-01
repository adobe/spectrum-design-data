// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Generates the data behind the /specs/ keyboard and ARIA map and the coverage board from the
// design data in the build: behavior contracts, patterns, platform key bindings, the exemption
// registry and the component records. Nothing here is typed in by hand: counts and rows come
// from the files, so they cannot go stale. It reads the contract; it does not run it.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Event intents (`category: event`): what a platform raises, not what a key names. Mirrors
// INTERACTION_EVENTS in sdk/core/src/behavior.rs. The navigation intents stay in the map
// through the collection's `traversal`.
const EVENTS = new Set([
  "focus",
  "blur",
  "press-start",
  "press-end",
  "press-cancel",
  "pointer-enter",
  "pointer-leave",
  "navigate-next",
  "navigate-previous",
  "navigate-first",
  "navigate-last",
  "move",
  "timeout",
]);

// The binding events that raise an intent (as in the spec sheet's Keyboard section).
const raisedBy = (intent) =>
  intent === "activate"
    ? ["press-start", "press-end"]
    : intent === "navigate-items" || intent === "navigate-options"
      ? ["navigate-next", "navigate-previous"]
      : [intent];

const asList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

// The keys `entry` (one role's binding) gives `intent`, in binding order. Never a default.
function boundKeys(entry, intent) {
  const events = raisedBy(intent);
  const keys = [];
  for (const e of entry?.keyboard ?? []) {
    const raises = ["down", "up"].some((p) =>
      asList(e[p]).some((i) => events.includes(i)),
    );
    if (raises && !keys.includes(e.key)) keys.push(e.key);
  }
  return keys;
}

// A contract (or a collection item) flattened with the patterns it extends: base first, so
// the contract wins.
function flatten(raw, patterns) {
  const chain = [];
  const seen = new Set();
  const queue = [...asList(raw.extends)];
  while (queue.length) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    const p = patterns[name];
    if (!p) continue;
    queue.push(...asList(p.extends));
    chain.push(p);
  }
  const layers = [...chain.reverse(), raw];
  return {
    parts: Object.assign({}, ...layers.map((l) => l.parts ?? {})),
    transitions: [
      ...asList(raw.transitions),
      ...chain.flatMap((p) => asList(p.transitions)),
    ],
    semantics: raw.semantics ?? {},
  };
}

const describeSemantic = (v) => ({
  ariaState: v.ariaState,
  map: v.map ?? null,
  copies: v.copy === true,
  axis: v.axis ?? null,
  absentWhen: v.absentWhen ?? null,
});

function summarize(contract, contracts, patterns, platforms) {
  const levels = [{ item: false, m: flatten(contract, patterns) }];
  const col = contract.collection;
  if (col) {
    const raw = typeof col.item === "string" ? contracts[col.item] : col.item;
    if (raw) levels.push({ item: true, m: flatten(raw, patterns) });
  }
  const parts = [];
  const intents = [];
  const add = (i) => {
    if (typeof i === "string" && !EVENTS.has(i) && !intents.includes(i))
      intents.push(i);
  };
  const semantics = [];
  for (const { item, m } of levels) {
    for (const [name, p] of Object.entries(m.parts))
      parts.push({
        name,
        item,
        role: p.role ?? null,
        focus: p.focus ?? null,
      });
    for (const t of m.transitions) add(t.on);
    for (const p of Object.values(m.parts)) {
      add(p.press);
      asList(p.handles).forEach(add);
    }
    for (const [part, facets] of Object.entries(m.semantics))
      for (const [source, v] of Object.entries(facets))
        semantics.push({ part, item, source, ...describeSemantic(v) });
  }
  if (col?.traversal) {
    intents.push("navigate-next", "navigate-previous");
    if (col.traversal.first) intents.push("navigate-first");
    if (col.traversal.last) intents.push("navigate-last");
  }
  const roles = [...new Set(parts.map((p) => p.role).filter(Boolean))];
  // keys[platform][intent] = [{ role, keys }]; an empty list means the platform leaves the
  // intent to the adapter. A platform with no bindings file has no `keys` entry at all.
  const keys = {};
  for (const p of platforms.filter((p) => p.bindings)) {
    keys[p.id] = Object.fromEntries(
      intents.map((i) => [
        i,
        roles
          .map((role) => ({
            role,
            keys: boundKeys(p.bindings.roles?.[role], i),
          }))
          .filter((e) => e.keys.length),
      ]),
    );
  }
  return {
    component: contract.component,
    patterns: asList(contract.extends),
    parts,
    intents,
    semantics,
    keys,
    wcag: asList(contract.wcag).map((w) => ({
      criterion: w.criterion,
      level: w.level,
      title: w.title,
    })),
  };
}

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const jsonIn = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => readJson(join(dir, f)));

/**
 * @param {string} dataDir packages/design-data
 * @param {{id: string, label: string, bindings?: string}[]} hubPlatforms hub platforms; `bindings`
 *   names a file in behaviors/bindings (absent: no bindings file, intents only)
 * @param {{component: string, visual: boolean}[]} sheets the generated spec-sheet index
 */
export function buildBehaviorMap(dataDir, hubPlatforms, sheets = []) {
  const behaviors = join(dataDir, "behaviors");
  const contractList = jsonIn(behaviors);
  const contracts = Object.fromEntries(
    contractList.map((c) => [c.component, c]),
  );
  const patterns = Object.fromEntries(
    jsonIn(join(behaviors, "patterns")).map((p) => [p.pattern, p]),
  );
  const platforms = hubPlatforms.map((p) => {
    const file =
      p.bindings && join(behaviors, "bindings", `${p.bindings}.json`);
    const bindings = file && existsSync(file) ? readJson(file) : null;
    return {
      id: p.id,
      label: p.label,
      bindings,
      platform: bindings?.platform ?? null,
    };
  });

  const registry = (f) => readJson(join(dataDir, "registry", f)).values;
  const exemptions = new Map(
    registry("behavior-exemptions.json").map((e) => [e.id, e.reason]),
  );
  const reasons = Object.fromEntries(
    registry("exemption-reasons.json").map((r) => [r.id, r]),
  );

  const sheetByName = new Map(sheets.map((s) => [s.component, s]));
  const components = jsonIn(join(dataDir, "components")).map((c) => {
    const name = c.name;
    const has = contracts[name]
      ? "contract"
      : exemptions.has(name)
        ? "exempt"
        : "neither";
    return {
      component: name,
      displayName: c.displayName ?? name,
      status: has,
      reason: exemptions.get(name) ?? null,
      legacyRole: c.accessibility?.role ?? null,
      sheet: sheetByName.has(name),
      visual: Boolean(sheetByName.get(name)?.visual),
    };
  });

  return {
    platforms: platforms.map(({ id, label, platform, bindings }) => ({
      id,
      label,
      bindingsPlatform: platform,
      hasKeys: Boolean(bindings),
    })),
    reasons,
    components,
    contracts: contractList.map((c) =>
      summarize(c, contracts, patterns, platforms),
    ),
  };
}
