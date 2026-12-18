// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import {
  resolveComposition,
  type ResolvedComposition,
} from "../src/features/structures/composition";
import { UNMEASURED_LAYOUT } from "../src/features/structures/resolution";
import { structureLayerPreview } from "../src/features/structures/layers";
import {
  isStructureInstance,
  type StructureInstance,
} from "../src/features/structures/children";
import {
  offeredProperties,
  passedAlongId,
  referenceSettingFromKey,
  referenceSettingKey,
} from "../src/features/structures/passAlong";
import {
  structureCatalog,
  structureOptions,
} from "../src/features/components/settings";
import { rulesAtom } from "../src/features/logic/library";
import { primitiveReferencesAtom } from "../src/features/tokens/primitiveReferenceState";
import type {
  Structure,
  StructuresDocument,
} from "../src/features/structures/model";
import {
  structureChanges,
  structureFields,
} from "../src/features/structures/changes";
import { designSystemDefaults } from "../src/data/defaults";

const TEXT = "4a301dd7-5c2c-4406-b47a-2f04cfe90e43";
const BASE = "308a6950-fb02-4e75-bf54-046a7c5f2fa6";
const REFERENCE = "c664f132-52a1-4f10-8017-7a6a07e3149a";
const DESCRIPTION = "9ff519d3-72b0-4a7e-a3b3-d2bd0737145b";

const shipped = createDefaultSnapshot().structures!.structures;
const store = createStore();
const text = shipped.find((item) => item.conceptId === TEXT)!;
const hasDescription = offeredProperties(text, shipped).find(
  (property) => property.name === "Has description",
)!;
assert.ok(hasDescription?.kind === "boolean");
assert.equal(hasDescription.defaultValue, false);
const key = passedAlongId(REFERENCE, hasDescription.id);

function resolve(
  root: Structure,
  catalog: readonly Structure[],
  booleans: Record<string, boolean> = {},
) {
  const preview = structureLayerPreview(root, {});
  return resolveComposition(
    root,
    catalog,
    store.get(primitiveReferencesAtom),
    store.get(rulesAtom),
    undefined,
    {},
    "m",
    UNMEASURED_LAYOUT,
    {},
    {},
    0,
    {
      [root.conceptId]: {
        ...preview,
        booleans: { ...preview.booleans, ...booleans },
      },
    },
  );
}
const ids = (composition: ResolvedComposition) =>
  composition.children.map((child) =>
    "instance" in child ? child.instance.id : child.element.id,
  );
function placedText(composition: ResolvedComposition): ResolvedComposition {
  for (const child of composition.children) {
    if (!("instance" in child)) continue;
    if (child.instance.id === REFERENCE) return child.composition;
    try {
      return placedText(child.composition);
    } catch {
      // keep searching siblings
    }
  }
  throw new Error("Placed Text is unavailable.");
}

// Text alone hides its description by default and shows it when On.
assert.ok(!ids(resolve(text, shipped)).includes(DESCRIPTION));
assert.ok(
  ids(resolve(text, shipped, { [hasDescription.id]: true })).includes(
    DESCRIPTION,
  ),
);

// Base offers Text's option as its own and resolves the placed Text with it.
const base = shipped.find((item) => item.conceptId === BASE)!;
const offered = offeredProperties(base, shipped);
const passed = offered.find((property) => property.id === key);
assert.equal(passed?.name, "Has description");
assert.ok(!ids(placedText(resolve(base, shipped))).includes(DESCRIPTION));
assert.ok(
  ids(placedText(resolve(base, shipped, { [key]: true }))).includes(
    DESCRIPTION,
  ),
);

// A fixed value wins over the parent's value; renaming keeps the identity.
const withSetting = (settings: StructureInstance["settings"]) => {
  const next = structuredClone(base);
  next.elements = next.elements!.map((child) =>
    "structureId" in child && child.id === REFERENCE
      ? { ...child, settings }
      : child,
  );
  return {
    next,
    catalog: shipped.map((item) => (item.conceptId === BASE ? next : item)),
  };
};
const fixed = withSetting({
  [hasDescription.id]: { mode: "fix", value: true },
});
assert.ok(
  ids(
    placedText(resolve(fixed.next, fixed.catalog, { [key]: false })),
  ).includes(DESCRIPTION),
);
assert.equal(
  offeredProperties(fixed.next, fixed.catalog).some((item) => item.id === key),
  false,
);
const renamed = withSetting({
  [hasDescription.id]: { mode: "include", name: "Description" },
});
assert.equal(
  offeredProperties(renamed.next, renamed.catalog).find(
    (item) => item.id === key,
  )?.name,
  "Description",
);
// An invalid stored value keeps the placed default instead of failing.
const invalid = withSetting({
  [hasDescription.id]: { mode: "fix", value: "not-a-boolean" },
});
assert.ok(
  !ids(placedText(resolve(invalid.next, invalid.catalog))).includes(
    DESCRIPTION,
  ),
);

// Saved references accept valid settings and reject malformed ones.
const reference = {
  id: REFERENCE,
  kind: "structureReference",
  structureId: TEXT,
};
assert.ok(isStructureInstance(reference));
assert.ok(
  isStructureInstance({
    ...reference,
    settings: { p: { mode: "include", optionIds: ["a"] } },
  }),
);
assert.ok(
  isStructureInstance({
    ...reference,
    settings: { p: { mode: "fix", value: true } },
  }),
);
assert.equal(
  isStructureInstance({ ...reference, settings: { p: { mode: "fix" } } }),
  false,
);
assert.equal(
  isStructureInstance({
    ...reference,
    settings: { p: { mode: "include", extra: 1 } },
  }),
  false,
);
assert.equal(isStructureInstance({ ...reference, settings: [] }), false);

// Inspector Picker keys round-trip every setting.
for (const setting of [
  undefined,
  { mode: "include" as const },
  { mode: "fix" as const, value: true },
  { mode: "fix" as const, value: false },
])
  assert.deepEqual(
    referenceSettingFromKey(referenceSettingKey(setting), hasDescription),
    setting,
  );

// Changes and Impact see a settings edit, named by the placed option.
{
  const registry = designSystemDefaults.system.taxonomy;
  const changed = structureChanges(
    { structures: fixed.catalog } as StructuresDocument,
    registry,
    { structures: shipped } as StructuresDocument,
  );
  const field = changed
    .flatMap((item) => item.fields)
    .find((item) => item.key.endsWith(" - Options"));
  assert.equal(field?.before, "Has description: passed along");
  assert.equal(field?.after, "Has description: fixed to On");
  assert.notEqual(
    structureFields(fixed.next).get(`element/${REFERENCE}/settings`),
    structureFields(base).get(`element/${REFERENCE}/settings`),
  );
}

// Components that use Base see the passed-along option.
assert.ok(
  structureCatalog(shipped)(BASE)?.some((property) => property.id === key),
);
assert.ok(
  structureOptions(base, shipped).some((property) => property.id === key),
);
console.log("structure pass-along: ok");
