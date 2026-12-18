// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  APPEARANCE_TABS,
  appearanceTabFor,
  authoringReferencePage,
  COLOR_ROLES_TYPE_ID,
  COMPOSED_STYLES_TYPE_ID,
  defaultStyleRows,
  foundationSamples,
  STYLE_CATEGORY_ID,
  STYLE_TYPE_PAGES,
  stylesInType,
  styleTypeForRecipe,
  TEXT_STYLE_TERM_ID,
} from "../src/features/authoringPages";
import {
  CARD_VISUAL_GRIDS,
  CARD_VISUAL_LIMIT,
  cardVisual,
  iconCardItems,
  opacityCardItems,
  referenceCardItem,
} from "../src/features/authoringCardVisuals";
import type { PrimitiveReference } from "../src/features/tokens/primitiveReferences";
import {
  AUTHORING_CARD_MIN_WIDTH,
  authoringCardGrid,
} from "../src/components/authoringCardGrid";
import {
  DESCRIBED_PAGES,
  PAGE_DESCRIPTION_DEFAULTS,
  isPageDescriptionsDocument,
  withPageDescription,
} from "../src/features/pageDescriptions";
import { createStore } from "jotai";
import { editColorRoleTerm } from "../src/features/styles/colorRoleEdit";
import type { TaxonomyDocument } from "../src/features/taxonomy/model";
import {
  activePageAtom,
  pageViewKeysAtom,
  settlePageAtom,
  sidebarNavigateAtom,
} from "../src/state/view/navigation";
import {
  SECTIONS_SUBPANEL_TABS_STATE_KEY,
  subPanelTabSelectionAtom,
} from "../src/state/view/subPanelTabs";
import { currentSectionIndex } from "../src/views/view-mode/currentSection";
import {
  publishedScales,
  unpublishedFoundationIds,
} from "../src/views/foundation-view/published";
import { scaleSectionSlots } from "../src/views/foundation-view/scaleSectionOrder";
import {
  foundationDetailOpenAtom,
  selectedStyleTypeAtom,
  structureDetailOpenAtom,
  componentDetailOpenAtom,
} from "../src/state/view/authoringPages";

// Leaving a top-level page closes its drill-in page once the next page is on screen
// (settlePageAtom); links into a drill-in still work.
{
  const store = createStore();
  const go = (page: string) => {
    store.set(activePageAtom, page);
    store.set(settlePageAtom);
  };
  go("foundations");
  store.set(foundationDetailOpenAtom, true);
  go("foundations");
  assert.equal(store.get(foundationDetailOpenAtom), true, "same page keeps it");
  go("rules");
  assert.equal(store.get(foundationDetailOpenAtom), false);
  go("structures");
  store.set(structureDetailOpenAtom, true);
  go("modes");
  assert.equal(store.get(structureDetailOpenAtom), false);
  go("components");
  store.set(componentDetailOpenAtom, true);
  go("foundations");
  assert.equal(store.get(componentDetailOpenAtom), false);
  go("styles");
  store.set(selectedStyleTypeAtom, "typography");
  go("home");
  assert.equal(store.get(selectedStyleTypeAtom), null);
  go("registry");
  store.set(foundationDetailOpenAtom, true);
  go("foundations");
  assert.equal(
    store.get(foundationDetailOpenAtom),
    true,
    "deep links open the drill-in",
  );
  assert.equal(store.get(activePageAtom), "foundations");
  store.set(sidebarNavigateAtom, "foundations");
  assert.equal(
    store.get(foundationDetailOpenAtom),
    false,
    "choosing the open page in the sidebar returns to its landing page",
  );
  store.set(foundationDetailOpenAtom, true);
  store.set(sidebarNavigateAtom, "rules");
  store.set(settlePageAtom);
  assert.equal(store.get(activePageAtom), "rules");
  assert.equal(store.get(foundationDetailOpenAtom), false);
}

// The page left on screen while the next one loads keeps its drill-in until the switch settles.
{
  const store = createStore();
  store.set(activePageAtom, "foundations");
  store.set(foundationDetailOpenAtom, true);
  store.set(activePageAtom, "rules");
  assert.equal(
    store.get(foundationDetailOpenAtom),
    true,
    "the leaving page does not snap back to its landing page",
  );
  store.set(settlePageAtom);
  assert.equal(store.get(foundationDetailOpenAtom), false);

  // Returning before the switch settles keeps the page as it was.
  store.set(foundationDetailOpenAtom, true);
  store.set(activePageAtom, "modes");
  store.set(activePageAtom, "foundations");
  store.set(settlePageAtom);
  assert.equal(store.get(foundationDetailOpenAtom), true);

  // Every page passed through closes, not only the last one left.
  store.set(activePageAtom, "structures");
  store.set(structureDetailOpenAtom, true);
  store.set(activePageAtom, "home");
  store.set(settlePageAtom);
  assert.equal(store.get(foundationDetailOpenAtom), false);
  assert.equal(store.get(structureDetailOpenAtom), false);
}

// Opening or closing a drill-in, or switching foundation, changes the page's view key, which
// fades the view like a page change. Every Structures drill-in shares one key, so moving between
// structures inside the editor does not fade it.
{
  const store = createStore();
  const key = (page: string) => store.get(pageViewKeysAtom)[page];
  assert.equal(key("foundations"), "");
  store.set(foundationDetailOpenAtom, true);
  assert.equal(key("foundations"), "colors");
  store.set(subPanelTabSelectionAtom, {
    [SECTIONS_SUBPANEL_TABS_STATE_KEY]: "typography",
  });
  assert.equal(key("foundations"), "typography");
  store.set(structureDetailOpenAtom, true);
  assert.equal(key("structures"), "detail");
  store.set(componentDetailOpenAtom, true);
  assert.equal(key("components"), "detail");
  store.set(selectedStyleTypeAtom, "typography");
  assert.equal(key("styles"), "typography");
  assert.equal(key("home"), undefined);
}

// Landing-page cards: mirror S2's grid (columns = floor(width / (340 + 24)), card width =
// floor((width - 24 * columns) / columns), capped at 460) and check no card drops below 350px.
for (let available = 752; available <= 2400; available++) {
  const grid = authoringCardGrid(available);
  assert.ok(grid.width <= available);
  const columns = Math.floor(grid.width / 364);
  const cardWidth = Math.min(
    460,
    Math.floor((grid.width - 24 * columns) / columns),
  );
  assert.ok(
    cardWidth >= AUTHORING_CARD_MIN_WIDTH,
    `${available}px leaves ${columns} cards at ${cardWidth}px`,
  );
  assert.ok(grid.inlineInset >= 0 && grid.inlineInset <= 24 * 4);
}
assert.ok(authoringCardGrid(751).width < 580, "narrow pages keep one column");
assert.equal(authoringCardGrid(0).width, 0);

// Page descriptions: defaults are valid, edits trim, unchanged edits keep identity.
assert.ok(isPageDescriptionsDocument(PAGE_DESCRIPTION_DEFAULTS));
for (const page of DESCRIBED_PAGES)
  assert.ok(PAGE_DESCRIPTION_DEFAULTS.descriptions[page].length > 0);
const editedDescriptions = withPageDescription(
  PAGE_DESCRIPTION_DEFAULTS,
  "styles",
  "  New styles text  ",
);
assert.equal(editedDescriptions.descriptions.styles, "New styles text");
assert.equal(
  editedDescriptions.descriptions.foundations,
  PAGE_DESCRIPTION_DEFAULTS.descriptions.foundations,
);
assert.equal(
  PAGE_DESCRIPTION_DEFAULTS.descriptions.styles.startsWith("Named"),
  true,
  "the source document is not mutated",
);
assert.equal(
  withPageDescription(editedDescriptions, "styles", "New styles text "),
  editedDescriptions,
);
assert.throws(
  () => withPageDescription(PAGE_DESCRIPTION_DEFAULTS, "tokens" as never, "x"),
  /Unknown page "tokens"/,
);
assert.equal(isPageDescriptionsDocument(null), false);
assert.equal(
  isPageDescriptionsDocument({
    ...PAGE_DESCRIPTION_DEFAULTS,
    schemaVersion: 2,
  }),
  false,
);
assert.equal(
  isPageDescriptionsDocument({
    schemaVersion: 1,
    descriptions: { foundations: "a", structures: "b" },
  }),
  false,
);
assert.equal(
  isPageDescriptionsDocument({
    schemaVersion: 1,
    descriptions: { foundations: "a", structures: "b", styles: 3 },
  }),
  false,
);
assert.equal(
  isPageDescriptionsDocument({
    schemaVersion: 1,
    descriptions: {
      foundations: "a",
      structures: "b",
      styles: "c",
      extra: "d",
    },
  }),
  false,
);

const background = { id: "background", kind: "background" as const };
const icon = { id: "icon", kind: "icon" as const };
const detail = { id: "detail", kind: "color" as const };
const styles = [icon, background, detail];
assert.deepEqual(stylesInType(styles, "backgrounds"), [background]);
assert.equal(stylesInType(styles, "backgrounds")[0], background);
assert.deepEqual(stylesInType(styles, "details"), [detail]);
assert.deepEqual(stylesInType(styles, "missing"), []);
assert.equal(styleTypeForRecipe(icon)?.id, "icons");
assert.deepEqual(
  styles.map((style) => style.id),
  ["icon", "background", "detail"],
);
// Text splits by the Registry "text style" classification: type styles are Elements, color-only text is an Attribute.
const typeStyle = {
  id: "body",
  kind: "text" as const,
  classification: { [STYLE_CATEGORY_ID]: TEXT_STYLE_TERM_ID },
};
const textColor = { id: "neutral", kind: "text" as const, classification: {} };
assert.deepEqual(stylesInType([typeStyle, textColor], "text-elements"), [
  typeStyle,
]);
assert.deepEqual(stylesInType([typeStyle, textColor], "text"), [textColor]);
assert.equal(styleTypeForRecipe(typeStyle)?.id, "text-elements");
assert.equal(styleTypeForRecipe(textColor)?.id, "text");
// Tabs: Color roles first, then Attributes, Elements and Styles; each card belongs to one tab.
assert.deepEqual(
  APPEARANCE_TABS.map((tab) => tab.id),
  [COLOR_ROLES_TYPE_ID, "attributes", "elements", COMPOSED_STYLES_TYPE_ID],
);
assert.deepEqual(
  STYLE_TYPE_PAGES.filter((type) => type.tab === "attributes").map(
    (type) => type.id,
  ),
  ["backgrounds", "borders", "shadows", "text", "icons", "details"],
);
assert.deepEqual(
  STYLE_TYPE_PAGES.filter((type) => type.tab === "elements").map(
    (type) => type.id,
  ),
  ["text-elements"],
);
assert.equal(appearanceTabFor("text-elements"), "elements");
assert.equal(appearanceTabFor("shadows"), "attributes");
assert.equal(appearanceTabFor(COLOR_ROLES_TYPE_ID), COLOR_ROLES_TYPE_ID);
// Color roles holds no style recipes.
assert.equal(STYLE_TYPE_PAGES[0].id, COLOR_ROLES_TYPE_ID);
assert.equal(STYLE_TYPE_PAGES[0].kind, undefined);
assert.deepEqual(stylesInType(styles, COLOR_ROLES_TYPE_ID), []);

function reference(
  id: string,
  sourceId: string,
  extra: Partial<PrimitiveReference> = {},
): PrimitiveReference {
  return {
    id,
    sourceId,
    family: "spacing",
    index: 0,
    nativeId: id,
    name: id,
    value: 8,
    displayValue: "8px",
    hidden: false,
    ...extra,
  };
}
const first = reference("first", "scale-a");
const unavailable = reference("unavailable", "scale-a", {
  error: "Missing input",
});
const references = [
  reference("hidden", "hidden-scale", { hidden: true }),
  first,
  reference("other", "scale-b"),
  unavailable,
  reference("third", "scale-a"),
  reference("fourth", "scale-a"),
];
const originalReferences = [...references];
const samples = foundationSamples(references, "spacing");
assert.deepEqual(
  samples.map((sample) => sample.id),
  ["first", "unavailable", "third"],
);
assert.equal(samples[0], first);
assert.equal(samples[1].error, "Missing input");
assert.deepEqual(references, originalReferences);
assert.deepEqual(foundationSamples(references, "radius"), []);
assert.deepEqual(
  foundationSamples(
    [
      reference("font", "font", {
        family: "typography",
        metricId: "font-family",
        value: "Arial",
      }),
      reference("height", "line-height", {
        family: "typography",
        metricId: "body-lineHeight",
      }),
      reference("size", "type-scale", {
        family: "typography",
        metricId: "font-size",
        value: 16,
      }),
    ],
    "typography",
  ).map((sample) => sample.id),
  ["size"],
);
assert.equal(authoringReferencePage("#design", "concepts"), "styles");
assert.equal(authoringReferencePage("#design", "structures"), "structures");
assert.equal(authoringReferencePage("#foundations"), "foundations");
assert.equal(authoringReferencePage("#components"), "components");

// Every scale value can be requested; the card visual then picks the window.
assert.deepEqual(
  foundationSamples(references, "spacing", Number.POSITIVE_INFINITY).map(
    (sample) => sample.id,
  ),
  ["first", "unavailable", "third", "fourth"],
);

// Card visuals: one rule picks a layout per value kind for Foundations and Styles.
assert.deepEqual(cardVisual([]), { status: "empty" });
assert.deepEqual(cardVisual([referenceCardItem(unavailable)]), {
  status: "unavailable",
  message: "Missing input",
});
const spacing = [2, 4, 6, 8, 12, 16, 24].map((value, position) =>
  referenceCardItem(
    reference(`space-${position}`, "scale-a", {
      index: position - 3,
      value,
      displayValue: `${value}px`,
    }),
  ),
);
const spacingCopy = structuredClone(spacing);
const spacingVisual = cardVisual(spacing);
assert.equal(spacingVisual.status, "ready");
if (spacingVisual.status === "ready") {
  assert.equal(spacingVisual.layout, "squares");
  assert.equal(spacingVisual.items.length, CARD_VISUAL_LIMIT);
  const base = spacingVisual.items.find((item) => item.emphasized);
  assert.equal(base?.id, "space-3");
  assert.equal(base?.ratio, 0.5);
  assert.equal(spacingVisual.items.at(-1)?.ratio, 1);
  assert.equal(spacingVisual.columns, undefined);
  assert.equal("caption" in spacingVisual.items[0], false);
}
assert.deepEqual(spacing, spacingCopy);
const sizeVisual = cardVisual(spacing, { lengthLayout: "bars" });
assert.equal(sizeVisual.status === "ready" && sizeVisual.layout, "bars");
// The window keeps the base value visible when it sits at the end of a long scale.
const tail = Array.from({ length: 10 }, (_, position) =>
  referenceCardItem(
    reference(`tail-${position}`, "scale-a", {
      index: position - 9,
      value: position + 1,
    }),
  ),
);
const tailVisual = cardVisual(tail);
assert.deepEqual(
  tailVisual.status === "ready" && tailVisual.items.map((item) => item.id),
  ["tail-4", "tail-5", "tail-6", "tail-7", "tail-8", "tail-9"],
);
// Mixed kinds keep only the first layout and report unavailable values.
const mixed = cardVisual([
  referenceCardItem(
    reference("red", "colors", { family: "color", value: "#f00" }),
  ),
  referenceCardItem(unavailable),
  referenceCardItem(reference("gap", "scale-a")),
  referenceCardItem(
    reference("blue", "colors", { family: "color", value: "#00f" }),
  ),
]);
assert.equal(mixed.status, "ready");
if (mixed.status === "ready") {
  assert.equal(mixed.layout, "swatches");
  assert.deepEqual(
    mixed.items.map((item) => item.id),
    ["red", "blue"],
  );
  assert.deepEqual(mixed.unavailable, ["Missing input"]);
  assert.equal(mixed.items[0].ratio, undefined);
}
assert.equal(
  (() => {
    const visual = cardVisual(
      [
        referenceCardItem(
          reference("red", "colors", { family: "color", value: "#f00" }),
        ),
      ],
      { lengthLayout: "bars" },
    );
    return visual.status === "ready" && visual.layout;
  })(),
  "swatches",
);
assert.equal(
  referenceCardItem(reference("level", "elevation", { family: "elevation" }))
    .preview.kind,
  "unavailable",
);
const opacityVisual = cardVisual(opacityCardItems([{ id: "o40", value: 0.4 }]));
assert.equal(
  opacityVisual.status === "ready" && opacityVisual.layout,
  "opacity",
);
assert.equal(opacityVisual.status === "ready" && opacityVisual.columns, 1);
assert.deepEqual(
  cardVisual(opacityCardItems([{ id: "o40", value: 0.4 }], ["Bad scale."])),
  { status: "unavailable", message: "Bad scale." },
);
// Colors form a grid of their own, bounded by the layout's limit.
const colors = cardVisual(
  Array.from({ length: 30 }, (_, position) =>
    referenceCardItem(
      reference(`c${position}`, "colors", {
        family: "color",
        value: "#336699",
      }),
    ),
  ),
);
assert.equal(
  colors.status === "ready" && colors.columns,
  CARD_VISUAL_GRIDS.swatches?.columns,
);
assert.equal(
  colors.status === "ready" && colors.items.length,
  CARD_VISUAL_GRIDS.swatches?.limit,
);
// Inline Color roles edit: renames the role's Registry term in place and keeps its ID.
{
  const roles = {
    categories: [{ id: "role", name: "Color role", valueType: "string" }],
    terms: [
      {
        id: "neg",
        categoryId: "role",
        value: "Negative",
        description: "Errors",
      },
      { id: "pos", categoryId: "role", value: "Positive", description: "" },
    ],
  } as unknown as TaxonomyDocument;
  assert.equal(
    editColorRoleTerm(roles, "neg", {
      name: " Negative ",
      description: "Errors",
    }),
    roles,
  );
  const edited = editColorRoleTerm(roles, "neg", {
    name: "Critical",
    description: " Failures ",
  });
  assert.deepEqual(
    edited.terms.find((term) => term.id === "neg"),
    {
      id: "neg",
      categoryId: "role",
      value: "Critical",
      description: "Failures",
    },
  );
  assert.equal(
    edited.terms.find((term) => term.id === "pos"),
    roles.terms[1],
  );
  assert.throws(
    () => editColorRoleTerm(roles, "neg", { name: " ", description: "" }),
    /Enter a name/,
  );
  assert.throws(
    () =>
      editColorRoleTerm(roles, "neg", { name: "positive", description: "" }),
    /already called Positive/,
  );
}
// Icons: a grid of different glyphs, all at the scale's base size.
const iconItems = iconCardItems({
  values: [
    { index: -1, value: 16 },
    { index: 0, value: 20 },
  ],
});
assert.equal(iconItems.length, CARD_VISUAL_GRIDS.icons?.limit);
assert.ok(
  iconItems.every(
    (item) => item.preview.kind === "icon-size" && item.preview.value === 20,
  ),
);
const iconVisual = cardVisual(iconItems);
assert.equal(iconVisual.status === "ready" && iconVisual.layout, "icons");
assert.equal(iconVisual.status === "ready" && iconVisual.columns, 5);
assert.equal(iconVisual.status === "ready" && iconVisual.items.length, 15);
assert.equal(iconCardItems({ values: [{ index: 0, value: 20 }] }, 4).length, 4);
assert.deepEqual(iconCardItems({ values: [] }), []);
assert.deepEqual(iconCardItems(undefined), []);

// Style cards draw each style's default look in the current mode.
const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  recipeId: "recipe",
  modeKey: "light",
  optionIds: ["default"],
  property: "color",
  familyId: "blue",
  ...extra,
});
const styleRows = [
  row("default"),
  row("dark", { modeKey: "dark" }),
  row("hover", { optionIds: ["hover"] }),
  row("output", { outputId: "print" }),
  row("other-family", { familyId: "red" }),
  row("width", { property: "borderWidth", familyId: undefined }),
  row("other-recipe", { recipeId: "other" }),
];
assert.deepEqual(
  defaultStyleRows(
    styleRows,
    {
      id: "recipe",
      options: [{ kind: "variant", defaultOptionId: "default" }],
    },
    "light",
  ).map((entry) => entry.id),
  ["default", "width"],
);

assert.equal(
  currentSectionIndex([0, 300, 900], 48, false),
  0,
  "Top of the page",
);
assert.equal(
  currentSectionIndex([-400, 20, 600], 48, false),
  1,
  "A section at the reading line is current",
);
assert.equal(
  currentSectionIndex([-900, -500, 600], 48, true),
  2,
  "The bottom of the page marks the last section",
);
assert.equal(currentSectionIndex([], 48, false), -1);

// View mode documents published scales only; publishing a scale brings it back.
{
  const entries: { scale: { id: string; hideFromPublishing?: boolean } }[] = [
    { scale: { id: "base" } },
    { scale: { id: "accessory", hideFromPublishing: true } },
    { scale: { id: "affixed", hideFromPublishing: false } },
  ];
  assert.deepEqual(
    publishedScales(entries).map((entry) => entry.scale.id),
    ["base", "affixed"],
  );
  entries[1].scale.hideFromPublishing = false;
  assert.deepEqual(
    publishedScales(entries).map((entry) => entry.scale.id),
    ["base", "accessory", "affixed"],
  );
  assert.deepEqual(
    [...unpublishedFoundationIds({ typography: {}, elevation: {} })],
    [],
  );
  assert.deepEqual(
    [
      ...unpublishedFoundationIds({
        typography: { hideFromPublishing: true },
        elevation: { hideFromPublishing: false },
      }),
    ],
    ["typography"],
  );
}

// Each scale's "How it works" sits directly before that scale; one scale keeps its page id.
{
  const slot = ({ kind, id }: { kind: string; id: string }) => `${kind}:${id}`;
  assert.deepEqual(
    scaleSectionSlots([
      { id: "workflow", hasHow: true },
      { id: "ui", hasHow: false },
      { id: "global", hasHow: true },
    ]).map(slot),
    [
      "how:how-workflow",
      "scale:scale-workflow",
      "scale:scale-ui",
      "how:how-global",
      "scale:scale-global",
    ],
  );
  const single = scaleSectionSlots([{ id: "global", hasHow: true }], "scale");
  assert.deepEqual(single.map(slot), ["how:how-global", "scale:scale"]);
  assert.ok(single.every((entry) => !entry.named));
}

console.log(
  "Authoring-page filtering, bounded samples and reference destinations passed.",
);
