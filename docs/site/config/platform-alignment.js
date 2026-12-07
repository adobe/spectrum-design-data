/*
Copyright 2026 Adobe. All rights reserved.
This file is licensed to you under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License. You may obtain a copy
of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.
*/

/**
 * Renders the "Platform alignment" page from platforms/metrics/history.jsonl.
 * Reads committed snapshots only: it formats numbers, it never recomputes them.
 * Unknown (additive) fields in a snapshot are ignored.
 */

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  latestSnapshot,
  sortSnapshots,
} from "../../../tools/platform-usage/lib/history.mjs";
import {
  BASIS_NOTE,
  DESIGN_DATA_ONLY_NOTE,
  basisOf,
  figmaOnlyPercent,
} from "../../../tools/platform-usage/lib/figma-basis.mjs";
import { readHistory } from "../../../tools/platform-usage/lib/validate-history.mjs";

export const HISTORY_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../platforms/metrics/history.jsonl",
);

const NAMES = {
  "web-components": "Web Components",
  "react-spectrum": "React Spectrum",
  ios: "iOS",
  android: "Android",
};
const GROUP_NAMES = { web: "Web", mobile: "Mobile" };
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
const name = (id) => own(NAMES, id) ?? id;
const groupName = (id) => own(GROUP_NAMES, id) ?? id;

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
const num = (n) =>
  typeof n === "number" && Number.isFinite(n)
    ? n.toLocaleString("en-US")
    : "n/a";
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
/** A platform with no manifest has null manifest-derived counts: nothing to draw or divide. */
const hasCounts = (p) =>
  ["unchanged", "overridden", "notShipped", "platformOnly"].every(
    (k) => typeof p.shipped[k] === "number",
  );

/** Read the committed history; a bad file fails the build with file, line and field. */
export function loadHistory(file = HISTORY_FILE) {
  return sortSnapshots(readHistory(file));
}

/** The date of each snapshot; the snapshot key is added when two share a date. */
const snapshotLabels = (history) =>
  history.map((s) =>
    history.filter((o) => stamp(o) === stamp(s)).length > 1
      ? `${stamp(s)} (${s.snapshot})`
      : stamp(s),
  );

const stamp = (s) => s.asOf?.date ?? s.snapshot;
const ids = (s) => Object.keys(s.platforms).sort();
const days = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** Reasons a platform's figures need a caution, in plain words. */
export function cautions(p, latest, id) {
  const out = [];
  if (p.stale) {
    const others = ids(latest)
      .filter((o) => !latest.platforms[o].stale)
      .map((o) => latest.platforms[o].asOf.foundationPin);
    out.push({
      kind: "Stale",
      text: `Its foundation version (${p.asOf.foundationPin}) differs from the version the other platforms use${others.length ? ` (${[...new Set(others)].join(", ")})` : ""}, so its figures are not comparable until its foundation version is refreshed.`,
    });
  }
  if (p.valueDifferences?.unstableNames > 0 || p.recordsUnstable) {
    out.push({
      kind: "Not stable",
      text: p.recordsUnstable
        ? "The tooling returned different records on two runs, so these figures are not reproducible."
        : `The tooling resolved ${num(p.valueDifferences.unstableNames)} values differently on repeat runs; the value-difference count leaves them out and varies from run to run.`,
    });
  }
  return out;
}

const reliance = (p) => {
  const d = p.deprecatedReliance;
  if (!d || typeof d !== "object") return null;
  return typeof d.deprecatedOnly === "number" ? d.deprecatedOnly : null;
};

const SERIES_STYLE = [
  { dash: "", shape: "circle" },
  { dash: "6 3", shape: "square" },
  { dash: "2 3", shape: "diamond" },
  { dash: "10 3 2 3", shape: "triangle" },
];

function marker(shape, x, y) {
  const r = 4;
  if (shape === "square") {
    return `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}"/>`;
  }
  if (shape === "diamond") {
    return `<polygon points="${x},${y - r - 1} ${x + r + 1},${y} ${x},${y + r + 1} ${x - r - 1},${y}"/>`;
  }
  if (shape === "triangle") {
    return `<polygon points="${x},${y - r - 1} ${x + r + 1},${y + r} ${x - r - 1},${y + r}"/>`;
  }
  return `<circle cx="${x}" cy="${y}" r="${r}"/>`;
}

export const CHART_VIEWBOX_W = 720;
export const CHART_MIN_WIDTH_PX = 560;
export const CHART_FONT_PX = 16;

const SEGMENTS = [
  ["unchanged", "Same as the foundation", "pa-unchanged"],
  ["overridden", "Overridden (value changed)", "pa-overridden"],
  ["notShipped", "Foundation records not shipped", "pa-notshipped"],
  ["platformOnly", "Platform-only (not in the foundation)", "pa-only"],
];

function stackedBars(s) {
  const pl = ids(s);
  const max = Math.max(
    1,
    ...pl
      .filter((id) => hasCounts(s.platforms[id]))
      .map((id) => {
        const x = s.platforms[id].shipped;
        return x.unchanged + x.overridden + x.notShipped + x.platformOnly;
      }),
  );
  const W = CHART_VIEWBOX_W;
  const label = 130;
  const barW = W - label - 10;
  const rowH = 38;
  let y = 6;
  const rows = [];
  for (const id of pl) {
    const x = s.platforms[id].shipped;
    let cx = label;
    const segs = hasCounts(s.platforms[id])
      ? SEGMENTS.map(([k, , cls]) => {
          const w = (x[k] / max) * barW;
          const r = `<rect class="${cls}" x="${cx.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="24"/>`;
          cx += w;
          return r;
        }).join("")
      : `<text x="${label}" y="${y + 17}">n/a: no manifest, so the split is not computed</text>`;
    rows.push(
      `<text x="${label - 8}" y="${y + 17}" text-anchor="end">${esc(name(id))}</text>${segs}`,
    );
    y += rowH;
  }
  const alt = pl
    .map((id) => {
      const x = s.platforms[id].shipped;
      if (!hasCounts(s.platforms[id])) {
        return `${name(id)}: n/a (no manifest)`;
      }
      return `${name(id)}: ${num(x.unchanged)} same, ${num(x.overridden)} overridden, ${num(x.notShipped)} not shipped, ${num(x.platformOnly)} platform-only`;
    })
    .join(". ");
  const legend = SEGMENTS.map(
    ([, text, cls]) =>
      `<li><svg width="18" height="14" aria-hidden="true" focusable="false"><rect class="${cls}" x="0" y="0" width="18" height="14"/></svg> ${esc(text)}</li>`,
  ).join("");
  const rowsTable = pl
    .map((id) => {
      const x = s.platforms[id].shipped;
      return `<tr><th scope="row">${esc(name(id))}</th><td>${num(x.unchanged)}</td><td>${num(x.overridden)}</td><td>${num(x.notShipped)}</td><td>${num(x.platformOnly)}</td></tr>`;
    })
    .join("");
  return `<figure class="pa-figure">
${wrap(`<svg class="pa-chart" viewBox="0 0 ${W} ${y + 4}" role="img" aria-label="${esc(alt)}">${PATTERNS}${rows.join("")}</svg>`, "What each platform ships: chart")}
<ul class="pa-legend">${legend}</ul>
<details class="pa-data"><summary>Show the numbers</summary>
${wrap(`<table class="pa-table"><caption>Records by platform, as of ${esc(stamp(s))}</caption><thead><tr><th scope="col">Platform</th><th scope="col">Same as foundation</th><th scope="col">Overridden</th><th scope="col">Not shipped</th><th scope="col">Platform-only</th></tr></thead><tbody>${rowsTable}</tbody></table>`, "What each platform ships: numbers")}</details>
</figure>`;
}

const PATTERNS = `<defs>
<pattern id="pa-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="pa-bg-over"/><line x1="0" y1="0" x2="0" y2="6" class="pa-line"/></pattern>
<pattern id="pa-dots" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" class="pa-bg-only"/><circle cx="3" cy="3" r="1.3" class="pa-dot"/></pattern>
</defs>`;

function burnDown(history) {
  const labels = snapshotLabels(history);
  const pl = [...new Set(history.flatMap(ids))].sort();
  const series = pl.map((id) => ({
    id,
    points: history
      .map((s, i) => ({
        i,
        at: labels[i],
        v: s.platforms[id] ? reliance(s.platforms[id]) : null,
      }))
      .filter((p) => p.v !== null),
  }));
  const has = series.filter((s) => s.points.length);
  const multi = has.some((s) => s.points.length >= 2);
  let svg = "";
  if (multi) {
    const W = CHART_VIEWBOX_W;
    const H = 260;
    const m = { l: 50, r: 20, t: 14, b: 40 };
    const stamps = labels;
    const max = Math.max(1, ...has.flatMap((s) => s.points.map((p) => p.v)));
    const X = (i) =>
      m.l +
      (stamps.length === 1 ? 0 : (i / (stamps.length - 1)) * (W - m.l - m.r));
    const Y = (v) => H - m.b - (v / max) * (H - m.t - m.b);
    const parts = [
      `<line class="pa-axis" x1="${m.l}" y1="${H - m.b}" x2="${W - m.r}" y2="${H - m.b}"/>`,
      `<line class="pa-axis" x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${H - m.b}"/>`,
      `<text x="${m.l - 6}" y="${Y(0) + 4}" text-anchor="end">0</text>`,
      `<text x="${m.l - 6}" y="${Y(max) + 4}" text-anchor="end">${num(max)}</text>`,
      ...stamps.map(
        (a, i) =>
          `<text x="${X(i)}" y="${H - 14}" text-anchor="middle">${esc(a)}</text>`,
      ),
    ];
    has.forEach((s, i) => {
      const st = SERIES_STYLE[i % SERIES_STYLE.length];
      const pts = s.points.map((p) => `${X(p.i)},${Y(p.v)}`).join(" ");
      parts.push(
        `<polyline class="pa-line-series pa-s${i % 4}" fill="none" ${st.dash ? `stroke-dasharray="${st.dash}"` : ""} points="${pts}"/>`,
        `<g class="pa-marker pa-s${i % 4}">${s.points.map((p) => marker(st.shape, X(p.i), Y(p.v))).join("")}</g>`,
      );
    });
    const alt = has
      .map(
        (s) =>
          `${name(s.id)}: ${s.points.map((p) => `${num(p.v)} on ${p.at}`).join(", ")}`,
      )
      .join(". ");
    const legend = has
      .map((s, i) => {
        const st = SERIES_STYLE[i % SERIES_STYLE.length];
        return `<li><svg width="34" height="14" aria-hidden="true" focusable="false"><line class="pa-line-series pa-s${i % 4}" x1="0" y1="7" x2="26" y2="7" ${st.dash ? `stroke-dasharray="${st.dash}"` : ""}/><g class="pa-marker pa-s${i % 4}">${marker(st.shape, 13, 7)}</g></svg> ${esc(name(s.id))}</li>`;
      })
      .join("");
    svg = `${wrap(`<svg class="pa-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Legacy names still relied on, per platform, over time. ${esc(alt)}">${parts.join("")}</svg>`, "Legacy names over time: chart")}<ul class="pa-legend">${legend}</ul>`;
  }
  const head = labels.map((l) => `<th scope="col">${esc(l)}</th>`).join("");
  const body = pl
    .map(
      (id) =>
        `<tr><th scope="row">${esc(name(id))}</th>${history
          .map((s) => {
            const p = s.platforms[id];
            if (!p) return "<td>not in this snapshot</td>";
            const v = reliance(p);
            return `<td>${v === null ? "not computed" : num(v)}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("");
  const note = multi
    ? ""
    : `<p class="pa-note">One snapshot so far. A line appears here once there are two.</p>`;
  return `<figure class="pa-figure">${svg}${note}${wrap(`<table class="pa-table"><caption>Legacy names still relied on, per snapshot</caption><thead><tr><th scope="col">Platform</th>${head}</tr></thead><tbody>${body}</tbody></table>`, "Legacy names over time: numbers")}</figure>`;
}

/** 0 to 4; an overlap of exactly 1 stays in the top level. */
export const heatLevel = (j) => Math.min(4, Math.floor(j * 5));

function heatmap(s) {
  const pl = ids(s).filter((id) =>
    s.pairwise.pairs.some((p) => p.a === id || p.b === id),
  );
  const cell = (a, b) => {
    if (a === b) return `<td>—</td>`;
    const p = s.pairwise.pairs.find(
      (x) => (x.a === a && x.b === b) || (x.a === b && x.b === a),
    );
    if (!p) return `<td>n/a</td>`;
    const lvl = heatLevel(p.jaccard);
    return `<td data-heat="${lvl}"><strong>${p.jaccard.toFixed(2)}</strong><br><span class="pa-heat-sub">${num(p.both)} of ${num(p.union)}</span></td>`;
  };
  const head = pl.map((id) => `<th scope="col">${esc(name(id))}</th>`).join("");
  const rows = pl
    .map(
      (a) =>
        `<tr><th scope="row">${esc(name(a))}</th>${pl.map((b) => cell(a, b)).join("")}</tr>`,
    )
    .join("");
  const stale = pl.filter((id) => s.platforms[id].stale).map(name);
  return `<table class="pa-table pa-heatmap"><caption>Overlap score between platforms: shared / combined records (1.00 = identical, 0.00 = nothing in common)</caption><thead><tr><th scope="col"><span class="pa-vh">Platform</span></th>${head}</tr></thead><tbody>${rows}</tbody></table>
<p>Shipped by every platform: <strong>${num(s.pairwise.sharedByAll)}</strong> records. Shipped by none: <strong>${num(s.pairwise.sharedByNone)}</strong> records.${stale.length ? ` Includes a stale platform (${esc(stale.join(", "))}); its figures are not comparable.` : ""}</p>`;
}

const FIGMA_NAMES = { web: "Web", ios: "iOS", android: "Android" };
const figmaName = (id) => own(FIGMA_NAMES, id) ?? id;
const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const figmaIds = (s) => (isMap(s.figma) ? Object.keys(s.figma).sort() : []);
const figmaOf = (s, id) => {
  if (!isMap(s.figma) || !Object.hasOwn(s.figma, id)) return null;
  return isMap(s.figma[id]) ? s.figma[id] : null;
};
const text = (v) => (typeof v === "string" && v ? esc(v) : "n/a");
const shareCell = (x) =>
  x && Number.isFinite(x.share) && Number.isFinite(x.compared) && x.compared > 0
    ? `${esc(x.share)}% <span class="pa-sub">(${num(x.matched)} of ${num(x.compared)})</span>`
    : "n/a";

const figmaOnlyCell = (x) => {
  const o = x ? figmaOnlyPercent(x) : null;
  return o
    ? `${o.percent}% <span class="pa-sub">(${num(o.figmaOnly)} of ${num(o.of)})</span>`
    : "n/a";
};

/** Report-only Figma figures; older snapshots without them read n/a. */
function figmaSection(history) {
  const head = `<h2>Figma alignment</h2>
<p class="pa-def">Report only, not a gate. Compares the design intent in each official Figma file (“S2 / Web”, “S2 / iOS”, “S2 / Android”) with design data. It describes what the Figma files hold, not what a platform ships. ${esc(BASIS_NOTE)}</p>`;
  const withFigma = history.filter((s) => figmaIds(s).length);
  if (!withFigma.length) {
    return `${head}
<p class="pa-note">n/a: no snapshot records Figma figures yet.</p>`;
  }
  const latest = latestSnapshot(withFigma);
  const newest = latestSnapshot(history);
  const old =
    latest === newest
      ? ""
      : `<p class="pa-note">The newest snapshot (${esc(stamp(newest))}) has no Figma figures (n/a); the figures below are from ${esc(stamp(latest))}.</p>`;
  const lids = figmaIds(latest);
  const skippedShown = lids.some((id) => figmaOf(latest, id)?.skipped > 0);
  const rows = lids
    .map((id) => {
      const x = figmaOf(latest, id);
      return `<tr><th scope="row">${esc(figmaName(id))}</th><td>${shareCell(x)}</td><td>${figmaOnlyCell(x)}</td><td>${text(x?.fileName)}</td><td>${text(x?.version)}</td><td>${text(x?.lastModified)}</td><td>${num(x?.matched)}</td><td>${num(x?.valueMismatch)}</td><td>${num(x?.multiModeMismatch)}</td><td>${num(x?.figmaOnly)}</td><td>${num(x?.designDataOnly)}</td>${skippedShown ? `<td>${num(x?.skipped)}</td>` : ""}</tr>`;
    })
    .join("");
  const basis = lids
    .map(
      (id) =>
        `<li><strong>${esc(figmaName(id))}:</strong> ${esc(basisOf(id) || "not recorded")}</li>`,
    )
    .join("");
  const noDdo = lids.some((id) => figmaOf(latest, id)?.designDataOnly === null);
  const labels = snapshotLabels(history);
  const all = [...new Set(history.flatMap(figmaIds))].sort();
  const over = all
    .map(
      (id) =>
        `<tr><th scope="row">${esc(figmaName(id))}</th>${history.map((s) => `<td>${shareCell(figmaOf(s, id))}</td>`).join("")}</tr>`,
    )
    .join("");
  return `${head}
${old}
${wrap(`<table class="pa-table"><caption>Figma files against design data, as of ${esc(stamp(latest))}</caption><thead><tr><th scope="col">Platform</th><th scope="col">Matched, % of compared</th><th scope="col">Figma only, % of file</th><th scope="col">Figma file</th><th scope="col">File version</th><th scope="col">Last modified</th><th scope="col">Matched</th><th scope="col">Value mismatch</th><th scope="col">Multi-mode mismatch</th><th scope="col">Figma only</th><th scope="col">Design data only</th>${skippedShown ? '<th scope="col">Skipped</th>' : ""}</tr></thead><tbody>${rows}</tbody></table>`, "Figma alignment")}
<ul class="pa-def">
<li><strong>Matched:</strong> the design-data value equals the Figma value in every mode the file maps.</li>
<li><strong>Value mismatch:</strong> a single-mode token whose Figma value differs from design data.</li>
<li><strong>Multi-mode mismatch:</strong> a token that differs from design data in at least one of its modes.</li>
<li><strong>Figma only:</strong> a Figma variable with no design-data token of that name.</li>
<li><strong>Design data only:</strong> a design-data token with no Figma variable of that name (web file only).</li>
<li><strong>Skipped:</strong> a variable the diff could not compare; shown only when there are some.</li>
<li><strong>Matched, % of compared:</strong> matched tokens as a share of those compared (matched plus both kinds of mismatch). It is not coverage: Figma-only variables are outside it.</li>
<li><strong>Figma only, % of file:</strong> Figma-only variables as a share of the file's variables (compared, Figma only and skipped), so the part outside the first figure is visible in the same row.</li>
</ul>
<p class="pa-def">What each file is compared with:</p>
<ul class="pa-def">${basis}</ul>
${noDdo ? `<p class="pa-note">${esc(DESIGN_DATA_ONLY_NOTE)}</p>` : ""}
${wrap(`<table class="pa-table"><caption>Share matched, per snapshot and per file (n/a: no Figma figures in that snapshot). Each file has its own baseline: read a row across, never down.</caption><thead><tr><th scope="col">Platform</th>${labels.map((l) => `<th scope="col">${esc(l)}</th>`).join("")}</tr></thead><tbody>${over}</tbody></table>`, "Figma alignment over time")}`;
}

function freshness(s) {
  const rows = ids(s)
    .map((id) => {
      const p = s.platforms[id];
      const m = (p.asOf.sourceRef ?? "").match(/^(.*)@(.*)$/);
      const detail = p.asOf.sourceRefDetail ?? "";
      const date = detail.match(/\d{4}-\d{2}-\d{2}/)?.[0];
      const at = s.asOf?.date;
      const age = date && at ? `${num(days(date, at))} days` : "not recorded";
      return `<tr><th scope="row">${esc(name(id))}</th><td>${esc(m ? m[1] : "not recorded")}</td><td>${esc(m ? m[2] : p.asOf.sourceRef)}</td><td>${esc(detail.replace(/\d{4}-\d{2}-\d{2}/, "").replace(/^,?\s*|,\s*$/g, "") || "not recorded")}</td><td>${esc(date ?? "not recorded")}</td><td>${esc(age)}</td><td>${esc(p.asOf.foundationPin)}</td></tr>`;
    })
    .join("");
  return `<table class="pa-table"><caption>Where each platform's data comes from</caption><thead><tr><th scope="col">Platform</th><th scope="col">Source repo</th><th scope="col">Source commit</th><th scope="col">Tag</th><th scope="col">Date</th><th scope="col">Age at snapshot</th><th scope="col">Foundation version</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function headline(s) {
  const pl = ids(s);
  const rows = pl
    .map((id) => {
      const p = s.platforms[id];
      const c = cautions(p, s, id);
      const used =
        p.used && typeof p.used === "object"
          ? `${p.used.share}% <span class="pa-sub">(${num(p.used.liveRecords)} records)</span>`
          : `not measured <span class="pa-sub">(see note)</span>`;
      const rel = reliance(p);
      const marks = c.length
        ? c
            .map(
              (x) =>
                `<span class="spectrum-Badge spectrum-Badge--sizeS spectrum-Badge--${x.kind === "Stale" ? "yellow" : "red"}"><span class="spectrum-Badge-label">${esc(x.kind)}</span></span> ${esc(x.text)}`,
            )
            .join("<br>")
        : "";
      return `<tr><th scope="row">${esc(name(id))}</th><td><strong>${p.shipped.share}%</strong> <span class="pa-sub">(${num(p.shipped.live)} of ${num(s.liveFoundationRecords)})</span></td><td>${used}</td><td>${rel === null ? "not computed" : num(rel)}</td><td>${marks}</td></tr>`;
    })
    .join("");
  return `<table class="pa-table"><caption>Headline figures, as of ${esc(stamp(s))}</caption><thead><tr><th scope="col">Platform</th><th scope="col">Shipped</th><th scope="col">Used</th><th scope="col">Legacy names still relied on</th><th scope="col">Caution</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** Group members with no group figures: shown per platform only, or absent altogether. */
function missingText(s, missing, lead = false) {
  const per = missing.filter((id) => s.platforms[id]);
  const none = missing.filter((id) => !s.platforms[id]);
  return [
    per.length
      ? `${per.map(name).join(", ")} ${per.length === 1 ? "is" : "are"} shown per platform only (no manifest yet) and not in these figures`
      : "",
    none.length
      ? lead
        ? `no ${none.map(name).join(", ")} data yet`
        : `${none.map(name).join(", ")} has no data yet`
      : "",
  ]
    .filter(Boolean)
    .join("; ");
}

function platformLevel(s) {
  const rows = Object.entries(s.platformLevel ?? {})
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([g, v]) => {
      if (!v.computed) {
        return `<tr><th scope="row">${esc(groupName(g))}</th><td colspan="3">not computed (${esc(missingText(s, v.missing ?? [], true))})</td></tr>`;
      }
      const missing = v.missing?.length ? esc(missingText(s, v.missing)) : "";
      const stale = v.staleMembers?.length
        ? `Includes stale data (${esc(v.staleMembers.map(name).join(", "))})`
        : "";
      return `<tr><th scope="row">${esc(groupName(g))}</th><td>${esc(v.members.map(name).join(" + "))}</td><td>${v.unionShare}% <span class="pa-sub">(${num(v.union)})</span></td><td>${v.intersectionShare}% <span class="pa-sub">(${num(v.intersection)})</span></td><td>${[missing, stale].filter(Boolean).join("; ")}</td></tr>`;
    })
    .join("");
  return `<table class="pa-table"><caption>Platform groups, as of ${esc(stamp(s))}</caption><thead><tr><th scope="col">Group</th><th scope="col">Made of</th><th scope="col">At least one ships it</th><th scope="col">All ship it</th><th scope="col">Notes</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function unchangedNumbers(s) {
  return `<ul class="pa-cards">${ids(s)
    .map((id) => {
      const x = s.platforms[id].shipped;
      const live = s.liveFoundationRecords;
      if (typeof x.unchanged !== "number") {
        return `<li><span class="pa-big">n/a</span><span>${esc(name(id))}</span><span class="pa-sub">no manifest, so how many records ship with the same value is not computed</span></li>`;
      }
      return `<li><span class="pa-big">${pct(x.unchanged, live)}%</span><span>${esc(name(id))}</span><span class="pa-sub">${num(x.unchanged)} of ${num(live)} foundation records, shipped with the same value${s.platforms[id].stale ? " (stale)" : ""}</span></li>`;
    })
    .join("")}</ul>`;
}

export const HEAT = [
  { bg: "#f5f5f5", fg: "#1a1a1a" },
  { bg: "#d6e8fd", fg: "#1a1a1a" },
  { bg: "#a9cdf8", fg: "#1a1a1a" },
  { bg: "#7fb3f3", fg: "#0d0d0d" },
  { bg: "#5598ee", fg: "#000000" },
];
const HEAT_CSS = HEAT.map(
  (h, i) =>
    `article td[data-heat="${i}"]{background:${h.bg} !important;color:${h.fg} !important}article td[data-heat="${i}"] .pa-heat-sub{color:${h.fg};font-size:var(--spectrum-font-size-75)}`,
).join("");

const STYLE = `<style>
article table.spectrum-Table{border-collapse:collapse;width:100%;margin:var(--spacing-default) 0;font-size:var(--spectrum-font-size-100)}
article table.spectrum-Table caption{text-align:start;font-weight:700;padding-block-end:var(--spacing-small)}
article table.spectrum-Table th,article table.spectrum-Table td{border-bottom:1px solid var(--spectrum-gray-300);padding:8px 10px;text-align:start;vertical-align:top}
.pa-sub{color:var(--spectrum-gray-700);font-size:var(--spectrum-font-size-75)}
.pa-scroll{overflow-x:auto}
.pa-figure{margin:var(--spacing-default) 0}
.pa-chart{width:100%;min-width:${CHART_MIN_WIDTH_PX}px;height:auto;margin:0;font-size:${CHART_FONT_PX}px}
.pa-chart text{fill:var(--spectrum-gray-900)}
.pa-unchanged{fill:var(--spectrum-blue-700,#2680eb)}
.pa-overridden{fill:url(#pa-hatch)}
.pa-notshipped{fill:var(--spectrum-gray-100,#f5f5f5);stroke:var(--spectrum-gray-700,#6e6e6e);stroke-width:1.5}
.pa-only{fill:url(#pa-dots)}
.pa-bg-over{fill:var(--spectrum-orange-400,#f8b252)}
.pa-line{stroke:var(--spectrum-gray-900,#222);stroke-width:2}
.pa-bg-only{fill:var(--spectrum-seafoam-400,#7fd2c3)}
.pa-dot{fill:var(--spectrum-gray-900,#222)}
.pa-axis{stroke:var(--spectrum-gray-600,#888);stroke-width:1}
.pa-line-series{stroke-width:2.5;stroke:var(--spectrum-gray-900,#222)}
.pa-s0.pa-line-series,.pa-s0 *{stroke:var(--spectrum-blue-700,#2680eb)}.pa-s0.pa-marker{fill:var(--spectrum-blue-700,#2680eb)}
.pa-s1.pa-line-series,.pa-s1 *{stroke:var(--spectrum-orange-700,#d37a00)}.pa-s1.pa-marker{fill:var(--spectrum-orange-700,#d37a00)}
.pa-s2.pa-line-series,.pa-s2 *{stroke:var(--spectrum-seafoam-700,#1b8a74)}.pa-s2.pa-marker{fill:var(--spectrum-seafoam-700,#1b8a74)}
.pa-s3.pa-line-series,.pa-s3 *{stroke:var(--spectrum-purple-700,#8b4fd0)}.pa-s3.pa-marker{fill:var(--spectrum-purple-700,#8b4fd0)}
.pa-marker{stroke:none}
.pa-legend{display:flex;flex-wrap:wrap;gap:6px 18px;list-style:none;padding:0;margin:var(--spacing-small) 0}
.pa-legend li{display:flex;align-items:center;gap:6px;margin:0}
.pa-legend svg{margin:0;display:inline-block}
.pa-data summary{cursor:pointer}
.pa-note{color:var(--spectrum-gray-700)}
.pa-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:var(--spacing-default);list-style:none;padding:0}
.pa-cards li{display:flex;flex-direction:column;gap:4px;padding:var(--spacing-default);border:1px solid var(--spectrum-gray-300);border-radius:var(--border-radius-default);margin:0}
.pa-big{font-size:var(--spectrum-heading-size-xl);font-weight:700}
article td[data-heat] strong{font-size:var(--spectrum-font-size-200)}
${HEAT_CSS}
.pa-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.pa-def{color:var(--spectrum-gray-800);margin:0 0 var(--spacing-default)}
@media (max-width:640px){article table.spectrum-Table{font-size:var(--spectrum-font-size-75)}article table.spectrum-Table th,article table.spectrum-Table td{padding:6px}}
</style>`;

const wrap = (html, label) =>
  `<div class="pa-scroll" role="region" aria-label="${esc(label)}" tabindex="0">${html}</div>`;

export function renderPage(unsorted) {
  const history = sortSnapshots(unsorted);
  const s = latestSnapshot(history);
  const live = num(s.liveFoundationRecords);
  const wf = ids(s)
    .filter((id) => s.platforms[id].wireframeApplied > 0)
    .map((id) => `${name(id)} (${num(s.platforms[id].wireframeApplied)})`);
  const missingIds = [
    ...new Set(
      Object.values(s.platformLevel ?? {}).flatMap((g) => g.missing ?? []),
    ),
  ];
  const pending = missingIds.filter((id) => !s.platforms[id]);
  const perOnly = missingIds.filter((id) => s.platforms[id]);
  return `${STYLE}
<h1>Platform alignment</h1>
<p>How much of the Spectrum foundation each platform ships, how much of it they change, and how many retired token names they still depend on. Figures are as of <strong>${esc(stamp(s))}</strong> (repo commit ${esc(s.asOf.repoSha)}, design data ${esc(s.asOf.datasetVersion ?? "version not recorded")}), from ${history.length} committed snapshot${history.length === 1 ? "" : "s"}. This page reads the saved snapshots only; it does not recalculate anything.</p>
<p class="pa-note">The foundation has ${live} live, non-wireframe token records. The shipped and used percentages below are measured against that number; the Figma figures have their own bases, stated in that section.${pending.length ? ` ${esc(pending.map(name).join(", "))} has no platform data yet and is not shown.` : ""}${perOnly.length ? ` ${esc(perOnly.map(name).join(", "))} is shown per platform only: it has no manifest yet, so it is left out of the overlap and the group figures.` : ""} This page has a light theme only, like the rest of the site.</p>

<h2>Headline</h2>
<p class="pa-def"><strong>Shipped:</strong> the share of foundation records a platform applies. <strong>Used:</strong> the share of foundation records the platform's component code actually references; it is measured only where noted and otherwise reads “not measured”. <strong>Legacy names still relied on:</strong> retired token names the platform still lists as in use.</p>
${wrap(headline(s), "Headline figures")}
${usedNote(s)}
<h3>Platform groups</h3>
<p class="pa-def">A group combines its members: “at least one ships it” counts a record once if any member ships it; “all ship it” counts only records every member ships.</p>
${wrap(platformLevel(s), "Platform groups")}

<h2>What each platform ships</h2>
<p class="pa-def">Each bar counts foundation records: shipped with the same value, shipped with a changed (overridden) value, or not shipped, plus records that exist only on that platform. On a narrow screen the chart scrolls sideways; “Show the numbers” gives the same figures as a table.</p>
${stackedBars(s)}
${platformOnlyNote(s) ? `<p class="pa-note">${platformOnlyNote(s)}</p>` : ""}

<h2>Share of the foundation shipped unchanged</h2>
<p class="pa-def">Records a platform ships with exactly the foundation's value, as a share of all ${live} live foundation records.</p>
${unchangedNumbers(s)}

<h2>Legacy names still relied on</h2>
<p class="pa-def">Retired token names that have no live replacement under the same name and that the platform still lists. Lower is better; zero means the platform is off retired names.</p>
${burnDown(history)}
${splitTable(s)}

<h2>Overlap between platforms</h2>
<p class="pa-def">For each pair, the share of records either one ships that both ship (overlap score: shared records divided by combined records), with the record counts underneath.</p>
${wrap(heatmap(s), "Overlap between platforms")}

${figmaSection(history)}

<h2>How fresh the data is</h2>
<p class="pa-def">The source each platform's figures were taken from, and how old that source was on the snapshot date. Foundation version: the version of the Spectrum foundation the platform's data was built from.</p>
${wrap(freshness(s), "How fresh the data is")}

<h2>Notes</h2>
<ul>
<li>Wireframe records stay at the web platform level (they back visuals and Figma specs). They are left out only of legacy-format outputs${wf.length ? `, and are still applied on: ${esc(wf.join(", "))}` : ""}. This is expected, not an error.</li>
<li>Data is read from <code>platforms/metrics/history.jsonl</code>. Release snapshots are committed there; weekly “next” snapshots are not.</li>
</ul>
`;
}

export const BUCKETS = [
  ["valueChanging", "Replacement has a different value"],
  ["sameValueRename", "Same value, renamed"],
  ["noReplacement", "No replacement"],
  ["replacementDeprecated", "Replacement is also retired"],
  ["unresolved", "Replacement not found"],
];

/** Every bucket of one row, and what is left of the total after them ("other"). */
export function splitRow(d) {
  const total = d.deprecatedOnly;
  const cells = BUCKETS.map(([k]) => (typeof d[k] === "number" ? d[k] : 0));
  return { total, cells, other: total - cells.reduce((a, b) => a + b, 0) };
}

function splitTable(s) {
  const reliant = ids(s).filter((id) => {
    const d = s.platforms[id].deprecatedReliance;
    return d && typeof d === "object";
  });
  const showOther = reliant.some(
    (id) => splitRow(s.platforms[id].deprecatedReliance).other !== 0,
  );
  const rows = ids(s)
    .map((id) => {
      const d = s.platforms[id].deprecatedReliance;
      if (!d || typeof d !== "object") {
        return `<tr><th scope="row">${esc(name(id))}</th><td colspan="${BUCKETS.length + 1 + (showOther ? 1 : 0)}">not computed</td></tr>`;
      }
      const r = splitRow(d);
      return `<tr><th scope="row">${esc(name(id))}</th><td><strong>${num(r.total)}</strong></td>${r.cells.map((c) => `<td>${num(c)}</td>`).join("")}${showOther ? `<td>${num(r.other)}</td>` : ""}</tr>`;
    })
    .join("");
  const head = BUCKETS.map(([, t]) => `<th scope="col">${esc(t)}</th>`).join(
    "",
  );
  return `${wrap(
    `<table class="pa-table"><caption>Why the names are still in use (latest snapshot)</caption><thead><tr><th scope="col">Platform</th><th scope="col">Total relied on</th>${head}${showOther ? '<th scope="col">Other</th>' : ""}</tr></thead><tbody>${rows}</tbody></table>`,
    "Why the names are still in use",
  )}
<p class="pa-note">Each row adds up to its total. “Replacement has a different value”: the live replacement resolves to another value, so switching changes the result. “Same value, renamed”: only the name changed. “No replacement”: the name was retired with nothing to take its place. “Replacement is also retired”: the replacement has itself been retired. “Replacement not found”: the data points at a replacement that does not exist.${showOther ? " “Other”: names the report counts but does not place in these groups." : ""}</p>`;
}

function usedNote(s) {
  const measured = ids(s)
    .filter((id) => typeof s.platforms[id].used === "object")
    .map(name);
  return `<p class="pa-note">Note: “used” is only measured where we can read the product's own code: ${measured.length ? esc(measured.join(", ")) : "no platform"} today. Elsewhere it reads “not measured”, which does not mean zero.</p>`;
}

const platformOnlyNote = (s) =>
  ids(s)
    .filter(
      (id) =>
        s.platforms[id].shipped.platformOnly > s.liveFoundationRecords / 2,
    )
    .map((id) =>
      id === "ios"
        ? `${esc(name(id))}'s long bar is mostly platform-only records (${num(s.platforms[id].shipped.platformOnly)}): ${esc(name(id))} defines many records of its own, such as names the foundation does not have (stored once per color scheme and size) and imported increased-contrast color values. See platforms/ios/README.md for the breakdown. These are counted in records, not names.`
        : `${esc(name(id))}'s long bar is mostly platform-only records (${num(s.platforms[id].shipped.platformOnly)}) that have no foundation record.`,
    )
    .join(" ");
