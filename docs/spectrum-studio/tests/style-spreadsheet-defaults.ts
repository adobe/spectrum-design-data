// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import { styleContexts } from "../src/features/styles/artifacts";
import {
  buildStyleArtifacts,
  synchronizeStylePublications,
} from "../src/features/styles/generation";

const FAMILIES = [
  "blue",
  "brown",
  "celery",
  "chartreuse",
  "cinnamon",
  "cyan",
  "fuchsia",
  "gray",
  "green",
  "indigo",
  "magenta",
  "orange",
  "pink",
  "purple",
  "red",
  "seafoam",
  "silver",
  "turquoise",
  "yellow",
];
const ROLES = ["accent", "informative", "positive", "negative", "notice"];
const STATES = ["hover", "focus", "down"];

// Color Style tokens from the Styles spreadsheet: name -> [Light, Dark] alias.
const EXPECTED: Record<string, [string, string]> = {};
const expect = (name: string, light: string, dark = light) =>
  (EXPECTED[name] = [light, dark]);
const states = (name: string, light: string, dark = light, list = STATES) =>
  list.forEach((state) => expect(`${name}-${state}`, light, dark));

for (const family of FAMILIES) {
  const step = (index: number) => `${family}-${index}`;
  expect(`${family}-text-color`, step(1000));
  expect(`${family}-subtle-background-color`, step(200), step(300));
  if (family === "orange")
    expect(`${family}-background-color`, step(700), step(900));
  else expect(`${family}-background-color`, step(900), step(800));
  const yellow = family === "yellow";
  expect(`${family}-icon-color`, step(800), step(yellow ? 1100 : 900));
  states(`${family}-icon-color`, step(900), step(yellow ? 1200 : 1000));
}
for (const role of ROLES) {
  const step = (index: number) => `${role}-color-${index}`;
  const notice = role === "notice";
  expect(
    `${role}-background-color`,
    step(notice ? 700 : 900),
    step(notice ? 900 : 800),
  );
  states(
    `${role}-background-color`,
    step(notice ? 800 : 1000),
    step(notice ? 800 : 700),
  );
  expect(`${role}-subtle-background-color`, step(200), step(300));
  states(`${role}-subtle-background-color`, step(300), step(400));
  expect(`${role}-text-color`, step(1000));
  states(`${role}-text-color`, step(1100));
  expect(`${role}-icon-color`, step(800), step(900));
  states(`${role}-icon-color`, step(900), step(1000));
}
expect(
  "accent-background-color-selected",
  "accent-color-1000",
  "accent-color-700",
);
expect("accent-text-color-selected", "accent-color-1100");
expect("negative-border-color", "negative-color-900");
states("negative-border-color", "negative-color-1000");

const gray = (index: number) => `gray-${index}`;
expect("neutral-background-color", gray(800));
states("neutral-background-color", gray(900), gray(900), [
  ...STATES,
  "selected",
]);
states("neutral-background-color-selected", gray(1000));
expect("neutral-subdued-background-color", gray(700), gray(500));
states("neutral-subdued-background-color", gray(800), gray(600));
expect("neutral-subtle-background-color", gray(100));
states("neutral-subtle-background-color", gray(200));
expect("neutral-text-color", gray(800));
states("neutral-text-color", gray(900), gray(900), [...STATES, "selected"]);
states("neutral-text-color-selected", gray(900), gray(900), ["hover", "focus"]);
expect("neutral-text-subdued-color", gray(700));
states("neutral-text-subdued-color", gray(800), gray(800), [
  ...STATES,
  "selected",
]);
expect("neutral-icon-color", gray(800));
states("neutral-icon-color", gray(900));
expect("neutral-icon-color-drag", gray(800));
expect("neutral-icon-subdued-color", gray(500));
expect("neutral-icon-subtle-color", gray(200));
expect("neutral-border-color", gray(300));
states("neutral-border-color", gray(400), gray(200));

expect("pasteboard-background-color", gray(100), gray(25));
expect("app-background-color-layer-1", gray(50));
expect("app-background-color-layer-2", gray(25), gray(75));
expect("button-background-color", gray(100));
states("button-background-color", gray(200));
expect("drop-target-background-color", "accent-color-800");
expect("background-color-disabled", gray(100));
expect("border-color-disabled", gray(300));
expect("text-color-disabled", gray(400));
expect("icon-color-disabled", gray(400));

// Transparent Styles built on the static black and white transparent scales.
const black = (index: number) => `transparent-static-black-${index}`;
const white = (index: number) => `transparent-static-white-${index}`;
// "transparent" is written as a fully transparent color value.
const TRANSPARENT = 'literal:"rgba(0, 0, 0, 0)"';
expect("app-overlay-color", black(600), black(800));
expect("transparent-control-border-color", black(200));
expect("popover-border-color", white(25), gray(400));
expect("button-subtle-background-color", TRANSPARENT);
expect("list-item-background-color", TRANSPARENT);
expect("bar-color", gray(300));
for (const [family, step] of [
  ["black", black],
  ["white", white],
] as const) {
  expect(`static-${family}-background-color-disabled`, step(100));
  expect(`static-${family}-border-color-disabled`, step(300));
  expect(`static-${family}-text-color-disabled`, step(400));
  expect(`static-${family}-bar-color`, step(300));
  expect(`static-${family}-indicator-color`, step(900));
  // Static white text and focus indicators turn black in Dark mode.
  expect(`static-${family}-text-color`, step(1000), black(1000));
  expect(`static-${family}-focus-indicator-color`, step(1000), black(1000));
}

// The Styles that recreate the spreadsheet; other default Styles are ignored.
const RECIPE_IDS = new Set([
  "b49aa3a8-4fef-477b-8032-1b425063dddb",
  "8ca41c16-94b3-4633-87d0-c6b25f778535",
  "7c73d5f2-c6da-4a0f-8770-d8d6ebfae764",
  "d1515385-5557-40fc-83a6-50dc2db10553",
  "a75a62c1-8659-425b-814f-445fb727c5a0",
  "ac64f7c9-3cc1-470e-81f7-aad4b61164df",
  "3746a466-2363-4c0e-8938-52b14e1a882a",
  "996f1594-f567-42cb-8445-c180cf2b9f8c",
  "18d65e3f-3f22-4f51-892d-b2905ef57c24",
  "a039613d-1ea9-4f55-8a2a-917a69c1b9ac",
  "3c316c9d-6510-447d-b32f-fd8cb34c4ab3",
  "dd9b4d39-ce39-4ddb-8e43-b7e80440ecf9",
  "5c81af27-87ad-4926-895e-59542dae5b0f",
  "3b19cf12-e9ea-4f05-8e7d-e39fb0f9a9a6",
  "39ce937a-6544-44b3-8b9d-3bfb3207cb41",
  "9694ba2a-78f0-4e52-8e7d-a7d683c41119",
  "0ecdf9d1-f8f6-487f-8a77-34b9c46f677e",
  "30a1af56-99b1-4f38-8294-b50d3261fdd8",
  "3418fcb3-f1f7-4d43-b372-2e634b1447b6",
  "5a951b41-c1ee-4bd3-8841-d5148bf0691d",
  "3de55b13-a931-4c67-baba-ba0c2d4229d6",
  "07e51bb6-3d2e-4191-88f3-98c25b50a020",
  "d3633475-189d-4406-aa50-b96f4530ced5",
  "09e3c68c-0d72-4fab-9bb0-ca40d92c6fe9",
  "256a90b2-65f0-4589-a9ac-38e0641dcbe4",
  "ca6096d6-ddf5-42ce-b26a-b9a4949ff7b5",
  "51f57d99-ba69-4c3c-9740-f7b2e2f62163",
]);
assert.equal(
  Object.keys(EXPECTED).length,
  290,
  "The sheet has 290 color Styles.",
);

// The Registry's Property term "color" is left out of primitive names only
// (gray-100), so Style and role names match the sheet exactly.
const COLOR_TERM = "73d1c87a-7ca9-4f40-9404-8ae65dc26833";

function verify() {
  const snapshot = createDefaultSnapshot();
  const term = snapshot.taxonomy!.terms.find(
    (entry) => entry.id === COLOR_TERM,
  )!;
  assert.deepEqual(term.projectedTokenTiers, ["semantic", "component"]);
  const label = "shipped";
  const expected = EXPECTED;
  const scheme = snapshot.modeSets.find(
    (axis) => axis.id === "mode-set-color-scheme",
  )!;
  const schemes = ["light", "dark"] as const;
  const selections = schemes.map((key) => ({
    ...Object.fromEntries(
      snapshot.modeSets.map((axis) => [axis.id, axis.defaultModeId]),
    ),
    [scheme.id]: scheme.modes.find((mode) => mode.key === key)!.id,
  }));
  const contexts = styleContexts(snapshot, selections);
  const output = buildStyleArtifacts(
    snapshot.styles!,
    snapshot.taxonomy!,
    snapshot.rules!,
    snapshot.modeSets,
    contexts,
  );
  assert.deepEqual(output.issues, [], `${label}: no generation issues.`);

  const names = new Map<string, string>();
  for (const context of contexts)
    for (const reference of context.references)
      names.set(reference.uuid, reference.name);
  for (const row of output.rows) names.set(row.token.uuid, row.name);

  schemes.forEach((key, index) => {
    const generated = new Map<string, string>();
    // Neutral role steps (neutral-color-800) alias the sheet's gray steps.
    const roleTargets = new Map<string, string>();
    for (const row of output.rows) {
      if ((row.context.colorScheme ?? "light") !== key) continue;
      const token = row.token as { $ref?: string };
      if (row.name.startsWith("neutral-color-") && token.$ref)
        roleTargets.set(row.name, names.get(token.$ref) ?? "missing");
    }
    for (const row of output.rows) {
      if (!RECIPE_IDS.has(row.recipeId)) continue;
      if ((row.context.colorScheme ?? "light") !== key) continue;
      assert(
        !generated.has(row.name),
        `${key}: ${row.name} is generated once.`,
      );
      const token = row.token as { $ref?: string; value?: unknown };
      generated.set(
        row.name,
        token.$ref
          ? (names.get(token.$ref) ?? "missing")
          : `literal:${JSON.stringify(token.value)}`,
      );
    }
    const missing = Object.keys(expected).filter(
      (name) => !generated.has(name),
    );
    const extra = [...generated.keys()].filter((name) => !expected[name]);
    assert.deepEqual(
      { missing, extra },
      { missing: [], extra: [] },
      `${label} ${key}: the Styles generate exactly the spreadsheet's token names.`,
    );
    const wrong = Object.entries(expected).flatMap(([name, values]) => {
      const actual = generated.get(name)!;
      return actual === values[index] ||
        roleTargets.get(actual) === values[index]
        ? []
        : [`${name}: ${actual} (expected ${values[index]})`];
    });
    assert.deepEqual(
      wrong,
      [],
      `${label} ${key}: aliases match the spreadsheet.`,
    );
  });
}

verify();

// The editor builds each Style on its own (scoped preview and catalog paths).
// Role-colored Styles must still resolve without emitting role tokens again.
{
  const snapshot = createDefaultSnapshot();
  const contexts = styleContexts(snapshot);
  for (const recipe of snapshot.styles!.recipes) {
    const output = buildStyleArtifacts(
      { ...snapshot.styles!, recipes: [recipe], publications: [] },
      snapshot.taxonomy!,
      snapshot.rules!,
      snapshot.modeSets,
      contexts,
      snapshot.styles!.publications,
      true,
      false,
      false,
    );
    assert.deepEqual(
      output.issues,
      [],
      `${recipe.id}: scoped preview resolves.`,
    );
    assert(
      output.rows.every((row) => row.recipeId === recipe.id),
      `${recipe.id}: scoped build emits only its own rows.`,
    );
  }
}

// The Background Style holds role and family colors; its interaction rules
// are limited to the role colors, so families get no state tokens.
{
  const snapshot = createDefaultSnapshot();
  const contexts = styleContexts(snapshot);
  const recipe = snapshot.styles!.recipes.find(
    (entry) => entry.id === "b49aa3a8-4fef-477b-8032-1b425063dddb",
  )!;
  // Publications decide which state tokens exist, so check them after a sync.
  const stateFamilies = (applications: typeof recipe.applications) => {
    const document = {
      ...snapshot.styles!,
      recipes: [{ ...recipe, applications }],
      publications: snapshot.styles!.publications.filter(
        (publication) => publication.recipeId !== recipe.id,
      ),
    };
    return synchronizeStylePublications(document, contexts, snapshot.rules!)
      .publications.filter((publication) => publication.recipeId === recipe.id)
      .map((publication) => JSON.parse(publication.key) as unknown[])
      .filter((key) => key[3] !== null)
      .map((key) => key[2] as string | null);
  };
  const roles = new Set(recipe.applications[0].familyIds);
  const limited = stateFamilies(recipe.applications);
  assert(limited.length > 0, "Role colors keep their state tokens.");
  assert(
    limited.every((familyId) => !familyId || roles.has(familyId)),
    "Limited rules give family colors no state tokens.",
  );
  const unlimited = stateFamilies(
    recipe.applications.map(({ familyIds: _limit, ...entry }) => entry),
  );
  assert(
    unlimited.some((familyId) => !!familyId && !roles.has(familyId)),
    "Without the limit the rules reach family colors.",
  );
}
console.log(
  `Spreadsheet Style parity passed for ${Object.keys(EXPECTED).length} tokens in Light and Dark.`,
);
