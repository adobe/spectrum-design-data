// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Return true if obj looks like a token record (not a package.json, manifest, etc.)
 */
export function isTokenRecord(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return obj.$schema !== undefined || obj.value !== undefined || obj.sets !== undefined;
}

/** A record's options plus the scope fields that say which thing it is about (`scope` wins). */
function useOptions({ options, object, position, structure, qualifier }) {
  const words = Object.entries({ object, position, structure, qualifier });
  return { ...options, ...Object.fromEntries(words.filter(([, v]) => v !== undefined)) };
}

/**
 * Build the impact data for the "See impact" modal from the component relationship records
 * (packages/design-data/relationships) plus the alias graph in the token files.
 * Shape: { [slug]: { componentsCount, aliases: [slug], components: [{ component, uses: [
 *   { via, part, property, options, context }] }] } }, where `via` is the alias the component
 * reaches the token through (null when the relationship points at the token itself).
 * `unmatched` counts relationship $refs that match no token.
 */
export function buildImpact(tokensDir, relationshipsDir) {
  const uuidToSlug = new Map();
  const dependents = new Map(); // slug -> Set of aliases that reference it directly
  const collect = (slug, node) => {
    if (!node || typeof node !== 'object') return;
    if (node.uuid) uuidToSlug.set(node.uuid, slug);
    if (typeof node.value === 'string') {
      for (const [, target] of node.value.matchAll(/\{([^}]+)\}/g)) {
        if (!dependents.has(target)) dependents.set(target, new Set());
        dependents.get(target).add(slug);
      }
    }
    for (const v of Object.values(node)) if (v && typeof v === 'object') collect(slug, v);
  };
  for (const file of readdirSync(tokensDir).filter(f => f.endsWith('.json')).sort()) {
    let data;
    try { data = JSON.parse(readFileSync(join(tokensDir, file), 'utf-8')); } catch { continue; }
    if (Array.isArray(data)) continue;
    for (const [slug, entry] of Object.entries(data)) if (isTokenRecord(entry)) collect(slug, entry);
  }

  let unmatched = 0;
  const direct = new Map(); // slug -> relationship uses
  for (const file of readdirSync(relationshipsDir).filter(f => f.endsWith('.json')).sort()) {
    for (const r of JSON.parse(readFileSync(join(relationshipsDir, file), 'utf-8'))) {
      if (!r.$ref || r.lifecycle?.deprecatedIn) continue;
      const slug = uuidToSlug.get(r.$ref);
      if (!slug) { unmatched++; continue; }
      if (!direct.has(slug)) direct.set(slug, []);
      direct.get(slug).push({
        component: r.scope.component,
        part: r.scope.part ?? null,
        property: r.scope.property ?? null,
        options: useOptions(r.scope),
        context: r.context ?? null,
        token: slug,
      });
    }
  }

  const impact = {};
  const slugs = new Set([...uuidToSlug.values()]);
  for (const slug of slugs) {
    const aliases = new Set();
    const stack = [slug];
    while (stack.length) {
      for (const a of dependents.get(stack.pop()) ?? []) {
        if (a !== slug && !aliases.has(a)) { aliases.add(a); stack.push(a); }
      }
    }
    const byComponent = new Map();
    for (const t of [slug, ...aliases]) {
      for (const { component, token, ...use } of direct.get(t) ?? []) {
        if (!byComponent.has(component)) byComponent.set(component, []);
        byComponent.get(component).push({ via: token === slug ? null : token, ...use });
      }
    }
    if (aliases.size === 0 && byComponent.size === 0) continue;
    impact[slug] = {
      componentsCount: byComponent.size,
      aliases: [...aliases].sort(),
      components: [...byComponent].sort(([a], [b]) => a.localeCompare(b))
        .map(([component, uses]) => ({ component, uses })),
    };
  }
  return { impact, unmatched };
}
