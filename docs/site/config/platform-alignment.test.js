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

import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CHART_FONT_PX,
  CHART_MIN_WIDTH_PX,
  CHART_VIEWBOX_W,
  cautions,
  HEAT,
  heatLevel,
  loadHistory,
  renderPage,
  splitRow,
} from "./platform-alignment.js";

const plat = (over = {}) => ({
  asOf: {
    foundationPin: "foundation@1.0.0",
    sourceRef: "swc@abc",
    sourceRefDetail: "tag v1, 2026-01-02",
  },
  stale: false,
  recordsUnstable: null,
  shipped: {
    live: 8,
    share: 80,
    unchanged: 6,
    overridden: 2,
    notShipped: 2,
    platformOnly: 1,
  },
  wireframeApplied: 3,
  used: "not measured",
  valueDifferences: { names: 1, unstableNames: 0 },
  deprecatedReliance: {
    deprecatedOnly: 5,
    valueChanging: 2,
    sameValueRename: 2,
    noReplacement: 1,
  },
  recipeGaps: 1,
  ...over,
});
const snap = (date, deprecated) => ({
  schemaVersion: 1,
  snapshot: date,
  asOf: { repoSha: "abc", date, datasetVersion: "1.0.0", cliVersion: "x" },
  liveFoundationRecords: 10,
  platforms: {
    "web-components": plat({
      used: { liveRecords: 4, share: 40 },
      deprecatedReliance: { deprecatedOnly: deprecated },
    }),
    ios: plat({
      stale: true,
      valueDifferences: { names: 2, unstableNames: 3 },
      deprecatedReliance: "not computed",
      asOf: {
        foundationPin: "foundation@0.9.0",
        sourceRef: "not recorded",
        sourceRefDetail: null,
      },
    }),
  },
  pairwise: {
    pairs: [
      { a: "ios", b: "web-components", both: 2, union: 9, jaccard: 0.22 },
    ],
    sharedByAll: 2,
    sharedByNone: 1,
  },
  platformLevel: {
    mobile: {
      computed: true,
      members: ["ios"],
      missing: ["android"],
      staleMembers: ["ios"],
      union: 8,
      unionShare: 80,
      intersection: 8,
      intersectionShare: 80,
    },
  },
  futureSection: { figma: 1 },
});

test("one snapshot: numbers, marks, no line chart, no invented figures", () => {
  const html = renderPage([snap("2026-01-10", 5)]);
  assert.match(html, /<strong>80%<\/strong>/);
  assert.match(html, /40% /);
  assert.match(html, /not measured|not computed/);
  assert.match(html, /Stale/);
  assert.match(html, /Not stable/);
  assert.match(html, /One snapshot so far/);
  assert.doesNotMatch(html, /pa-line-series pa-s0/);
  assert.match(html, /role="img"/);
  assert.match(
    html,
    /Android has no platform data yet|Android has no data yet/,
  );
  assert.match(html, /8 days/);
  assert.doesNotMatch(html, /SPEC-\d+/);
});

test("two snapshots draw the burn-down line with a text alternative", () => {
  const html = renderPage([snap("2026-01-10", 5), snap("2026-02-10", 3)]);
  assert.match(html, /<polyline class="pa-line-series pa-s0"/);
  assert.match(html, /5 on 2026-01-10, 3 on 2026-02-10/);
  assert.match(html, /2026-02-10/);
});

test("cautions explain stale and unstable platforms", () => {
  const s = snap("2026-01-10", 1);
  assert.equal(cautions(s.platforms.ios, s, "ios").length, 2);
  assert.equal(
    cautions(s.platforms["web-components"], s, "web-components").length,
    0,
  );
});

test("HTML-escapes data and tolerates a missing platform in a snapshot", () => {
  const a = snap("2026-01-10", 1);
  const b = snap("2026-02-10", 1);
  b.platforms["web-components"].asOf.sourceRef = "x<script>@y";
  delete b.platforms.ios;
  const html = renderPage([a, b]);
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /not in this snapshot/);
});

test("the committed history renders", () => {
  const html = renderPage(loadHistory());
  assert.match(html, /Platform alignment/);
});

test("heat cells carry a numeric level attribute (the site rewrites class on cells)", () => {
  const html = renderPage([snap("2026-01-10", 5)]);
  assert.match(html, /<td data-heat="1"><strong>0\.22<\/strong>/);
});

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test("every heat level has at least 4.5:1 text contrast", () => {
  assert.equal(HEAT.length, 5);
  for (const [i, h] of HEAT.entries()) {
    assert.ok(ratio(h.bg, h.fg) >= 4.5, `level ${i}: ${ratio(h.bg, h.fg)}`);
  }
  const html = renderPage([snap("2026-01-10", 5)]);
  for (const h of HEAT) assert.ok(html.includes(`color:${h.fg} !important`));
});

test("a legacy-name split row adds up to its total, with the other column", () => {
  const rows = [
    {
      deprecatedOnly: 550,
      valueChanging: 383,
      sameValueRename: 83,
      noReplacement: 68,
      replacementDeprecated: 3,
      unresolved: 13,
    },
    {
      deprecatedOnly: 550,
      valueChanging: 383,
      sameValueRename: 92,
      noReplacement: 68,
      replacementDeprecated: 3,
      unresolved: 4,
    },
    {
      deprecatedOnly: 221,
      valueChanging: 136,
      sameValueRename: 61,
      noReplacement: 17,
      replacementDeprecated: 0,
      unresolved: 7,
    },
  ];
  for (const d of rows) {
    const r = splitRow(d);
    assert.equal(r.other, 0);
    assert.equal(r.cells.reduce((a, b) => a + b, 0) + r.other, r.total);
  }
  assert.equal(splitRow({ deprecatedOnly: 10, valueChanging: 4 }).other, 6);
});

test("the committed history split adds up for every platform and the page shows every bucket", () => {
  const h = loadHistory();
  const latest = h[h.length - 1];
  for (const p of Object.values(latest.platforms)) {
    if (typeof p.deprecatedReliance !== "object") continue;
    assert.equal(splitRow(p.deprecatedReliance).other, 0);
  }
  const html = renderPage(h);
  for (const t of [
    "Replacement is also retired",
    "Replacement not found",
    "Total relied on",
  ]) {
    assert.ok(html.includes(t), t);
  }
});

test("a split with leftovers gets an Other column", () => {
  const a = snap("2026-01-10", 5);
  assert.match(renderPage([a]), /<th scope="col">Other<\/th>/);
});

test("quotes are escaped so aria-label cannot be broken out of", () => {
  const b = snap("2026-02-10", 1);
  b.platforms["web-components"].asOf.sourceRef = 'x"onmouseover="y@z';
  const html = renderPage([b]);
  assert.doesNotMatch(html, /x"onmouseover/);
  assert.match(html, /x&quot;onmouseover/);
  const shortName = renderPage([
    { ...snap("2026-03-01", 1), platforms: { 'a"b': plat() } },
  ]);
  assert.doesNotMatch(shortName, /aria-label="[^"]*a"b/);
});

test("the page uses the newest snapshot by date whatever the order given", () => {
  const html = renderPage([snap("2026-03-01", 3), snap("2026-01-01", 9)]);
  assert.match(html, /as of 2026-03-01/);
});

test("headings use plain words and explain where a figure is missing", () => {
  const html = renderPage([snap("2026-01-10", 5)]);
  assert.doesNotMatch(html, /Jaccard|Foundation pin|dataset/);
  assert.match(html, /Foundation version/);
  assert.match(
    html,
    /where we can read the product's own code: Web Components today/,
  );
  assert.match(html, /scrolls sideways/);
});

test("a platform with a long platform-only bar gets an explanation", () => {
  const s = snap("2026-01-10", 5);
  s.platforms.ios.shipped.platformOnly = 900;
  assert.match(renderPage([s]), /platforms\/ios\/README\.md/);
  assert.doesNotMatch(
    renderPage([snap("2026-01-10", 5)]),
    /long bar is mostly/,
  );
});

const bad = (text) => {
  const f = join(mkdtempSync(join(tmpdir(), "pa-")), "h.jsonl");
  writeFileSync(f, text);
  return f;
};

test("loadHistory errors name the file, the line and the field", () => {
  const missing = join(tmpdir(), "no-such-history.jsonl");
  assert.throws(
    () => loadHistory(missing),
    (e) => e.message.startsWith(missing) && /cannot read/.test(e.message),
  );
  const malformed = bad("{nope\n");
  assert.throws(
    () => loadHistory(malformed),
    (e) =>
      e.message.startsWith(malformed) &&
      /line 1 is not valid JSON/.test(e.message),
  );
  const line = JSON.parse(JSON.stringify(loadHistory()[0]));
  delete line.platforms.ios.shipped;
  const noField = bad(`${JSON.stringify(line)}\n`);
  assert.throws(
    () => loadHistory(noField),
    (e) =>
      e.message.startsWith(noField) &&
      /line 1: field \/platforms\/ios\/shipped/.test(e.message),
  );
  assert.throws(() => loadHistory(bad("\n")), /empty/);
});

test("the burn-down runs oldest to newest even if given out of order", () => {
  const html = renderPage([snap("2026-03-01", 3), snap("2026-01-01", 9)]);
  assert.match(html, /9 on 2026-01-01, 3 on 2026-03-01/);
});

test("charts keep a minimum width so labels stay readable on small screens", () => {
  const html = renderPage([snap("2026-01-10", 5)]);
  assert.match(html, /\.pa-chart\{[^}]*min-width:560px/);
  assert.match(
    html,
    /<div class="pa-scroll"[^>]*tabindex="0"><svg class="pa-chart"/,
  );
});

test("chart labels render at 12 px or more when the chart is at its minimum width", () => {
  assert.ok((CHART_FONT_PX * CHART_MIN_WIDTH_PX) / CHART_VIEWBOX_W >= 12);
  const html = renderPage([snap("2026-01-10", 5), snap("2026-02-10", 3)]);
  const css = html.match(/\.pa-chart\{([^}]*)\}/)[1];
  const font = Number(css.match(/font-size:(\d+(?:\.\d+)?)px/)[1]);
  const min = Number(css.match(/min-width:(\d+(?:\.\d+)?)px/)[1]);
  for (const m of html.matchAll(/viewBox="0 0 (\d+) \d+"/g)) {
    if (Number(m[1]) < 100) continue;
    assert.ok((font * min) / Number(m[1]) >= 12, `viewBox ${m[1]}`);
  }
});

test("all five special characters are escaped", () => {
  const b = snap("2026-02-10", 1);
  b.platforms["web-components"].asOf.sourceRef = "a&b<c>d\"e'f@g";
  const html = renderPage([b]);
  for (const e of ["a&amp;b", "b&lt;c", "c&gt;d", "d&quot;e", "e&#39;f"]) {
    assert.ok(html.includes(e), e);
  }
  assert.doesNotMatch(html, /a&b|b<c|c>d|d"e|e'f/);
});

test("heat levels: 0 is level 0 and an overlap of exactly 1 stays in the top level", () => {
  assert.equal(heatLevel(0), 0);
  assert.equal(heatLevel(0.19), 0);
  assert.equal(heatLevel(0.2), 1);
  assert.equal(heatLevel(0.99), 4);
  assert.equal(heatLevel(1), 4);
  const s = snap("2026-01-10", 5);
  s.pairwise.pairs[0].jaccard = 1;
  assert.match(renderPage([s]), /<td[^>]*data-heat="4"[^>]*><strong>1\.00/);
});

test("platforms where the figure is not measured say so and point to the note", () => {
  const html = renderPage([snap("2026-01-10", 5)]);
  assert.match(html, /not measured <span class="pa-sub">\(see note\)<\/span>/);
  assert.match(html, /Note: “used” is only measured where we can read/);
  const measured = snap("2026-01-10", 5);
  measured.platforms.ios.used = { liveRecords: 1, share: 1 };
  assert.doesNotMatch(
    renderPage([measured]).match(/<tr><th[^>]*>iOS<\/th>.*?<\/tr>/)[0],
    /not measured/,
  );
});

const HOSTILE = `<script>alert(1)</script>"'&>`;
const ALLOWED_TAGS = new Set(
  "style h1 h2 h3 p strong ul li span div table caption thead tbody tr th td figure svg defs pattern rect line circle polygon polyline text g details summary code br a".split(
    " ",
  ),
);
const tagNames = (html) => [
  ...new Set(
    [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b/g)].map((m) =>
      m[1].toLowerCase(),
    ),
  ),
];

test("hostile platform keys, labels and reasons never appear unescaped", () => {
  const mk = (date) => {
    const s = snap(date, 5);
    const evil = (p) => ({
      ...p,
      asOf: {
        foundationPin: HOSTILE,
        sourceRef: `${HOSTILE}@${HOSTILE}`,
        sourceRefDetail: `tag ${HOSTILE}, 2026-01-02`,
      },
      stale: true,
      recordsUnstable: true,
      shipped: { ...p.shipped, platformOnly: 5000 },
      wireframeApplied: 4,
    });
    s.platforms = { [HOSTILE]: evil(plat()), ios: evil(plat()) };
    s.platformLevel = {
      [HOSTILE]: { computed: false, members: [], missing: [HOSTILE] },
      web: {
        computed: true,
        members: [HOSTILE],
        missing: [HOSTILE],
        staleMembers: [HOSTILE],
        union: 1,
        unionShare: 1,
        intersection: 1,
        intersectionShare: 1,
      },
    };
    s.pairwise.pairs = [
      { a: HOSTILE, b: "ios", both: 1, union: 2, jaccard: 0.5 },
    ];
    s.snapshot = HOSTILE;
    s.asOf = { ...s.asOf, repoSha: HOSTILE, datasetVersion: HOSTILE };
    return s;
  };
  const html = renderPage([mk("2026-01-10"), mk("2026-01-10")]);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /alert\(1\)<\/script>/);
  assert.doesNotMatch(html, /"'&>/);
  for (const t of tagNames(html))
    assert.ok(ALLOWED_TAGS.has(t), `unexpected tag ${t}`);
  // every attribute value is closed: no attribute contains a stray quote from the data
  for (const tag of html
    .replace(/<style>[\s\S]*?<\/style>/, "")
    .match(/<[a-z][^>]*>/g)) {
    assert.equal((tag.match(/"/g) ?? []).length % 2, 0, tag);
  }
});

test("every table sits in its own keyboard-reachable, uniquely labeled scroll region", () => {
  const html = renderPage([snap("2026-01-10", 5), snap("2026-02-10", 3)]);
  const regions = [...html.matchAll(/<div class="pa-scroll"([^>]*)>/g)].map(
    (m) => m[1],
  );
  const labels = regions.map((r) => r.match(/aria-label="([^"]*)"/)[1]);
  assert.equal(new Set(labels).size, labels.length, labels.join(" | "));
  for (const r of regions) {
    assert.match(r, /role="region"/);
    assert.match(r, /tabindex="0"/);
  }
  assert.ok(!labels.includes("Scrollable content"));
  // no table outside a scroll region
  const outside = html
    .replace(/<div class="pa-scroll"[^>]*>[\s\S]*?<\/div>(?=\s*(<|$))/g, "")
    .match(/<table/g);
  assert.equal(outside, null);
  // the numbers table in the details element and the burn-down table are wrapped
  assert.match(
    html,
    /<details class="pa-data"><summary>Show the numbers<\/summary>\s*<div class="pa-scroll"/,
  );
  assert.match(html, /aria-label="Legacy names over time: numbers"/);
});

test("two snapshots with the same date plot at different places", () => {
  const a = snap("2026-01-10", 9);
  const b = snap("2026-01-10", 3);
  a.snapshot = "key-a";
  b.snapshot = "key-b";
  const html = renderPage([a, b]);
  const pts = html
    .match(/<polyline class="pa-line-series pa-s0"[^>]*points="([^"]*)"/)[1]
    .split(" ");
  assert.equal(pts.length, 2);
  assert.notEqual(pts[0].split(",")[0], pts[1].split(",")[0]);
  assert.match(html, /2026-01-10 \(key-a\)/);
  assert.match(html, /2026-01-10 \(key-b\)/);
});

test("an unstable-records platform says its figures cannot be reproduced", () => {
  const s = snap("2026-01-10", 5);
  s.platforms.ios.recordsUnstable = true;
  s.platforms.ios.valueDifferences = { names: 1, unstableNames: 0 };
  assert.match(renderPage([s]), /different records on two runs/);
  assert.equal(
    cautions({ ...plat(), recordsUnstable: true }, s, "x").length,
    1,
  );
});

test("a group that could not be computed says why", () => {
  const s = snap("2026-01-10", 5);
  s.platformLevel.web = { computed: false, members: [], missing: ["android"] };
  assert.match(renderPage([s]), /not computed \(no Android data yet\)/);
});

test("the overlap table and the unchanged cards flag a stale platform", () => {
  const html = renderPage([snap("2026-01-10", 5)]);
  assert.match(html, /Includes a stale platform \(iOS\)/);
  assert.match(html, /shipped with the same value \(stale\)/);
  const fresh = snap("2026-01-10", 5);
  fresh.platforms.ios.stale = false;
  assert.doesNotMatch(
    renderPage([fresh]),
    /Includes a stale platform|\(stale\)/,
  );
});

test("a long platform-only bar on a platform other than iOS is explained generically", () => {
  const s = snap("2026-01-10", 5);
  s.platforms["web-components"].shipped.platformOnly = 900;
  const html = renderPage([s]);
  assert.match(
    html,
    /Web Components's long bar is mostly platform-only records \(900\) that have no foundation record/,
  );
  assert.doesNotMatch(html, /platforms\/ios\/README/);
});

const withAndroid = () => {
  const s = snap("2026-01-10", 5);
  s.platforms.android = plat({
    asOf: {
      foundationPin: "not recorded",
      sourceRef: "not recorded",
      sourceRefDetail: null,
    },
    shipped: {
      live: 2,
      share: 20,
      unchanged: null,
      overridden: null,
      notShipped: 8,
      platformOnly: null,
    },
    wireframeApplied: null,
    valueDifferences: { names: null, unstableNames: null },
    deprecatedReliance: "not computed",
    shippedSource: { kind: "usage.json", ref: "v1.0.0" },
  });
  return s;
};

test("a platform with no manifest shows n/a, draws no bar and is not called absent", () => {
  const html = renderPage([withAndroid()]);
  assert.doesNotMatch(html, /Android has no platform data yet/);
  assert.doesNotMatch(html, /Android has no data yet/);
  assert.match(html, /Android is shown per platform only/);
  assert.match(html, /left out of the overlap and the group figures/);
  assert.match(html, /<strong>20%<\/strong>/);
  assert.match(html, /<span class="pa-big">n\/a<\/span><span>Android<\/span>/);
  assert.doesNotMatch(html, /<span class="pa-big">0%<\/span><span>Android/);
  assert.doesNotMatch(html, /n\/a of 10/);
  const chart = html.match(/<svg class="pa-chart"[\s\S]*?<\/svg>/)[0];
  assert.match(chart, /Android: n\/a \(no manifest\)/);
  assert.match(chart, /n\/a: no manifest, so the split is not computed/);
  assert.equal((chart.match(/<rect class="pa-/g) ?? []).length, 8);
  assert.doesNotMatch(chart, /NaN|Infinity/);
  assert.doesNotMatch(html, /NaN|Infinity/);
});

test("a group naming a platform that is also in the snapshot says per platform only", () => {
  const s = withAndroid();
  assert.match(
    renderPage([s]),
    /Android is shown per platform only \(no manifest yet\) and not in these figures/,
  );
  s.platformLevel.mobile = {
    computed: false,
    members: [],
    missing: ["android", "ios"],
  };
  assert.match(
    renderPage([s]),
    /not computed \(Android, iOS are shown per platform only/,
  );
  const gone = snap("2026-01-10", 5);
  gone.platformLevel.mobile.missing = ["android"];
  const html = renderPage([gone]);
  assert.match(html, /Android has no data yet/);
  assert.doesNotMatch(html, /shown per platform only/);
});

test("all-null counts never produce a zero-width max", () => {
  const s = withAndroid();
  for (const id of Object.keys(s.platforms)) {
    s.platforms[id].shipped = {
      live: 1,
      share: 10,
      unchanged: null,
      overridden: null,
      notShipped: 9,
      platformOnly: null,
    };
  }
  const html = renderPage([s]);
  assert.doesNotMatch(html, /NaN|Infinity/);
  const chart = html.match(/<svg class="pa-chart"[\s\S]*?<\/svg>/)[0];
  assert.doesNotMatch(chart, /<rect class="pa-/);
});

test("a platform with no counts does not set the scale of the other bars", () => {
  const s = withAndroid();
  s.platforms.android.shipped.notShipped = 500;
  const chart = renderPage([s]).match(
    /<svg class="pa-chart"[\s\S]*?<\/svg>/,
  )[0];
  const widths = [
    ...chart.matchAll(/<rect class="pa-[a-z]+" [^>]*width="([\d.]+)"/g),
  ].map((m) => Number(m[1]));
  assert.equal(widths.length, 8);
  assert.ok(Math.abs(widths.reduce((a, b) => a + b, 0) - 2 * 580) < 0.5);
});

const figmaFile = (over = {}) => ({
  fileName: "S2 / Web",
  version: "222",
  lastModified: "2026-12-03T16:03:50.522Z",
  matched: 3097,
  valueMismatch: 22,
  multiModeMismatch: 60,
  figmaOnly: 76,
  designDataOnly: 998,
  compared: 3179,
  share: 97.4,
  ...over,
});

test("the Figma section shows each file's counts and says n/a for lines without it", () => {
  const old = snap("2026-01-10", 5);
  const cur = {
    ...snap("2026-02-10", 5),
    figma: { web: figmaFile(), ios: figmaFile({ fileName: "S2 / iOS" }) },
  };
  const html = renderPage([old, cur]);
  assert.match(html, /<h2>Figma alignment<\/h2>/);
  assert.match(html, /Report only, not a gate/);
  assert.match(
    html,
    /<th scope="row">Web<\/th><td>97.4% [^]*?<\/td><td>S2 \/ Web<\/td><td>222<\/td>/,
  );
  assert.match(html, /3,097/);
  assert.match(html, /97.4% <span class="pa-sub">\(3,097 of 3,179\)/);
  assert.match(html, /<th scope="row">iOS<\/th>/);
  // The older line has no Figma figures: its column reads n/a, never a number.
  assert.match(html, /<td>n\/a<\/td><td>97.4%/);
  assert.match(html, /role="region" aria-label="Figma alignment"/);
  assert.match(
    html,
    /<caption>Figma files against design data, as of 2026-02-10/,
  );
});

test("with no Figma figures anywhere the section says n/a and invents nothing", () => {
  const html = renderPage([snap("2026-01-10", 5)]);
  assert.match(html, /<h2>Figma alignment<\/h2>/);
  assert.match(html, /n\/a: no snapshot records Figma figures yet/);
  assert.doesNotMatch(html, /Share matched/);
});

test("when the newest line lacks Figma figures the page says whose figures it shows", () => {
  const old = { ...snap("2026-01-10", 5), figma: { web: figmaFile() } };
  const html = renderPage([old, snap("2026-02-10", 5)]);
  assert.match(
    html,
    /The newest snapshot \(2026-02-10\) has no Figma figures \(n\/a\); the figures below are from 2026-01-10/,
  );
  assert.match(html, /as of 2026-01-10/);
});

test("hostile Figma data is escaped and null or wrong types read n/a", () => {
  const evil = '<img src=x onerror="a">';
  const a = {
    ...snap("2026-02-10", 5),
    figma: {
      [evil]: figmaFile({ fileName: evil, version: evil, lastModified: evil }),
      web: figmaFile({
        matched: null,
        valueMismatch: "5",
        multiModeMismatch: undefined,
        share: "high",
        fileName: null,
        version: 7,
      }),
      ios: null,
      android: "nope",
    },
  };
  const b = { ...snap("2026-01-10", 5), figma: { [evil]: figmaFile() } };
  const html = renderPage([a, b]);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /onerror="/);
  assert.match(html, /&lt;img src=x onerror=&quot;a&quot;&gt;/);
  assert.doesNotMatch(html, /undefined|NaN|null/);
  assert.match(html, /<th scope="row">Web<\/th><td>n\/a<\/td><td>2% [^]*?<\/td><td>n\/a<\/td><td>n\/a<\/td>/);
  assert.doesNotMatch(html, /\[object/);
});

test("the Figma tables scroll inside a region and the page narrows at 390 px", () => {
  const html = renderPage([
    { ...snap("2026-02-10", 5), figma: { web: figmaFile() } },
  ]);
  const regions = html.match(
    /<div class="pa-scroll" role="region" aria-label="Figma alignment[^"]*" tabindex="0">/g,
  );
  assert.equal(regions.length, 2);
  assert.match(html, /\.pa-scroll\{overflow-x:auto\}/);
  assert.match(html, /@media \(max-width:640px\)/);
  assert.equal(
    (html.match(/<table/g) ?? []).length,
    (html.match(/<\/table>/g) ?? []).length,
  );
});

const rowOf = (html, label) =>
  html.slice(html.indexOf("<h2>Figma alignment</h2>")).match(new RegExp(`<tr><th scope="row">${label}</th>.*?</tr>`))?.[0];

test("the Figma table leads with the share, says n/a for design data only and states each basis", () => {
  const cur = {
    ...snap("2026-02-10", 5),
    figma: {
      web: figmaFile(),
      ios: figmaFile({
        fileName: "S2 / iOS",
        designDataOnly: null,
        skipped: 0,
      }),
    },
  };
  const html = renderPage([cur]);
  assert.match(
    html,
    /<th scope="col">Platform<\/th><th scope="col">Matched, % of compared<\/th><th scope="col">Figma only, % of file<\/th><th scope="col">Figma file<\/th>/,
  );
  assert.match(rowOf(html, "iOS"), /<td>n\/a<\/td><\/tr>$/);
  assert.match(rowOf(html, "Web"), /<td>998<\/td><\/tr>$/);
  assert.match(
    html,
    /<strong>iOS:<\/strong> Compared with the tokens the iOS manifest resolves/,
  );
  assert.match(
    html,
    /<strong>Web:<\/strong> Compared with the whole foundation/,
  );
  assert.match(html, /not coverage figures/);
  assert.match(html, /Design data only is n\/a for iOS and Android/);
  assert.doesNotMatch(html, /<th scope="col">Skipped<\/th>/);
  const withSkipped = renderPage([
    { ...cur, figma: { web: figmaFile({ skipped: 3 }) } },
  ]);
  assert.match(withSkipped, /<th scope="col">Skipped<\/th>/);
  assert.match(rowOf(withSkipped, "Web"), /<td>3<\/td><\/tr>$/);
});

test("the headline no longer claims every percentage is against the foundation count", () => {
  const html = renderPage([snap("2026-01-10", 5)]);
  assert.doesNotMatch(
    html,
    /Every percentage below is measured against that number/,
  );
  assert.match(
    html,
    /The shipped and used percentages below are measured against that number/,
  );
});

test("prototype-chain ids render as plain data, never as inherited members", () => {
  for (const id of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
    const figma = JSON.parse(
      `{${JSON.stringify(id)}: ${JSON.stringify(figmaFile())}}`,
    );
    const html = renderPage([{ ...snap("2026-02-10", 5), figma }]);
    assert.doesNotMatch(html, /native code|\[object|function /, id);
    assert.match(html, new RegExp(`<th scope="row">${id}</th><td>97.4%`), id);
  }
  // An own "__proto__" key in one line and none in another must not leak Object.prototype.
  const a = {
    ...snap("2026-01-10", 5),
    figma: JSON.parse(`{"__proto__": ${JSON.stringify(figmaFile())}}`),
  };
  const b = { ...snap("2026-02-10", 5), figma: { web: figmaFile() } };
  const html = renderPage([a, b]);
  assert.doesNotMatch(html, /\[object|n\/a \(n\/a of n\/a\)/);
  assert.match(rowOf(html, "__proto__"), /<td>97.4%.*<td>n\/a<\/td><\/tr>$/);
  // A platform id that is a prototype member keeps its own name.
  const p = renderPage([
    { ...snap("2026-02-10", 5), platforms: { constructor: plat() } },
  ]);
  assert.doesNotMatch(p, /native code/);
  // An array where the figma map should be is ignored.
  assert.match(
    renderPage([{ ...snap("2026-02-10", 5), figma: [figmaFile()] }]),
    /no snapshot records Figma figures/,
  );
});

test("non-finite numbers, zero compared and wrong types read n/a", () => {
  const html = renderPage([
    {
      ...snap("2026-02-10", 5),
      figma: {
        web: figmaFile({
          matched: Number.POSITIVE_INFINITY,
          multiModeMismatch: Number.NaN,
          share: Number.NaN,
        }),
        ios: figmaFile({ compared: 0, matched: 0, share: 0 }),
        android: figmaFile({ share: "high" }),
      },
    },
  ]);
  assert.doesNotMatch(html, /Infinity|NaN|(?<![\d.])0% <span/);
  assert.match(rowOf(html, "Web"), /<td>n\/a<\/td><td>2% [^]*?<\/td><td>S2/);
  assert.match(rowOf(html, "iOS"), /<td>n\/a<\/td><td>n\/a<\/td><td>S2/);
  assert.match(rowOf(html, "Android"), /<td>n\/a<\/td><td>2% [^]*?<\/td><td>S2/);
});

test("an empty string and a wrong type in a text field read n/a", () => {
  const html = renderPage([
    {
      ...snap("2026-02-10", 5),
      figma: { web: figmaFile({ fileName: "", version: "", lastModified: 5 }) },
    },
  ]);
  assert.match(
    rowOf(html, "Web"),
    /<td>97.4% .*?<\/td><td>2% .*?<\/td><td>n\/a<\/td><td>n\/a<\/td><td>n\/a<\/td>/,
  );
});

test("a hostile snapshot key in the newest line is escaped in the older-figures note", () => {
  const evil = "<script>alert(1)</script>";
  const old = { ...snap("2026-01-10", 5), figma: { web: figmaFile() } };
  const newest = {
    ...snap("2026-03-01", 5),
    asOf: { repoSha: evil, cliVersion: "x" },
    snapshot: evil,
  };
  delete newest.asOf.date;
  const html = renderPage([old, newest]);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(
    html,
    /&lt;script&gt;alert\(1\)&lt;\/script&gt;\) has no Figma figures/,
  );
});

test("the over-time table says each file has its own baseline", () => {
  const html = renderPage([
    { ...snap("2026-02-10", 5), figma: { web: figmaFile() } },
  ]);
  assert.match(
    html,
    /Each file has its own baseline: read a row across, never down/,
  );
});

test("each row shows Figma only as a percent of the file next to the matched share", () => {
  const html = renderPage([
    {
      ...snap("2026-02-10", 5),
      figma: {
        ios: figmaFile({ fileName: "S2 / iOS", matched: 351, valueMismatch: 0, multiModeMismatch: 6, compared: 357, share: 98.3, figmaOnly: 138, designDataOnly: null }),
        android: figmaFile({ fileName: "S2 / Android", matched: 88, valueMismatch: 11, multiModeMismatch: 10, compared: 109, share: 80.7, figmaOnly: 37, designDataOnly: null }),
        web: figmaFile(),
        zero: figmaFile({ compared: 0, matched: 0, share: 0, figmaOnly: 5 }),
        bad: figmaFile({ figmaOnly: Number.NaN }),
      },
    },
  ]);
  assert.match(rowOf(html, "iOS"), /<td>98.3% <span class="pa-sub">\(351 of 357\)<\/span><\/td><td>28% <span class="pa-sub">\(138 of 495\)<\/span><\/td>/);
  assert.match(rowOf(html, "Android"), /<td>80.7% [^]*?<\/td><td>25% <span class="pa-sub">\(37 of 146\)/);
  assert.match(rowOf(html, "Web"), /<td>97.4% [^]*?<\/td><td>2% <span class="pa-sub">\(76 of 3,255\)/);
  assert.match(rowOf(html, "zero"), /<td>n\/a<\/td><td>n\/a<\/td><td>S2/);
  assert.match(rowOf(html, "bad"), /<td>97.4% [^]*?<\/td><td>n\/a<\/td><td>S2/);
  assert.match(html, /<strong>Figma only, % of file:<\/strong>/);
});
