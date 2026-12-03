// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SpectrumDash from "../src/features/icons/SpectrumDash";
import { createStore } from "jotai";
import ts from "typescript";
import {
  assertStoredSnapshot,
  authoringSourceSnapshotAtom,
  cancelEditAtom,
  createDefaultSnapshot,
  enterEditModeAtom,
  resetAllAuthoringAtom,
  restoreAuthoringSnapshotAtom,
  saveEditAtom,
} from "../src/features/edit-session/state";
import {
  buildStyleArtifacts,
  styleColorFamily,
  styleColorIndex,
  styleColorSources,
  styleName,
} from "../src/features/styles/generation";
import { styleContexts } from "../src/features/styles/artifacts";
import { isStylesDocument } from "../src/features/styles/model";
import { stylePreview } from "../src/features/styles/preview";
import {
  styleIconChoices,
  styleSampleIcon,
} from "../src/features/styles/iconPreview";
import {
  saveStyleAtom,
  selectedStyleIdAtom,
  styleSampleIconsAtom,
  stylesDocumentAtom,
} from "../src/features/styles/state";
import { switchStyleColor } from "../src/features/styles/variants";
import { UI_GLYPHS } from "../src/features/structures/elements";
import { PREVIEW_TERM_IDS } from "../src/features/tokens/valuePreview";
import { ORDERED_CATEGORY_IDS } from "../src/features/taxonomy/orderedVocabulary";
import { compareAuthoring } from "../src/features/changelog/registry";
import {
  prepareChangeReset,
  sourceResetPlan,
} from "../src/features/changelog/resetPlans";
import {
  encodeStructureSource,
  decodeStructureSource,
} from "../src/features/edit-session/structureSourceCodec";
import { readAuthoringRecord } from "../src/features/edit-session/storage";
import { isRule } from "../src/features/logic/model";
import { ruleConsumers } from "../src/features/logic/consumers";
import { spectrumIconNames } from "../src/features/icons/spectrumIconNames.generated";

const defaults = createDefaultSnapshot();
assertStoredSnapshot(defaults);
const styles = defaults.styles!;
const icons = styles.recipes.filter((recipe) => recipe.kind === "icon");
// The combined icon Style, neutral icons (Subdued/Subtle) and UI icons.
assert.equal(icons.length, 3);
const workflow = icons.find(
  (recipe) => recipe.id === "3c316c9d-6510-447d-b32f-fd8cb34c4ab3",
)!;
const ui = icons.find(
  (recipe) => recipe.name.termId === PREVIEW_TERM_IDS.uiIcon,
)!;
assert(workflow && ui);
const color = workflow.appearance.color!;
assert(color.kind === "families" && color.indexModes);
assert.equal(color.scaleIndex, 800);
// "Color type" chooses Roles (the default) or Primitives.
const colorType = workflow.options[0];
assert(colorType.kind === "variant" && colorType.name === "Color type");
const [roles, primitives] = colorType.options;
assert.equal(colorType.defaultOptionId, roles.id);
assert.deepEqual(workflow.differences[roles.id].color, color);
const primitiveColor = workflow.differences[primitives.id].color!;
assert(primitiveColor.kind === "families" && primitiveColor.indexModes);
assert.deepEqual(
  primitiveColor.familyIds,
  defaults.colorSystem.scales.map((scale) => scale.id),
);
const scheme = defaults.modeSets.find(
  (axis) => axis.id === color.indexModes!.modeSetId,
)!;
const dark = scheme.modes.find((mode) => mode.key === "dark")!;
assert.deepEqual(color.indexModes.values, { [dark.id]: 900 });
// Per-color exceptions: neutral stays at 800 and yellow uses 1100 in Dark mode.
assert.deepEqual(color.indexModes.familyValues, {
  "070bfaa1-51ca-455f-a67b-20699b41ca81": { [dark.id]: 800 },
});
assert.deepEqual(primitiveColor.indexModes.familyValues, {
  "scale-22": { [dark.id]: 1100 },
});
const lightId = scheme.modes.find((mode) => mode.key === "light")!.id;
assert.equal(
  styleColorIndex(primitiveColor, { [scheme.id]: dark.id }, "scale-22"),
  1100,
);
assert.equal(
  styleColorIndex(primitiveColor, { [scheme.id]: dark.id }, "scale-1"),
  900,
);
assert.equal(
  styleColorIndex(primitiveColor, { [scheme.id]: lightId }, "scale-22"),
  800,
);
assert(isStylesDocument(styles));
for (const value of [NaN, 800.5, "900", null]) {
  const invalid = structuredClone(styles);
  const invalidColor = invalid.recipes.find(
    (recipe) => recipe.id === workflow.id,
  )!.appearance.color!;
  assert(invalidColor.kind === "families" && invalidColor.indexModes);
  Reflect.set(invalidColor.indexModes.values, dark.id, value);
  assert.equal(isStylesDocument(invalid), false);
  const invalidException = structuredClone(styles);
  const exceptionColor = invalidException.recipes.find(
    (recipe) => recipe.id === workflow.id,
  )!.appearance.color!;
  assert(exceptionColor.kind === "families" && exceptionColor.indexModes);
  Reflect.set(
    exceptionColor.indexModes.familyValues![
      "070bfaa1-51ca-455f-a67b-20699b41ca81"
    ],
    dark.id,
    value,
  );
  assert.equal(isStylesDocument(invalidException), false);
}
// A per-mode color family is only valid for a Style with one color family.
{
  const withFamilies = structuredClone(styles);
  const familyColor = withFamilies.recipes.find(
    (recipe) => recipe.id === workflow.id,
  )!.appearance.color!;
  assert(familyColor.kind === "families" && familyColor.indexModes);
  familyColor.indexModes.families = { [dark.id]: "scale-gray" };
  assert.equal(isStylesDocument(withFamilies), false);
  familyColor.familyIds = [familyColor.familyIds[0]];
  delete familyColor.indexModes.familyValues;
  assert.equal(isStylesDocument(withFamilies), true);
  familyColor.indexModes.families = { [dark.id]: "" };
  assert.equal(isStylesDocument(withFamilies), false);
  const single = { ...familyColor, indexModes: { ...familyColor.indexModes } };
  single.indexModes.families = { [dark.id]: "other" };
  const light = scheme.modes.find((mode) => mode.key === "light")!;
  assert.equal(
    styleColorFamily(single, single.familyIds[0], {
      [scheme.id]: dark.id,
    }),
    "other",
  );
  assert.equal(
    styleColorFamily(single, single.familyIds[0], {
      [scheme.id]: light.id,
    }),
    single.familyIds[0],
  );
}
// Transparent color scales are color sources, labelled like their primitives.
{
  const sources = styleColorSources(
    [],
    { colorRoles: [] },
    defaults.taxonomy!,
    defaults.opacity!.transparentScales,
  );
  assert.deepEqual(
    sources.map((source) => source.name),
    ["Transparent static black", "Transparent static white"],
  );
  assert.deepEqual(
    sources.map((source) => source.id),
    defaults.opacity!.transparentScales!.map(
      (scale) => `transparent-scale:${scale.id}`,
    ),
  );
}
const variants = ui.options[0];
assert(variants.kind === "variant");
assert.deepEqual(
  variants.options.map((option) => option.name),
  ["Default", "Subdued", "Subtle"],
);
assert.equal(variants.defaultOptionId, variants.options[0].id);
const rule = defaults.rules!.find(
  (rule) => rule.id === ui.applications[0].ruleId,
)!;
assert(isRule(rule) && rule.type === "conditional");
assert.equal(
  workflow.applications[0].ruleId,
  "5b1e7c42-9d3a-4f86-b2e1-7c0a4d9e6f31",
  "Family icons use the shared interaction-state rule.",
);
assert.equal(workflow.applications[0].outputIds.length, 4);
assert.equal(
  workflow.applications[1].ruleId,
  "d7e2a5c1-4b8f-4e36-9a0d-6c3f1b2e8a94",
  "Icons use the shared Disabled rule.",
);
assert.equal(rule.outputs?.length, 2);
assert.equal(
  ruleConsumers({
    ...defaults,
    color: defaults.colorSystem,
    spacing: defaults.spacing!,
    snapshot: defaults,
  }).filter((consumer) => consumer.ruleId === rule.id).length,
  1,
  "The UI icon recipe is the tracked consumer of its icon rule.",
);

const contexts = styleContexts(defaults);
const generate = (document = styles) =>
  buildStyleArtifacts(
    document,
    defaults.taxonomy!,
    defaults.rules!,
    defaults.modeSets,
    contexts,
  );
const output = generate();
assert.deepEqual(output.issues, []);
// Base and three states per color, drag for neutral only, one colorless
// disabled icon, and three UI icon variants with three states each.
assert.equal(
  output.rows.filter(
    (row) => row.recipeId === workflow.id || row.recipeId === ui.id,
  ).length,
  contexts.length *
    ((color.familyIds.length + primitiveColor.familyIds.length) * 4 +
      1 +
      1 +
      3 * 3),
);
assert.equal(
  new Set(output.rows.map((row) => `${row.name}:${row.modeKey}`)).size,
  output.rows.length,
);
const shadowIds = new Set(
  styles.recipes
    .filter((recipe) => recipe.kind === "shadow")
    .map((recipe) => recipe.id),
);
const shadowRows = output.rows.filter((row) => shadowIds.has(row.recipeId));
assert.deepEqual(
  [...new Set(shadowRows.map((row) => row.name))].sort(),
  [
    "dragged-shadow",
    "elevated-shadow",
    "emphasized-shadow",
    "emphasized-shadow-hover",
  ],
  "Default Shadow Styles reference Elevation levels with one hover output.",
);
assert(shadowRows.every((row) => row.token.$ref && row.value));
for (const context of contexts) {
  const isDark = context.selection[scheme.id] === dark.id;
  for (const recipe of [workflow, ui]) {
    const rows = output.rows.filter(
      (row) =>
        row.recipeId === recipe.id &&
        // Role colors are covered by the spreadsheet parity check.
        (recipe.id !== workflow.id || row.optionIds.includes(primitives.id)) &&
        Object.entries(context.selection).every(([axis, id]) =>
          JSON.parse(row.modeKey).some(
            ([key, value]: [string, string]) => key === axis && value === id,
          ),
        ),
    );
    for (const row of rows) {
      const base: number =
        recipe.id === workflow.id
          ? isDark
            ? row.familyId === "scale-22"
              ? 1100
              : 900
            : 800
          : [800, 500, 200][
              variants.options.findIndex((option) =>
                row.optionIds.includes(option.id),
              )
            ];
      // Family icon states step darker in both modes; UI icons step toward contrast.
      const step = recipe.id === workflow.id || !isDark ? 100 : -100;
      const expectedIndex: number = base + (row.outputId ? step : 0);
      assert.equal(row.scaleIndex, expectedIndex);
      const reference = context.references.find(
        (entry) =>
          entry.property === "color" &&
          entry.index === expectedIndex &&
          entry.familyId === (row.familyId ?? "scale-gray"),
      )!;
      assert(reference);
      assert.equal(row.token.$ref, reference.uuid);
      assert.equal(row.value, reference.value);
      const preview = stylePreview(recipe, [row], "#ffffff", "srgb").preview;
      assert(preview.kind === "icon-color");
      assert.equal(preview.value, row.value);
    }
  }
}
const darkContext = contexts.find(
  (context) => context.selection[scheme.id] === dark.id,
)!;
const single = switchStyleColor(
  primitiveColor,
  "single",
  darkContext.references,
  darkContext.selection,
);
assert(single.kind === "single");
assert.equal(
  darkContext.references.find(
    (reference) => reference.id === single.binding.$ref,
  )?.index,
  900,
);
const unavailable = structuredClone(styles);
const missingColor = unavailable.recipes.find(
  (recipe) => recipe.id === workflow.id,
)!.differences[primitives.id].color!;
assert(missingColor.kind === "families" && missingColor.indexModes);
missingColor.indexModes.modeSetId = "missing-axis";
assert(
  generate(unavailable).issues.some((issue) =>
    /available mode set/.test(issue.message),
  ),
);
assert.equal(
  generate(unavailable).rows.filter(
    (row) =>
      row.recipeId === workflow.id && row.optionIds.includes(primitives.id),
  ).length,
  0,
);

const working = structuredClone(defaults);
const edited = working.styles!.recipes.find(
  (recipe) => recipe.id === workflow.id,
)!;
const editedColor = edited.differences[primitives.id].color!;
assert(editedColor.kind === "families" && editedColor.indexModes);
editedColor.indexModes.values[dark.id] = 800;
const changed = generate(working.styles);
assert.deepEqual(changed.issues, []);
for (const before of output.rows) {
  const after = changed.rows.find(
    (row) => row.token.uuid === before.token.uuid,
  )!;
  assert(after, "Editing mode values preserves concept and row identities.");
  assert.equal(after.conceptId, before.conceptId);
  // Yellow keeps its own Dark step.
  const affected =
    before.recipeId === workflow.id &&
    before.context.colorScheme === "dark" &&
    before.optionIds.includes(primitives.id) &&
    before.familyId !== "scale-22";
  assert.equal(
    after.scaleIndex,
    affected ? before.scaleIndex! - 100 : before.scaleIndex,
  );
  if (!affected) assert.deepEqual(after, before);
}
working.platforms[0].name = "Keep unrelated edit";
const comparison = compareAuthoring(defaults, working);
const styleItems = comparison.groups
  .flatMap((group) => group.items)
  .filter((item) => item.sourceKind === "style");
assert.equal(styleItems.length, 1);
assert.equal(
  styleItems[0].fields.length,
  1,
  "The mode mapping is part of the atomic color field.",
);
const address = styleItems[0].fields[0].address!;
assert(address);
const reset = prepareChangeReset(
  { ...working, attachments: {} },
  sourceResetPlan("Restore icon color", [address]),
);
assert.deepEqual(reset.styles, defaults.styles);
assert.equal(reset.platforms[0].name, "Keep unrelated edit");
assert.deepEqual(
  decodeStructureSource(encodeStructureSource(working)),
  working,
);

assert.deepEqual(styleIconChoices(ui), UI_GLYPHS);
assert.equal(styleIconChoices(workflow), undefined);
for (const name of spectrumIconNames) {
  assert.equal(styleSampleIcon(workflow, name), name);
  assert.equal(
    styleSampleIcon(ui, name),
    UI_GLYPHS.some((allowed) => allowed === name) ? name : "ChevronDown",
  );
}
assert.equal(styleSampleIcon(workflow, undefined), "Home");
assert.equal(styleSampleIcon(ui, "Home"), "ChevronDown");
for (const name of [
  "Add",
  "Dash",
  "DragHandle",
  "Checkmark",
  "ChevronDown",
] as const)
  assert.equal(styleSampleIcon(ui, name), name);
const dashMarkup = renderToStaticMarkup(
  React.createElement(SpectrumDash, {
    "aria-label": "Dash sample",
    UNSAFE_style: { color: "#123456" },
  }),
);
assert.match(dashMarkup, /viewBox="0 0 10 10"/);
assert.match(dashMarkup, /fill="currentColor"/);
assert.match(dashMarkup, /aria-label="Dash sample"/);
assert.match(dashMarkup, /<path /);
const renamed = structuredClone(ui);
renamed.name = workflow.name;
assert.deepEqual(
  styleIconChoices(renamed),
  UI_GLYPHS,
  "UI membership follows classification, not the display name.",
);
assert.equal(
  ui.classification[ORDERED_CATEGORY_IDS.element],
  PREVIEW_TERM_IDS.uiIcon,
);

const pickerSource = readFileSync(
  new URL("../src/components/fields/IconSamplePicker.tsx", import.meta.url),
  "utf8",
);
const parsed = ts.createSourceFile(
  "picker.tsx",
  pickerSource,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const declaration = parsed.statements.find(
  (node): node is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(node) && node.name?.text === "IconSamplePicker",
)!;
const createPicker = runInNewContext(
  ts.transpileModule(
    `(${declaration.getText(parsed).replace(/^export\s+/, "")})`,
    {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        target: ts.ScriptTarget.ESNext,
      },
    },
  ).outputText,
  {
    React,
    useRef: () => ({ current: null }),
    useState: () => [0],
    useLayoutEffect() {},
    SPECTRUM_ICON_OPTIONS: spectrumIconNames.map((id) => ({ id, label: id })),
    ComboBox: "div",
    ComboBoxItem: "span",
    Text: "span",
    MenuIcon: "span",
    style: () => "",
    spectrumIconLoaders: Object.fromEntries(
      spectrumIconNames.map((name) => [name, true]),
    ),
  },
) as (props: {
  selectedIcon: string;
  allowedIcons: readonly string[];
  onChange: (value: string) => void;
}) => React.ReactElement<{ children: React.ReactNode[] }>;
const selections: string[] = [];
const picker = createPicker({
  selectedIcon: "ChevronDown",
  allowedIcons: UI_GLYPHS,
  onChange: (value) => selections.push(value),
});
const input = picker.props.children[0];
assert(
  React.isValidElement<{
    onSelectionChange: (key: string) => void;
    defaultItems: { id: string }[];
  }>(input),
);
assert.deepEqual(
  Array.from(input.props.defaultItems, (item) => item.id).sort(),
  [...UI_GLYPHS].sort(),
);
input.props.onSelectionChange("Home");
input.props.onSelectionChange("Add");
assert.deepEqual(
  selections,
  ["Add"],
  "The shared picker rejects selections outside its allowed set.",
);

class MemoryStorage implements Storage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    assert(
      value.length * 2 < 5 * 1024 * 1024,
      "Defaults fit the authoring storage quota.",
    );
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  clear() {
    throw new Error("Unscoped clearing is not allowed.");
  }
}
const storage = new MemoryStorage();
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    localStorage: storage,
    sessionStorage: storage,
    addEventListener() {},
    removeEventListener() {},
  },
});
const store = createStore();
store.set(restoreAuthoringSnapshotAtom, defaults);
const beforePreview = structuredClone(store.get(authoringSourceSnapshotAtom));
store.set(styleSampleIconsAtom, { [workflow.id]: "Add", [ui.id]: "Dash" });
store.set(selectedStyleIdAtom, ui.id);
assert.equal(store.get(styleSampleIconsAtom)[workflow.id], "Add");
assert.deepEqual(store.get(authoringSourceSnapshotAtom), beforePreview);
assert.deepEqual(
  compareAuthoring(
    beforePreview,
    store.get(authoringSourceSnapshotAtom),
  ).groups.flatMap((group) => group.items),
  [],
);
store.set(enterEditModeAtom);
store.set(saveStyleAtom, edited);
assert.deepEqual(
  store.get(stylesDocumentAtom).publications,
  styles.publications,
);
store.set(saveEditAtom);
const record = readAuthoringRecord(assertStoredSnapshot)!;
assert(record);
assert.deepEqual(record.working.styles, store.get(stylesDocumentAtom));
assert.deepEqual(record.saved.styles, record.working.styles);
store.set(enterEditModeAtom);
store.set(saveStyleAtom, workflow);
store.set(cancelEditAtom);
assert.deepEqual(
  store
    .get(stylesDocumentAtom)
    .recipes.find((recipe) => recipe.id === workflow.id)!.differences[
    primitives.id
  ].color,
  editedColor,
);
store.set(enterEditModeAtom);
store.set(resetAllAuthoringAtom);
assert.deepEqual(store.get(stylesDocumentAtom), styles);
const older = structuredClone(defaults);
older.styles!.recipes = older.styles!.recipes.filter(
  (recipe) => recipe.kind !== "icon",
);
store.set(restoreAuthoringSnapshotAtom, older);
assert.equal(
  store
    .get(stylesDocumentAtom)
    .recipes.filter((recipe) => recipe.kind === "icon").length,
  0,
  "Restoring existing designs does not reseed new defaults.",
);
assert.equal(styleName(ui, defaults.taxonomy!), "ui-icon");
console.log(
  "Icon defaults, all-mode/state aliases, stable identities, restricted previews, Changes/reset and Save/Cancel/reload passed.",
);
