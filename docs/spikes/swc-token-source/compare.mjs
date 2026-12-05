// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Token-by-token diff of two --swc-* stylesheets. Usage:
//   node compare.mjs <swc tokens.css> <generated tokens.css> [--json report.json]
// Each name is equal (same text), alias-only (same value once var() chains resolve, in light and dark,
// desktop and mobile), notation-only (same once color, number and percent notation is normalized),
// or different.

import { readFileSync, writeFileSync } from "node:fs";

const [theirsPath, oursPath] = process.argv.slice(2);
const jsonIndex = process.argv.indexOf("--json");

function parse(path) {
  const map = new Map();
  const text = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of text.matchAll(/^\s*--swc-([\w-]+):\s*([\s\S]*?);\s*$/gm)) {
    map.set(m[1], m[2].replace(/\s+/g, " ").trim());
  }
  return map;
}

const split = (s) => {
  const parts = [];
  let depth = 0,
    cur = "";
  for (const c of s) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) (parts.push(cur.trim()), (cur = ""));
    else cur += c;
  }
  parts.push(cur.trim());
  return parts;
};
function call(s, fn) {
  const i = s.indexOf(`${fn}(`);
  if (i < 0) return null;
  let depth = 0;
  for (let j = i + fn.length; j < s.length; j++) {
    if (s[j] === "(") depth++;
    if (s[j] === ")" && --depth === 0)
      return {
        start: i,
        end: j + 1,
        args: split(s.slice(i + fn.length + 1, j)),
      };
  }
  return null;
}

function resolve(map, expr, mode, depth = 0) {
  if (depth > 30 || expr == null) return expr;
  let s = expr;
  for (let guard = 0; guard < 60; guard++) {
    const ld = call(s, "light-dark");
    const v = call(s, "var");
    const first =
      ld && (!v || ld.start < v.start) ? ["ld", ld] : v ? ["var", v] : null;
    if (!first) break;
    const [kind, c] = first;
    let rep;
    if (kind === "ld") rep = c.args[mode.scheme === "dark" ? 1 : 0];
    else {
      const name = c.args[0];
      if (name === "--swc-theme--sizeM")
        rep = mode.scale === "desktop" ? c.args[1] : "";
      else if (name === "--swc-theme--sizeL")
        rep = mode.scale === "mobile" ? c.args[1] : "";
      else if (map.has(name.slice(6))) rep = map.get(name.slice(6));
      else rep = c.args[1] ?? `UNDEFINED(${name})`;
    }
    s =
      s.slice(0, c.start) + resolve(map, rep, mode, depth + 1) + s.slice(c.end);
  }
  return s.replace(/\s+/g, " ").trim();
}

const hex2 = (n) => Math.round(n);
function colorTuple(c) {
  let m = c.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join("");
    const a = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(a);
  }
  m = c.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const p = m[1].replace(/[,/]/g, " ").trim().split(/\s+/);
    let a =
      p[3] === undefined
        ? 1
        : p[3].endsWith("%")
          ? parseFloat(p[3]) / 100
          : parseFloat(p[3]);
    return [0, 1, 2].map((i) => hex2(parseFloat(p[i]))).concat(a);
  }
  return null;
}
const num = (n) => String(+parseFloat(n).toFixed(2));
function normalize(v) {
  return v
    .toLowerCase()
    .replace(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/g, (c) => {
      const t = colorTuple(c);
      return t ? `rgba(${t.slice(0, 3).join(",")},${+t[3].toFixed(2)})` : c;
    })
    .replace(/(-?\d*\.?\d+)%/g, (_, n) => num(parseFloat(n) / 100))
    .replace(/(-?\d*\.\d+)/g, (n) => num(n))
    .replace(/\( /g, "(")
    .replace(/ \)/g, ")")
    .replace(/'/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const theirs = parse(theirsPath);
const ours = parse(oursPath);
const modes = [
  { scheme: "light", scale: "desktop" },
  { scheme: "light", scale: "mobile" },
  { scheme: "dark", scale: "desktop" },
  { scheme: "dark", scale: "mobile" },
];
const family = (name, value) => {
  const v = `${value ?? ""}`;
  if (name.includes("drop-shadow") && /\dpx/.test(v)) return "shadow";
  if (/^(animation|swc-animation)/.test(name)) return "animation";
  if (
    /font-family|font-style|font-weight|-font$|font-size|line-height|letter|text-/.test(
      name,
    ) &&
    !/color/.test(name)
  )
    return "typography";
  if (
    /color|^(gray|blue|red|green|orange|yellow|purple|pink|magenta|cyan|indigo|seafoam|fuchsia|celery|chartreuse|cinnamon|silver|brown|turquoise|accent|neutral|informative|negative|positive|notice)-\d+$/.test(
      name,
    ) ||
    /^(#|rgb)/.test(v)
  )
    return "color";
  if (/opacity|ratio|multiplier|gradient-stop/.test(name))
    return "opacity/number";
  if (/\d(px|em|rem|%)\b|^-?\d*\.?\d+$/.test(v) || /sizeM/.test(v))
    return "dimension";
  return "other";
};

const rows = [];
const only = { theirs: [], ours: [] };
for (const [name, value] of theirs) {
  if (!ours.has(name)) {
    only.theirs.push(name);
    continue;
  }
  const o = ours.get(name);
  let status;
  if (
    normalize(value) === normalize(o) &&
    value.replace(/\s/g, "") === o.replace(/\s/g, "")
  )
    status = "equal";
  else {
    const rt = modes.map((m) => resolve(theirs, value, m));
    const ro = modes.map((m) => resolve(ours, o, m));
    if (rt.every((x, i) => x === ro[i])) status = "alias-only";
    else if (rt.every((x, i) => normalize(x) === normalize(ro[i])))
      status = "notation-only";
    else status = "different";
    rows.push({
      name,
      status,
      theirs: value,
      ours: o,
      resolvedTheirs: rt[0] === rt[2] ? rt[0] : rt,
      resolvedOurs: ro[0] === ro[2] ? ro[0] : ro,
    });
    continue;
  }
  rows.push({ name, status, theirs: value, ours: o });
}
for (const name of ours.keys()) if (!theirs.has(name)) only.ours.push(name);

const table = {};
for (const r of rows) {
  const f = family(r.name, r.theirs);
  r.family = f;
  const t = (table[f] ??= {
    equal: 0,
    "alias-only": 0,
    "notation-only": 0,
    different: 0,
  });
  t[r.status]++;
}
const total = { equal: 0, "alias-only": 0, "notation-only": 0, different: 0 };
for (const t of Object.values(table)) for (const k in total) total[k] += t[k];
console.log(
  `SWC tokens: ${theirs.size}; generated: ${ours.size}; shared: ${rows.length}`,
);
console.log(
  `only in SWC: ${only.theirs.length}; only in generated: ${only.ours.length}`,
);
console.table({ ...table, TOTAL: total });
if (jsonIndex > 0)
  writeFileSync(
    process.argv[jsonIndex + 1],
    JSON.stringify({ table, total, only, rows }, null, 1),
  );
