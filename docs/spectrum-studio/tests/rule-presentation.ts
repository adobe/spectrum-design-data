// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createRule, type Rule } from "../src/features/logic/model";
import {
  TYPE_BADGE_VARIANTS,
  typeBadgeVariant,
} from "../src/components/typeBadgePresentation";
import type { ScaleTypeKind } from "../src/features/scales/scaleType";
import { INTERPOLATION_METHODS } from "../src/features/scales/interpolation";
import {
  groupRulesByType,
  localRuleOwners,
  rulePresentation,
  RULE_SECTIONS,
  styleRuleTargets,
} from "../src/features/logic/rulePresentation";
import type { StyleRecipe } from "../src/features/styles/model";

const rounding = createRule("rounding");
const naming = createRule("scale-naming");
const generator = createRule("generator");
const conditional = createRule("conditional");
const legacy: Rule = { ...generator, type: "tshirt-sizing" };
const secondRounding = { ...rounding, id: "second-rounding" };
const input = [
  conditional,
  rounding,
  generator,
  naming,
  legacy,
  secondRounding,
];
const before = structuredClone(input);
const groups = groupRulesByType(input);
assert.deepEqual(
  groups.map((group) => group.label),
  ["Generators", "Conditional rules", "Rounding rules", "Naming rules"],
);
assert.deepEqual(
  groups.map((group) => group.rules),
  [[generator, legacy], [conditional], [rounding, secondRounding], [naming]],
);
assert.equal(
  new Set(RULE_SECTIONS.map((section) => typeBadgeVariant(section.type))).size,
  4,
);
assert.equal(rulePresentation("tshirt-sizing"), rulePresentation("generator"));
assert.deepEqual(
  groupRulesByType([]).map((group) => group.rules),
  [[], [], [], []],
);
assert.deepEqual(input, before);
const formulaTypes: ScaleTypeKind[] = [
  "type-scale",
  "geometric",
  "linear",
  "expression",
];
assert.equal(new Set(formulaTypes.map(typeBadgeVariant)).size, 4);
assert.equal(
  new Set([
    ...INTERPOLATION_METHODS.map(({ id }) => typeBadgeVariant(id)),
    typeBadgeVariant("expression"),
  ]).size,
  4,
);
assert.deepEqual(TYPE_BADGE_VARIANTS, {
  rounding: "blue",
  "scale-naming": "purple",
  generator: "cyan",
  conditional: "magenta",
  "type-scale": "blue",
  geometric: "purple",
  linear: "cyan",
  custom: "magenta",
  cosine: "indigo",
  exponential: "orange",
  "built-in": "neutral",
});
assert.equal(typeBadgeVariant("expression"), typeBadgeVariant("custom"));
assert.equal(typeBadgeVariant("tshirt-sizing"), typeBadgeVariant("generator"));
{
  const families = (familyValues?: Record<string, Record<string, number>>) =>
    ({
      kind: "families",
      familyIds: ["blue", "yellow"],
      scaleIndex: 800,
      ...(familyValues && {
        indexModes: { modeSetId: "m", values: { light: 800 }, familyValues },
      }),
    }) as const;
  const recipe = (id: string, base: ReturnType<typeof families>) =>
    ({
      id,
      appearance: { color: base },
      options: [
        {
          id: "emphasis",
          kind: "variant",
          name: "Emphasis",
          options: [
            { id: "strong", name: "Strong" },
            { id: "plain", name: "Plain" },
          ],
        },
      ],
      differences: { strong: { color: families({ yellow: { light: 400 } }) } },
    }) as unknown as StyleRecipe;
  const ruled = recipe("ruled", families());
  assert.deepEqual(
    styleRuleTargets(ruled).map((target) => [target.label, target.preview]),
    [
      ["the base Style", { options: {}, activePropertyId: null }],
      [
        "Emphasis: Strong",
        { options: { emphasis: "strong" }, activePropertyId: "emphasis" },
      ],
    ],
    "Color exceptions are edited on the base Style or the option that owns them.",
  );
  const plain = {
    ...recipe("plain", families()),
    differences: {},
  } as StyleRecipe;
  assert.deepEqual(
    localRuleOwners([], [plain, ruled], (item) => item.id).styles.map(
      (owner) => owner.name,
    ),
    ["ruled"],
    "Only Styles with a color exception appear under Local rules.",
  );
}
console.log(
  "Logic presentation: rule grouping, stable order, shared type colors, interpolation methods and legacy aliases passed.",
);
