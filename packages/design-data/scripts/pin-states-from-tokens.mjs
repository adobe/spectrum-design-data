// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Pins the interaction state a relationship record's token names into `scope.options.state`,
// so the record states it in scope instead of only in the token name (slice H1 of hzje.30).
// Rules:
//   - The token's `name.state` entries are split the way `state_ids` does (`selected-x` ->
//     selected + x; key-focus/focus-visible -> keyboard-focus; active/pressed -> down), except
//     that `focus` stays `focus` (owner decision: focus and keyboard-focus are not merged). A
//     `focus` pin is written only when the component declares `focus`, else it is reported.
//   - `default` is never pinned (an unpinned record is the default state).
//   - When every remaining state is declared by the component (`states[].name`), the record gets
//     `scope.options.state = [..]` (the array form of PR 2293).
// Reported and never written (judgement): a state the component does not declare; a record that
// already pins isSelected/isDisabled (a render would change); a record whose state differs from
// the token. A token state `disabled`/`selected` alone pins the boolean `isDisabled`/`isSelected`
// (true) when the component declares it (slice H2); with other states it is reported.
// A token `variant: static` with colorFamily white/black pins `staticColor` when declared.
// Skipped: deprecated records, `legacyKey` records (unless
// --legacy-key), records with an own value and no `$ref`.
// Not implemented here: default pins.
//
// Usage: node scripts/pin-states-from-tokens.mjs [--report|--write|--check]
//          [--family a,b] [--totals] [--legacy-key] [<design-data dir>]
// Same CLI as decompose-fused-properties.mjs. Run prettier on written files.

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isLive, loadContext } from "./decompose-fused-properties.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));

/** The `visual.rs` `state_ids` split of one legacy state name, but `focus` is kept as `focus`. */
export function stateIds(raw) {
  const out = [];
  const rest = raw.startsWith("selected-")
    ? raw.slice("selected-".length)
    : null;
  if (rest !== null) out.push("selected");
  const r = rest ?? raw;
  out.push(
    ["key-focus", "focus-visible"].includes(r)
      ? "keyboard-focus"
      : ["active", "pressed"].includes(r)
        ? "down"
        : r,
  );
  return out;
}

const asList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const sameSet = (a, b) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** Plans one record. `ctx`: { component, tokens, legacyKey }. */
export function plan(record, ctx) {
  const out = (status, rule, notes = [], next = null) => ({
    status,
    rule,
    notes,
    next,
  });
  const token = ctx.tokens.get(record.$ref);
  const raw = asList(token?.name?.state);
  if (record.legacyKey && !ctx.legacyKey) return out("skipped", "legacyKey");
  if (record.value !== undefined && record.$ref === undefined)
    return out("skipped", "own value");
  const optDecl = new Set(Object.keys(ctx.component.options ?? {}));
  const opts = record.scope?.options ?? {};
  // staticColor: token variant static + colorFamily white/black (transparent-static-* is not it).
  const sc =
    token?.name?.variant === "static" &&
    ["white", "black"].includes(token.name.colorFamily) &&
    optDecl.has("staticColor")
      ? token.name.colorFamily
      : null;
  if (sc && opts.staticColor !== undefined && opts.staticColor !== sc)
    return out("judgement", "staticColor differs", [
      `scope pins ${JSON.stringify(opts.staticColor)}, token says ${sc}`,
    ]);
  const setStatic =
    sc && opts.staticColor === undefined ? { staticColor: sc } : {};
  if (!raw.length)
    return Object.keys(setStatic).length
      ? out(
          "mechanical",
          "staticColor from token",
          [],
          [
            {
              ...record,
              scope: { ...record.scope, options: { ...opts, ...setStatic } },
            },
          ],
        )
      : out("ok", "");

  const ids = [...new Set(raw.flatMap(stateIds))];
  const states = ids.filter((s) => s !== "default");
  if (!states.length) return out("ok", "");
  if (states.includes("selected") || states.includes("disabled")) {
    const rest = states.filter((s) => s !== "selected" && s !== "disabled");
    const bools = states
      .filter((s) => s === "selected" || s === "disabled")
      .map((s) => (s === "selected" ? "isSelected" : "isDisabled"));
    if (rest.length || !bools.every((o) => optDecl.has(o)))
      return out("judgement", rest.length ? "partial" : "undeclared option", [
        `token state ${JSON.stringify(raw)}: ${
          rest.length
            ? `${rest.join("/")} not pinned with selected/disabled`
            : `${bools.join("/")} not declared`
        }`,
      ]);
    const bad = bools.filter((o) => opts[o] !== undefined && opts[o] !== true);
    if (bad.length)
      return out("judgement", "boolean differs", [
        `scope pins ${bad.map((o) => `${o}=${JSON.stringify(opts[o])}`).join(", ")}, token says true`,
      ]);
    const add = Object.fromEntries(
      bools.filter((o) => opts[o] === undefined).map((o) => [o, true]),
    );
    const all = { ...add, ...setStatic };
    return Object.keys(all).length
      ? out(
          "mechanical",
          "boolean from token",
          [],
          [
            {
              ...record,
              scope: { ...record.scope, options: { ...opts, ...all } },
            },
          ],
        )
      : out("ok", "");
  }
  const declared = new Set((ctx.component.states ?? []).map((s) => s.name));
  const undeclared = states.filter((s) => !declared.has(s));
  if (undeclared.length)
    return out("judgement", "undeclared state", [
      `${undeclared.join("/")} is not a state of ${ctx.component.name}`,
    ]);

  const options = { ...(record.scope?.options ?? {}), ...setStatic };
  const pinned = asList(options.state);
  if (pinned.length) {
    return sameSet(pinned, states)
      ? Object.keys(setStatic).length
        ? out(
            "mechanical",
            "staticColor from token",
            [],
            [{ ...record, scope: { ...record.scope, options } }],
          )
        : out("ok", "")
      : out("judgement", "state differs", [
          `scope pins ${JSON.stringify(pinned)}, token says ${JSON.stringify(
            states,
          )}`,
        ]);
  }
  const clash = ["isSelected", "isDisabled"].filter(
    (o) => options[o] !== undefined,
  );
  if (clash.length)
    return out("judgement", "pins selected/disabled", [
      `already pins ${clash.join("/")}: a state pin would change the render`,
    ]);
  return out(
    "mechanical",
    "state from token",
    [],
    [
      {
        ...record,
        scope: { ...record.scope, options: { ...options, state: states } },
      },
    ],
  );
}

export function planFile(records, name, base, legacyKey = false) {
  const component = base.components.get(name) ?? { name };
  const ctx = { ...base, component, legacyKey };
  return records.map((r) =>
    isLive(r)
      ? plan(r, ctx)
      : { status: "deprecated", rule: "", notes: [], next: null },
  );
}

export function totals(rows) {
  const t = {};
  for (const r of rows) {
    if (!["mechanical", "judgement", "skipped"].includes(r.status)) continue;
    const k = r.status === "skipped" ? `skipped (${r.rule})` : r.status;
    t[k] = (t[k] ?? 0) + 1;
    if (r.status === "judgement")
      t[`  judgement: ${r.rule}`] = (t[`  judgement: ${r.rule}`] ?? 0) + 1;
  }
  return t;
}

function main() {
  const args = process.argv.slice(2);
  const flag = (f) => args.includes(f);
  const family = args.includes("--family")
    ? args[args.indexOf("--family") + 1].split(",")
    : null;
  const dir = resolve(
    args.filter(
      (a, i) => !a.startsWith("--") && args[i - 1] !== "--family",
    )[0] ?? join(here, ".."),
  );
  const write = flag("--write");
  const check = flag("--check");
  const base = loadContext(dir);
  const all = [];
  let pending = 0;
  for (const f of base.files) {
    const name = f.slice(0, -5);
    if (family && !family.includes(name)) continue;
    const path = join(dir, "relationships", f);
    const records = JSON.parse(readFileSync(path, "utf8"));
    const rows = planFile(records, name, base, flag("--legacy-key")).map(
      (res, i) => ({ name, record: records[i], ...res }),
    );
    all.push(...rows);
    pending += rows.filter((r) => r.status === "mechanical").length;
    if (write && rows.some((r) => r.status === "mechanical")) {
      const next = rows.flatMap((r) =>
        r.status === "mechanical" ? r.next : [r.record],
      );
      writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
    }
  }
  if (!flag("--totals") && !check) {
    console.log(
      "| family | uuid | token | old | new | rule |\n| --- | --- | --- | --- | --- | --- |",
    );
    for (const r of all.filter((x) =>
      ["mechanical", "judgement", "skipped"].includes(x.status),
    )) {
      const sc = r.record.scope;
      const tok = asList(base.tokens.get(r.record.$ref)?.name?.state).join("+");
      const old = sc.options?.state ? JSON.stringify(sc.options.state) : "-";
      const nw = r.next
        ? JSON.stringify(r.next[0].scope.options.state)
        : `**${r.status}**`;
      console.log(
        `| ${r.name} | ${r.record.uuid?.slice(0, 8)} | ${
          sc.property
        }: ${tok} | ${old} | ${nw} | ${r.rule}${
          r.notes.length ? ` (${r.notes.join("; ")})` : ""
        } |`,
      );
    }
  }
  console.log(
    `\nTotals${family ? ` (${family.join(", ")})` : " (all families)"}:`,
  );
  for (const [k, v] of Object.entries(totals(all)).sort())
    console.log(`  ${k}: ${v}`);
  console.log(
    write ? `wrote ${pending} records` : `${pending} records to change`,
  );
  if (check && pending) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
