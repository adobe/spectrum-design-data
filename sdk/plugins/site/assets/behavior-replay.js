// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Pure helpers for the explorer's Behavior section: they read a `behavior/<component>.json`
// file (the conformance vectors and the trace core's runner recorded at build time) and
// turn a step into a render request, a text alternative and expected-vs-actual rows. There
// is no runner here: every value shown was computed by `design_data_core::behavior`.

const same = (want, got) =>
  want !== null && typeof want === "object"
    ? got !== null &&
      typeof got === "object" &&
      (Array.isArray(want)
        ? want.length === got.length && want.every((w, i) => same(w, got[i]))
        : Object.entries(want).every(([k, w]) => same(w, got[k])))
    : want === got;

// The `states` of a render request: the interaction flags that are on, named by the facets
// registry (`stateNames`, written into the file from `stateName`), never hard-coded.
export const stepStates = (file, step) =>
  Object.entries(step.interaction ?? {})
    .filter(([, on]) => on)
    .map(([flag]) => file.stateNames?.[flag])
    .filter(Boolean);

// The step's options that the recipe has an option for, as `opt.<name>` request keys. Options
// only the contract has (`items`, `focused`) draw nothing.
export const stepOptions = (step, def) =>
  Object.fromEntries(
    Object.entries(step.options ?? {})
      .filter(([k]) => def?.options?.[k])
      .map(([k, v]) => [`opt.${k}`, v]),
  );

export const words = (s) =>
  String(s)
    .replace(/([A-Z])/g, " $1")
    .toLowerCase()
    .trim();

// What the step did, in words: `Space (web) key down`, `focus (keyboard)`, `activate`.
export const stepText = (step, platform) => {
  const s = step.step ?? {};
  if (s.input)
    return `${s.input.key}${platform ? ` (${platform})` : ""} key ${s.input.phase ?? "press"}`;
  const via = s.via ? ` (${s.via})` : "";
  return `${s.intent ?? words(JSON.stringify(s))}${via}`;
};

// The drawn component's text alternative: `checkbox, checked, keyboard focus`.
export const altText = (name, file, step) => {
  const facets = Object.entries(step.facets ?? {})
    .filter(([k]) => !(k in (step.interaction ?? {})))
    .filter(([, v]) => v !== "false")
    .map(([k, v]) => (v === "true" ? words(k) : v));
  const flags = stepStates(file, step).map((n) => n.replace(/-/g, " "));
  return [name.replace(/-/g, " "), ...facets, ...flags].join(", ");
};

// The live region's text for the step now shown: what it did, the resulting state as the
// figure's text alternative, and the vector's status the page shows.
export const announcement = (name, file, vector, at, alt = altText) => {
  if (at === 0) return `Start: ${vector.status}`;
  const step = vector.steps[at - 1];
  const parts = [
    `Step ${at} of ${vector.steps.length}: ${stepText(step, vector.platform)}`,
  ];
  if (vector.status !== "not-applicable") parts.push(alt(name, file, step));
  parts.push(vector.status);
  return `${parts.join(". ")}.`;
};

const ariaOf = (step, attr) => {
  for (const attrs of Object.values(step.aria ?? {}))
    if (attr in attrs) return attrs[attr];
  return undefined;
};

const show = (v) =>
  v === undefined
    ? "(none)"
    : v === null
      ? "(absent)"
      : typeof v === "string"
        ? v
        : JSON.stringify(v);

// Expected next to actual for one step: `{ what, expected, actual, ok }` rows. Only what the
// vector expects after this step is listed. The runner has rules this page does not copy (an
// emit lists the options it cares about, option values are normalized), so when it passed the
// vector every row is a pass; for a failing vector the marks compare the two shown values and
// the runner's own `reasons` say what failed.
export const stepRows = (step, passed = false) => {
  const rows = [];
  const add = (what, expected, actual, ok = same(expected, actual)) =>
    rows.push({
      what,
      expected: show(expected),
      actual: show(actual),
      ok: passed || ok,
    });
  for (const e of step.expect ?? []) {
    for (const [k, v] of Object.entries(e.facets ?? {}))
      add(`facet ${k}`, String(v), step.facets?.[k]);
    for (const [k, v] of Object.entries(e.aria ?? {}))
      add(k, v, ariaOf(step, k));
    for (const [axis, attrs] of Object.entries(e.axisAria ?? {}))
      for (const [k, v] of Object.entries(attrs))
        add(`${axis} ${k}`, v, step.axisAria?.[axis]?.[k]);
    if ("focused" in e) add("focused item", e.focused, step.group?.focused);
    e.items?.forEach((want, i) =>
      Object.entries(want).forEach(([k, v]) =>
        add(`item ${i + 1} ${k}`, v, step.group?.items?.[i]?.facets?.[k]),
      ),
    );
    e.itemAria?.forEach((want, i) =>
      Object.entries(want).forEach(([k, v]) =>
        add(`item ${i + 1} ${k}`, v, step.group?.items?.[i]?.aria?.[k]),
      ),
    );
    if (e.emit)
      add(
        "emit",
        e.emit,
        step.raised ?? [],
        e.emit.length === (step.raised ?? []).length &&
          e.emit.every((w, i) => same(w, step.raised[i])),
      );
  }
  return rows;
};
