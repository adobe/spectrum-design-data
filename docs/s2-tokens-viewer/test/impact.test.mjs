// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from 'ava';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildImpact } from '../scripts/impact.mjs';

const rel = (component, $ref, extra = {}) => ({
  scope: { component, part: 'container', property: 'color', options: {} },
  context: 'Background',
  $ref,
  ...extra,
});

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'impact-'));
  const tokensDir = join(dir, 'tokens');
  const relationshipsDir = join(dir, 'relationships');
  mkdirSync(tokensDir);
  mkdirSync(relationshipsDir);
  writeFileSync(
    join(tokensDir, 'colors.json'),
    JSON.stringify({
      base: { value: '#fff', uuid: 'u-base' },
      'alias-a': { value: '{base}', uuid: 'u-a' },
      'alias-b': { sets: { light: { value: '{alias-a}', uuid: 'u-b' } } },
      lonely: { value: '#000', uuid: 'u-lonely' },
    }),
  );
  writeFileSync(
    join(relationshipsDir, 'rels.json'),
    JSON.stringify([
      rel('direct', 'u-base'),
      rel('through-a', 'u-a'),
      rel('through-b', 'u-b'),
      rel('retired', 'u-base', { lifecycle: { deprecatedIn: '1.0.0' } }),
      rel('ghost', 'u-missing'),
    ]),
  );
  return { tokensDir, relationshipsDir };
}

test('walks aliases transitively and records the alias each component goes through', (t) => {
  const { tokensDir, relationshipsDir } = fixture();
  const { impact } = buildImpact(tokensDir, relationshipsDir);

  t.deepEqual(impact.base.aliases, ['alias-a', 'alias-b']);
  t.is(impact.base.componentsCount, 3);
  const via = Object.fromEntries(
    impact.base.components.map((c) => [c.component, c.uses[0].via]),
  );
  t.deepEqual(via, { direct: null, 'through-a': 'alias-a', 'through-b': 'alias-b' });
});

test('skips deprecated relationships and counts unmatched refs', (t) => {
  const { tokensDir, relationshipsDir } = fixture();
  const { impact, unmatched } = buildImpact(tokensDir, relationshipsDir);

  t.false(impact.base.components.some((c) => c.component === 'retired'));
  t.is(unmatched, 1);
});

test('omits tokens with no aliases and no components', (t) => {
  const { tokensDir, relationshipsDir } = fixture();
  const { impact } = buildImpact(tokensDir, relationshipsDir);

  t.false('lonely' in impact);
  t.deepEqual(impact['alias-b'], { componentsCount: 1, aliases: [], components: impact['alias-b'].components });
});

test('lists the flat descriptive scope fields with the options', (t) => {
  const { tokensDir, relationshipsDir } = fixture();
  const scope = {
    component: 'flat',
    object: 'border',
    position: 'top',
    structure: 'body',
    qualifier: 'drag',
    options: { scale: 'desktop' },
  };
  writeFileSync(join(relationshipsDir, 'flat.json'), JSON.stringify([{ scope, $ref: 'u-lonely' }]));
  const { impact } = buildImpact(tokensDir, relationshipsDir);

  t.deepEqual(impact.lonely.components[0].uses[0].options, {
    scale: 'desktop',
    object: 'border',
    position: 'top',
    structure: 'body',
    qualifier: 'drag',
  });
});
