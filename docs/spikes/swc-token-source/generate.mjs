// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Emits the SWC gen2 token stylesheet (--swc-*) from design-data, in the shape of
// gen2/packages/swc/stylesheets/tokens.css. Reads everything through the design-data CLI and the
// repo's token and relationship files. Usage: node generate.mjs [--out tokens.css]

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../..", import.meta.url));
const cli =
  process.env.DESIGN_DATA_CLI ?? join(repo, "sdk/target/debug/design-data");
const PREFIX = "swc";
const PLATFORM = "web-components";
const outIndex = process.argv.indexOf("--out");
const out = outIndex > 0 ? process.argv[outIndex + 1] : "tokens.css";

const run = (...args) =>
  JSON.parse(
    execFileSync(cli, args, {
      cwd: repo,
      encoding: "utf8",
      maxBuffer: 1 << 29,
    }),
  );
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const readDir = (dir, suffix) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(suffix))
    .flatMap((f) => readJson(join(dir, f)));

// ---- inputs -------------------------------------------------------------------------------

const keys = run("dump-legacy-keys", "packages/design-data/tokens");
const applied = run(
  "query",
  "--platform",
  PLATFORM,
  "--filter",
  "property=*",
  "--format",
  "json",
);
const foundation = readDir(
  join(repo, "packages/design-data/tokens"),
  ".tokens.json",
);
const extension = readJson(
  join(repo, "platforms/web-components/extensions/tokens/swc-only.tokens.json"),
);
const removed = new Set(
  readJson(
    join(
      repo,
      "platforms/web-components/extensions/relationships/swc-unshipped.json",
    ),
  ).map((r) => r.uuid),
);
const relationships = readDir(
  join(repo, "packages/design-data/relationships"),
  ".json",
);

const keyOf = new Map(keys.map((k) => [k.uuid, k]));
const appliedIds = new Set(applied.map((r) => r.uuid));
const byUuid = new Map(
  [...foundation, ...extension, ...applied, ...relationships].map((r) => [
    r.uuid,
    r,
  ]),
);

// ---- members per shipped name -------------------------------------------------------------

const members = new Map();
const add = (name, member) =>
  (members.get(name) ?? members.set(name, []).get(name)).push(member);
for (const record of applied) {
  const k = keyOf.get(record.uuid);
  const name = record.name?.legacyKey ?? k?.legacyKey;
  if (name)
    add(name, {
      record,
      scheme: record.name?.colorScheme ?? k?.colorScheme ?? null,
      scale: record.name?.scale ?? k?.scale ?? null,
      deprecated: false,
    });
}
for (const record of relationships) {
  const k = keyOf.get(record.uuid);
  // Deprecated relationships are a frozen archive; the manifest cannot tell the 221 SWC still ships
  // from the rest, so none are emitted (the diff reports them as missing).
  if (!k || k.deprecated || removed.has(record.uuid)) continue;
  add(k.legacyKey, {
    record,
    scheme: k.colorScheme,
    scale: k.scale,
    deprecated: k.deprecated,
  });
}

// A name that has a live member ignores its deprecated ones.
for (const [name, list] of members) {
  if (list.some((m) => !m.deprecated))
    members.set(
      name,
      list.filter((m) => !m.deprecated),
    );
}
// Applied records can duplicate a name across non-variant members; the member list is kept whole.

// ---- value formatting (mirrors gen2 swc-tokens src/tokens.js) ------------------------------

const varName = (name) => `--${PREFIX}-${name}`;
const WEIGHTS = {
  light: "300",
  regular: "400",
  medium: "500",
  bold: "700",
  "extra-bold": "800",
  black: "900",
};

function convertRGB(input) {
  const match = typeof input === "string" && input.match(/rgba?\(([^)]+)\)/i);
  if (!match) return input;
  const raw = match[1].trim();
  let r, g, b, a;
  if (raw.includes(",")) [r, g, b, a] = raw.split(",").map((v) => v.trim());
  else {
    const parts = raw.split(/\s+/);
    const slash = parts.indexOf("/");
    if (slash === -1) [r, g, b] = parts;
    else (([r, g, b] = parts.slice(0, slash)), (a = parts[slash + 1]));
  }
  if (a !== undefined && !a.endsWith("%"))
    a = `${Math.round(parseFloat(a) * 100)}%`;
  return a === undefined ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${a})`;
}

const alias = (v) =>
  typeof v === "string" && /^\{(.+)\}$/.test(v)
    ? `var(${varName(v.slice(1, -1))})`
    : v;

function formatLiteral(name, record) {
  let value = record.value;
  if (Array.isArray(value)) {
    return value
      .map(
        (l) =>
          `${l.x} ${l.y} ${l.blur} ${l.spread} ${alias(convertRGB(l.color))}`,
      )
      .join(", ");
  }
  if (typeof value === "number") value = String(value);
  if (typeof value !== "string") return value;
  if (name.includes("font-weight")) return alias(WEIGHTS[value] ?? value);
  value = alias(convertRGB(value));
  if (
    name.includes("font-family") &&
    !name.includes("stack") &&
    !value.includes(",") &&
    !value.startsWith("var(")
  ) {
    return `'${value}'`;
  }
  if (name.includes("gradient-stop") && !value.includes("%"))
    return `${Math.floor(parseFloat(value) * 100)}%`;
  if (
    (name.includes("gradient-stop") || name.includes("corner-radius")) &&
    value.includes(".")
  ) {
    return `${Math.floor(parseFloat(value) * 100)}%`;
  }
  return value;
}

const shipped = new Set(members.keys());

const byConcept = new Map();
for (const r of byUuid.values()) {
  const id = r.conceptId ?? r.setUuid;
  if (id) (byConcept.get(id) ?? byConcept.set(id, []).get(id)).push(r);
}
const nameOf = (r) => r.name?.legacyKey ?? keyOf.get(r.uuid)?.legacyKey;

// A $ref names a concept or relationship set (every colorScheme or scale member of one token) or a single record.
function refTargets(ref) {
  return byConcept.get(ref) ?? (byUuid.has(ref) ? [byUuid.get(ref)] : []);
}

// One member to a CSS expression: an alias to a shipped name stays var(); any other alias resolves
// to the literal it points at, in the member's own color scheme and scale.
function express(name, record, ctx, depth = 0) {
  if (record.$ref) {
    const targets = refTargets(record.$ref);
    const targetName = targets.map(nameOf).find(Boolean);
    if (targetName && shipped.has(targetName) && targetName !== name)
      return `var(${varName(targetName)})`;
    const scheme = record.name?.colorScheme ?? ctx.scheme;
    const scale = record.name?.scale ?? ctx.scale;
    const target =
      targets.find(
        (t) =>
          (t.name?.colorScheme ?? null) === scheme &&
          (t.name?.scale ?? null) === scale,
      ) ??
      targets.find((t) => (t.name?.colorScheme ?? null) === scheme) ??
      targets.find((t) => !t.name?.colorScheme) ??
      targets[0];
    if (!target || depth > 8) return undefined;
    return express(name, target, { scheme, scale }, depth + 1);
  }
  return formatLiteral(name, record);
}

const pick = (list, key, value) => list.find((m) => m[key] === value);
const nonScaling = [];
const scaling = [];
const problems = [];

for (const name of [...members.keys()].sort()) {
  const list = members.get(name);
  const light = pick(list, "scheme", "light");
  const dark = pick(list, "scheme", "dark");
  const desktop = pick(list, "scale", "desktop");
  const mobile = pick(list, "scale", "mobile");
  const plain = list
    .filter((m) => !m.scheme || m.scheme === "wireframe")
    .filter((m) => !m.scale);
  const write = (n, v, bucket) =>
    v == null
      ? problems.push(`${n}: no value`)
      : bucket.push(`  ${varName(n)}: ${v};`);

  if (light && dark) {
    const l = express(name, light.record, { scheme: "light" });
    const d = express(name, dark.record, { scheme: "dark" });
    if (l === d) write(name, l, nonScaling);
    else if (!name.includes("color") && !name.match(/(\d+)$/)) {
      write(`${name}-light`, l, nonScaling);
      write(`${name}-dark`, d, nonScaling);
    } else write(name, `light-dark(${l}, ${d})`, nonScaling);
  } else if (desktop && mobile) {
    const d = express(name, desktop.record, { scale: "desktop" });
    const m = express(name, mobile.record, { scale: "mobile" });
    write(
      name,
      `var(--${PREFIX}-theme--sizeM, ${d}) var(--${PREFIX}-theme--sizeL, ${m})`,
      scaling,
    );
  } else if (plain.length)
    write(name, express(name, plain[0].record, {}), nonScaling);
  else
    problems.push(
      `${name}: members ${list.map((m) => `${m.scheme}/${m.scale}`).join(",")}`,
    );
}

const header = `/**
 * Copyright 2026 Adobe. All rights reserved.
 * Generated by docs/spikes/swc-token-source/generate.mjs from design-data (platform ${PLATFORM}).
 */
`;
writeFileSync(
  out,
  `${header}
:root,
:host {
${nonScaling.join("\n")}
}

:root,
:host,
.swc-theme {
${scaling.join("\n")}
}
`,
);
console.error(
  `wrote ${out}: ${nonScaling.length} fixed, ${scaling.length} scaling, ${problems.length} problems`,
);
if (problems.length) console.error(problems.slice(0, 20).join("\n"));
