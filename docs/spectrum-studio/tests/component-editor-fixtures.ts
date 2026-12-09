// Copyright 2026 Adobe. All rights reserved.
// Reference fixtures (Phase D step 0): the expected value of every
// option-driven recipe prop, for every allowed combination of the action
// button and number field. Expected values are read straight from the
// design-data recipe, independently of the editor; the editor's resolver
// (resolve.ts) must agree, and both must match the stored fixture so a model
// change cannot silently move a value. A missing fixture is written and the
// check fails once, so new fixtures are always reviewed.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import {
  createComponent,
  type ComponentDeclaration,
  type JsonObject,
  type JsonValue,
} from "../src/features/components/model";
import { importComponent } from "../src/features/components/importer";
import {
  ownedConditions,
  partNames,
  recipeEntries,
  RECIPE_FIELD_PREFIX,
} from "../src/features/components/recipeProjection";
import { resolveDifferences } from "../src/features/components/resolve";
import {
  combinations,
  isAllowed,
  matches,
} from "../src/features/components/constraints";
import type { Selection } from "../src/features/components/editorModel";

const data = fileURLToPath(
  new URL("../../../packages/design-data/", import.meta.url),
);
const fixtures = fileURLToPath(
  new URL("./fixtures/component-editor/", import.meta.url),
);
const read = (path: string) =>
  JSON.parse(readFileSync(join(data, path), "utf8"));
let counter = 0;
const newId = () =>
  `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;
const object = (value: unknown): value is JsonObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);

type Values = Record<string, JsonValue>;

for (const name of ["action-button", "number-field"]) {
  const record = createComponent(
    read(`components/${name}.json`) as ComponentDeclaration,
  );
  const recipe = read(`visuals/${name}.json`) as JsonObject;
  const { editor } = importComponent(record, recipe, newId);
  const { properties } = editor;
  const parts = recipe.parts as Record<string, JsonObject>;
  const names = partNames(record);

  // Recipe reading, in the design-data renderer's order: highest priority,
  // then most conditions, then the later entry.
  const expected = (selection: Selection): Values => {
    const values: Values = {};
    for (const [part, body] of Object.entries(parts)) {
      if (!object(body.props)) continue;
      for (const [prop, raw] of Object.entries(body.props)) {
        const candidates = recipeEntries(raw).flatMap((entry, order) => {
          const conditions = ownedConditions(entry, properties);
          if (!conditions || !matches(conditions, selection)) return [];
          const { when: _when, priority, ...value } = entry;
          return [
            {
              value: value as JsonValue,
              priority: typeof priority === "number" ? priority : 0,
              rank: Object.keys(conditions).length,
              order,
            },
          ];
        });
        candidates.sort(
          (a, b) =>
            b.priority - a.priority || b.rank - a.rank || b.order - a.order,
        );
        if (candidates.length) values[`${part}.${prop}`] = candidates[0].value;
      }
    }
    return values;
  };

  const resolved = (selection: Selection): Values => {
    const values: Values = {};
    for (const [key, field] of resolveDifferences(editor, selection).fields) {
      const [layer, fieldName] = key.split("|");
      if (!fieldName.startsWith(RECIPE_FIELD_PREFIX)) continue;
      const part = names.get(layer.split("/").at(-1)!);
      values[`${part}.${fieldName.slice(RECIPE_FIELD_PREFIX.length)}`] =
        field.value;
    }
    return values;
  };

  const label = (selection: Selection) =>
    properties
      .map((property) => `${property.name}=${String(selection[property.id])}`)
      .join(",");
  const resolutions: Values[] = [];
  const seen = new Map<string, number>();
  const byCombination: Record<string, number> = {};
  const allowed = combinations(properties).filter(
    (selection) => isAllowed(editor.notAllowed, selection).allowed,
  );
  for (const selection of allowed) {
    const want = expected(selection);
    assert.deepEqual(resolved(selection), want, `${name} ${label(selection)}`);
    const text = JSON.stringify(want);
    if (!seen.has(text)) {
      seen.set(text, resolutions.length);
      resolutions.push(want);
    }
    byCombination[label(selection)] = seen.get(text)!;
  }
  assert.ok(allowed.length > 1, `${name}: no combinations`);

  const fixture = {
    component: name,
    combinations: allowed.length,
    resolutions,
    byCombination,
  };
  const path = join(fixtures, `${name}.json`);
  if (!existsSync(path)) {
    mkdirSync(fixtures, { recursive: true });
    writeFileSync(path, `${JSON.stringify(fixture, null, 2)}\n`);
    assert.fail(
      `${name}: reference fixture was missing and has been written; review it and rerun.`,
    );
  }
  assert.deepEqual(
    fixture,
    JSON.parse(readFileSync(path, "utf8")),
    `${name}: resolved values differ from the reference fixture`,
  );
  console.log(
    `${name}: ${allowed.length} combinations, ${resolutions.length} distinct results.`,
  );
}
