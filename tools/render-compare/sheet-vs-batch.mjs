// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Sheet-vs-batch consistency: every spec-sheet block's resolved scene values must equal the batch
// render of the request the block draws. Pure helpers; the stage lives in render-compare.mjs.

export const NODE_FIELDS = [
  "kind",
  "x",
  "y",
  "w",
  "h",
  "fill",
  "stroke",
  "stroke_width",
  "radius",
  "radii",
  "text",
  "font_size",
  "font_weight",
  "color",
];

/** The batch case for a block's request: `mode` becomes top-level colorScheme and scale. */
export function batchCase(request, id) {
  const { mode, ...rest } = request;
  return {
    ...rest,
    id,
    ...(mode?.colorScheme !== undefined && { colorScheme: mode.colorScheme }),
    ...(mode?.scale !== undefined && { scale: mode.scale }),
  };
}

/** Resolved leaves of a scene (fill, stroke, sizes, text), without tokens, relationship or uuid metadata. */
export function resolvedLeaves(scene) {
  const out = new Map();
  out.set("width", JSON.stringify(scene.width));
  out.set("height", JSON.stringify(scene.height));
  const seen = new Map();
  for (const n of scene.nodes ?? []) {
    const c = (seen.get(n.part) ?? 0) + 1;
    seen.set(n.part, c);
    const key = c > 1 ? `${n.part}#${c}` : n.part;
    for (const f of NODE_FIELDS)
      out.set(`nodes[${key}].${f}`, JSON.stringify(n[f] ?? null));
  }
  return out;
}

/** First differing leaf as "path: sheet -> batch", or null when the resolved values agree. */
export function firstDiff(sheetScene, batchScene) {
  const a = resolvedLeaves(sheetScene);
  const b = resolvedLeaves(batchScene);
  for (const k of new Set([...a.keys(), ...b.keys()]))
    if (a.get(k) !== b.get(k))
      return `${k}: ${a.get(k) ?? "(absent)"} -> ${b.get(k) ?? "(absent)"}`;
  return null;
}

/** Splits a sheet's blocks into those the check can run (request and scene present) and a count of those it cannot. */
export function splitBlocks(blocks) {
  const checkable = blocks.filter((b) => b.render?.request && b.render?.scene);
  return { checkable, skipped: blocks.length - checkable.length };
}

export const entryKey = (component, block) => `${component} / ${block}`;

/**
 * divergences: [{component, block, diff}] found; checked: Set of entryKey values actually compared;
 * allowlist: [{component, block, diff, reason}]; an entry only covers the exact first diff it names, so a
 * different divergence in an allowlisted block is new. Returns the new divergences, the allowed ones, and stale
 * entries (checked and now agreeing). Entries not checked in this run (other component, sampled out) are left alone.
 */
export function applyAllowlist(divergences, checked, allowlist) {
  const pinned = new Map(allowlist.map((e) => [entryKey(e.component, e.block), e.diff]));
  const covered = (d) => pinned.get(entryKey(d.component, d.block)) === d.diff;
  const diverged = new Set(divergences.map((d) => entryKey(d.component, d.block)));
  return {
    fresh: divergences.filter((d) => !covered(d)),
    allowed: divergences.filter(covered),
    stale: allowlist.filter((e) => {
      const k = entryKey(e.component, e.block);
      return checked.has(k) && !diverged.has(k);
    }),
  };
}

/** Validates the allowlist file shape: an array of {component, block, diff, reason}, all non-empty strings. */
export function parseAllowlist(text) {
  const list = JSON.parse(text);
  if (!Array.isArray(list)) throw new Error("allowlist must be an array");
  for (const e of list)
    for (const k of ["component", "block", "diff", "reason"])
      if (typeof e?.[k] !== "string" || !e[k].trim())
        throw new Error(`allowlist entry needs a non-empty ${k}: ${JSON.stringify(e)}`);
  return list;
}
