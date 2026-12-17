// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  applyBehaviorStateToDraw,
  applyTransition,
  behaviorHasVisualSync,
  evaluateFacets,
  initialBehaviorState,
} from "../app/utils/behaviorSim.ts";
import {
  constraintsFor,
  defaultDraw,
  effectiveOptions,
  isAllowed,
  nonVisualOptions,
  optionControls,
  optionLabel,
  repair,
  sceneRequest,
  sizesOf,
  undrawnRows,
} from "../app/utils/componentOptions.ts";
import { bindingGrids, colorCellSlots } from "../app/utils/bindingGrid.ts";
import {
  componentFacts,
  componentSections,
  isSinglePartDuplicateA11y,
  packageEntries,
  packageNames,
  partitionGuidelines,
} from "../app/utils/componentSummary.ts";
import { baselineDrawForDiff, diffSpecRows } from "../app/utils/specDiff.ts";
import {
  groupSpecRowsByPart,
  mergeSymmetricSpecRows,
} from "../app/utils/specTokens.ts";

const components = JSON.parse(
  readFileSync("generated/components.json", "utf8"),
);
const tokens = JSON.parse(readFileSync("generated/tokens.json", "utf8"));
const deprecatedTokens = JSON.parse(
  readFileSync("generated/tokens-deprecated.json", "utf8"),
);
const allTokens = [...tokens, ...deprecatedTokens];
const usage = JSON.parse(readFileSync("generated/usage.json", "utf8"));
const byName = new Map(components.map((c) => [c.name, c]));
const button = byName.get("button");

test("enums become choices and booleans become yes or no", () => {
  const controls = optionControls(button);
  assert.deepEqual(controls.find((c) => c.key === "variant").values, [
    "accent",
    "negative",
    "primary",
    "secondary",
  ]);
  assert.deepEqual(controls.find((c) => c.key === "isPending").values, [
    false,
    true,
  ]);
  assert.equal(
    controls.some((c) => c.key === "size" || c.key === "isDisabled"),
    false,
  );
  assert.equal(optionLabel("isLabelHidden"), "Label hidden");
});

test("outline is disabled for variants the constraint excludes", () => {
  const draw = { ...defaultDraw(button), options: { variant: "accent" } };
  assert.equal(isAllowed(button, draw, "style", "outline"), false);
  assert.equal(
    isAllowed(
      button,
      { ...draw, options: { variant: "secondary" } },
      "style",
      "outline",
    ),
    true,
  );
  assert.deepEqual(
    repair(button, {
      ...draw,
      options: { variant: "accent", style: "outline" },
    }).options,
    { variant: "accent" },
  );
});

test("object-shaped require constraints flag missing required options", () => {
  const hiddenLabel = effectiveOptions(button, {
    ...defaultDraw(button),
    options: { isLabelHidden: true },
  });
  const rule = constraintsFor(button, hiddenLabel).find(
    (entry) => entry.rule.require && "icon" in entry.rule.require,
  );
  assert.ok(rule);
  assert.equal(rule.broken, true);
  assert.equal(
    isAllowed(button, defaultDraw(button), "isLabelHidden", true),
    false,
  );

  const withIcon = { ...hiddenLabel, icon: true };
  const satisfied = constraintsFor(button, withIcon).find(
    (entry) => entry.rule.require && "icon" in entry.rule.require,
  );
  assert.equal(satisfied?.broken, false);
});

test("disabled is an option and the other states go to the engine", () => {
  assert.equal(
    sceneRequest(button, { ...defaultDraw(button), state: "disabled" }, "light")
      .options.isDisabled,
    true,
  );
  assert.deepEqual(
    sceneRequest(button, { ...defaultDraw(button), state: "hover" }, "light")
      .states,
    ["hover"],
  );
});

test("a component without a recipe gets no size or option controls", () => {
  const card = byName.get("card");
  assert.equal(card.hasVisual, false);
  assert.deepEqual(sizesOf(card), []);
  assert.deepEqual(optionControls(card), []);
});

test("sizes come from the recipe in scale order", () => {
  assert.deepEqual(sizesOf(button), ["s", "m", "l", "xl"]);
  assert.equal(defaultDraw(button).size, "m");
});

test("notVisual options are excluded from optionControls and effectiveOptions", () => {
  const tooltip = byName.get("tooltip");
  assert.ok(tooltip.notVisual.includes("isOpen"));
  assert.equal(
    optionControls(tooltip).some((c) => tooltip.notVisual.includes(c.key)),
    false,
  );
  const effective = effectiveOptions(tooltip, {
    ...defaultDraw(tooltip),
    options: { isOpen: true },
  });
  for (const key of tooltip.notVisual)
    assert.equal(
      key in effective,
      false,
      `tooltip effectiveOptions leaked ${key}`,
    );
  assert.ok(nonVisualOptions(tooltip).some(([key]) => key === "isOpen"));
});

test("contextual-help maps variant to top-level icon without options.icon", () => {
  const help = byName.get("contextual-help");
  const infoReq = sceneRequest(help, defaultDraw(help), "light");
  assert.deepEqual(infoReq.icon, { set: "workflow", name: "Info" });
  assert.equal("icon" in infoReq.options, false);

  const helpReq = sceneRequest(
    help,
    { ...defaultDraw(help), options: { variant: "help" } },
    "light",
  );
  assert.deepEqual(helpReq.icon, { set: "workflow", name: "Help" });
  assert.equal("icon" in helpReq.options, false);
});

test("action-group and calendar include their fixture slots and months in sceneRequest", () => {
  const actionGroup = byName.get("action-group");
  const groupReq = sceneRequest(actionGroup, defaultDraw(actionGroup), "light");
  assert.equal(groupReq.slots?.default?.length, 3);
  assert.equal(groupReq.slots.default[0].component, "action-button");

  const calendar = byName.get("calendar");
  const calReq = sceneRequest(calendar, defaultDraw(calendar), "light");
  assert.equal(Array.isArray(calReq.options.months), true);
  assert.equal(calReq.options.months[0].title, "February 2026");
  assert.equal(calReq.options.weekdays.length, 7);
});

test("numeric value options expose presets and default to fixture values", () => {
  const meter = byName.get("meter");
  const valueControl = optionControls(meter).find((c) => c.key === "value");
  assert.deepEqual(valueControl?.values, [0, 25, 60, 100]);
  assert.equal(
    sceneRequest(meter, defaultDraw(meter), "light").options.value,
    60,
  );
  assert.equal(
    sceneRequest(
      meter,
      { ...defaultDraw(meter), options: { value: 25 } },
      "light",
    ).options.value,
    25,
  );
});

test("undrawnRows resolves dark mode colors and mobile scale dimensions", () => {
  const lightDesktop = undrawnRows("card", usage, tokens, "light", "desktop");
  const darkDesktop = undrawnRows("card", usage, tokens, "dark", "desktop");
  assert.ok(lightDesktop.length > 0);
  const colorIdx = lightDesktop.findIndex(
    (row, i) => row.swatch && row.value !== darkDesktop[i].value,
  );
  assert.ok(
    colorIdx >= 0,
    "expected at least one color token on card to differ between light and dark mode",
  );

  const desktopTable = undrawnRows("table", usage, tokens, "light", "desktop");
  const mobileTable = undrawnRows("table", usage, tokens, "light", "mobile");
  assert.ok(
    desktopTable.some((row) => row.hasScale),
    "expected table to have scale-dependent tokens",
  );
  const scaleIdx = desktopTable.findIndex(
    (row, i) => row.hasScale && row.value !== mobileTable[i].value,
  );
  assert.ok(
    scaleIdx >= 0,
    "expected at least one dimension token on table to differ between desktop and mobile scale",
  );
});

test("select-box-group is live and undrawn while newly drawn date-field and tree-view carry fixtures", () => {
  const selectBoxGroup = byName.get("select-box-group");
  assert.equal(selectBoxGroup.hasVisual, false);
  assert.equal(selectBoxGroup.lifecycle, undefined);
  assert.deepEqual(sizesOf(selectBoxGroup), []);

  const dateField = byName.get("date-field");
  assert.equal(dateField.hasVisual, true);
  const dateReq = sceneRequest(dateField, defaultDraw(dateField), "light");
  assert.equal(Array.isArray(dateReq.options.segments), true);
  assert.equal(dateReq.options.segments.length, 5);

  const treeView = byName.get("tree-view");
  assert.equal(treeView.hasVisual, true);
  const treeReq = sceneRequest(treeView, defaultDraw(treeView), "light");
  assert.equal(Array.isArray(treeReq.options.items), true);
  assert.equal(treeReq.options.selectionMode, "multiple");
});

const behaviors = JSON.parse(readFileSync("generated/behaviors.json", "utf8"));

test("behavior simulator evaluates checkbox facets, transitions, and disabled guards", () => {
  const checkbox = behaviors.checkbox;
  const start = initialBehaviorState(checkbox);
  assert.equal(start.isSelected, false);
  assert.equal(evaluateFacets(checkbox, start).checked, "unchecked");

  const activate = checkbox.transitions[0];
  const toggled = applyTransition(checkbox, start, activate);
  assert.equal(toggled.allowed, true);
  assert.equal(toggled.nextState.isSelected, true);
  assert.equal(toggled.emitted, "change");
  assert.equal(evaluateFacets(checkbox, toggled.nextState).checked, "checked");

  const disabled = { ...start, isDisabled: true };
  const blocked = applyTransition(checkbox, disabled, activate);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.nextState.isSelected, false);

  const checkboxComp = byName.get("checkbox");
  assert.equal(behaviorHasVisualSync(checkboxComp, checkbox), true);
  const synced = applyBehaviorStateToDraw(
    checkboxComp,
    defaultDraw(checkboxComp),
    toggled.nextState,
  );
  assert.equal(synced.draw.options.isSelected, true);
  assert.ok(synced.appliedKeys.includes("isSelected"));

  const disabledSync = applyBehaviorStateToDraw(
    checkboxComp,
    synced.draw,
    disabled,
  );
  assert.equal(
    effectiveOptions(checkboxComp, disabledSync.draw).isDisabled,
    true,
  );

  const buttonDisabled = applyBehaviorStateToDraw(button, defaultDraw(button), {
    isDisabled: true,
    isPending: true,
  });
  assert.equal(buttonDisabled.draw.state, "disabled");
  assert.equal(buttonDisabled.draw.options.isPending, true);
});

test("specDiff identifies changed, added, and removed token rows against default baseline", () => {
  const hoverDraw = { ...defaultDraw(button), state: "hover" };
  const baseline = baselineDrawForDiff(button, hoverDraw);
  assert.ok(baseline);
  assert.equal(baseline.label, "Default state");
  assert.equal(baseline.draw.state, "default");
  assert.equal(baselineDrawForDiff(button, defaultDraw(button)), null);

  const defaultRows = [
    {
      part: "container",
      prop: "background",
      token: "accent-background-color-default",
      value: "#3b63fb",
      swatch: "#3b63fb",
    },
    {
      part: "container",
      prop: "height",
      token: "base-height-medium",
      value: "32px",
    },
    {
      part: "container",
      prop: "border",
      token: "gray-300",
      value: "#dadada",
      swatch: "#dadada",
    },
  ];
  const hoverRows = [
    {
      part: "container",
      prop: "background",
      token: "accent-background-color-hover",
      value: "#274dea",
      swatch: "#274dea",
    },
    {
      part: "container",
      prop: "height",
      token: "base-height-medium",
      value: "32px",
    },
    {
      part: "focus-ring",
      prop: "outline",
      token: "focus-indicator-color",
      value: "#3b63fb",
      swatch: "#3b63fb",
    },
  ];
  const diff = diffSpecRows(hoverRows, defaultRows);
  assert.equal(diff.changedCount, 1);
  assert.equal(diff.addedCount, 1);
  assert.equal(diff.removed.length, 1);
  assert.equal(diff.removed[0].prop, "border");
  assert.equal(diff.rows[0].diff, "changed");
  assert.equal(diff.rows[0].previousToken, "accent-background-color-default");
  assert.equal(diff.rows[1].diff, "same");
  assert.equal(diff.rows[2].diff, "added");
});

test("componentFacts, packageEntries, partitionGuidelines, and componentSections summarize Button and sparse components", () => {
  assert.deepEqual(componentFacts(button), [
    { id: "variants", label: "4 variants", section: "options" },
    { id: "sizes", label: "4 sizes", section: "options" },
    { id: "states", label: "5 states", section: "drawing" },
    { id: "parts", label: "5 parts", section: "drawing" },
    { id: "role", label: "role button", section: "accessibility" },
  ]);
  assert.deepEqual(packageNames(button), [
    "React Spectrum S2",
    "Spectrum Web Components",
  ]);
  assert.deepEqual(
    packageEntries(button).map((entry) => [entry.shortLabel, entry.importPath]),
    [
      ["RS2", "@react-spectrum/s2"],
      ["SWC", "@adobe/spectrum-wc/components/button"],
    ],
  );
  const partitioned = partitionGuidelines(button.guidelines);
  assert.equal(partitioned.accessibility.length, 3);
  assert.equal(partitioned.rules.length, 2);
  assert.equal(partitioned.topics.length, 17);
  assert.equal(partitioned.generalCount, 19);
  assert.equal(isSinglePartDuplicateA11y(button, behaviors.button), true);
  assert.equal(
    isSinglePartDuplicateA11y(byName.get("combo-box"), behaviors["combo-box"]),
    false,
  );

  assert.deepEqual(componentSections(button, behaviors.button, 12), [
    { id: "drawing", label: "Tokens", count: 12 },
    { id: "options", label: "Options", count: 9 },
    { id: "accessibility", label: "Accessibility" },
    { id: "guidelines", label: "Guidelines", count: 19 },
  ]);

  const body = byName.get("body");
  const bodySections = componentSections(body, behaviors.body);
  assert.equal(
    bodySections.some((sec) => sec.id === "accessibility"),
    false,
  );

  const card = byName.get("card");
  const cardSections = componentSections(card, behaviors.card);
  assert.equal(cardSections[0].label, "Tokens");
});

test("mergeSymmetricSpecRows combines paired padding and size rows and groupSpecRowsByPart follows anatomy order", () => {
  const merged = mergeSymmetricSpecRows([
    {
      part: "label",
      prop: "fontSize",
      context: "Label",
      token: "font-size-100",
      value: "14px",
      diff: "same",
    },
    {
      part: "container",
      prop: "paddingInlineStart",
      context: "Spacing (start/end edges)",
      token: "base-padding-horizontal-medium",
      value: "12px",
      diff: "same",
    },
    {
      part: "container",
      prop: "paddingInlineEnd",
      context: "Spacing (start/end edges)",
      token: "base-padding-horizontal-medium",
      value: "12px",
      diff: "same",
    },
    {
      part: "icon",
      prop: "width",
      context: "Icon",
      token: "workflow-icon-medium",
      value: "18px",
      diff: "same",
    },
    {
      part: "icon",
      prop: "height",
      context: "Icon",
      token: "workflow-icon-medium",
      value: "18px",
      diff: "same",
    },
  ]);
  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((row) => [row.part, row.prop, row.token]),
    [
      ["label", "fontSize", "font-size-100"],
      ["container", "paddingInline", "base-padding-horizontal-medium"],
      ["icon", "size", "workflow-icon-medium"],
    ],
  );
  const grouped = groupSpecRowsByPart(merged, ["container", "icon", "label"]);
  assert.deepEqual(
    grouped.map((g) => [g.part, g.rows.length]),
    [
      ["container", 1],
      ["icon", 1],
      ["label", 1],
    ],
  );
});

test("bindingGrids groups Button into 14x5 color rows and 9x4 desktop sizes", () => {
  const grids = bindingGrids(button, usage, allTokens, "light", "desktop");
  assert.equal(grids.total, 171);
  assert.ok(grids.colors);
  assert.equal(grids.colors.rows.length, 14);
  assert.deepEqual(
    grids.colors.columns.map((col) => col.id),
    ["default", "hover", "down", "keyboard-focus", "disabled"],
  );
  for (const role of ["Background", "Border", "Label", "Icon"]) {
    assert.ok(
      grids.colors.roles.includes(role),
      `Button color grid includes ${role}`,
    );
  }
  assert.ok(grids.colors.rows.some((row) => row.label === "Accent, fill"));
  assert.ok(
    grids.colors.rows.some((row) => row.label === "Primary, outline, white"),
  );

  assert.ok(grids.sizes);
  assert.deepEqual(grids.sizes.columns, ["s", "m", "l", "xl"]);
  assert.equal(grids.sizes.rows.length, 9);
  const minHeight = grids.sizes.rows.find(
    (row) => row.label === "Minimum height",
  );
  assert.ok(minHeight);
  assert.deepEqual(
    grids.sizes.columns.map((sz) => minHeight.cells[sz]?.value),
    ["24px", "32px", "40px", "48px"],
  );
  assert.ok(grids.covered > 120);
});

test("colorCellSlots aligns swatches to roles order with null placeholders for missing roles", () => {
  const grids = bindingGrids(button, usage, allTokens, "light", "desktop");
  const { roles, rows, columns } = grids.colors;
  const fillRow = rows.find((row) => row.label === "Accent, fill");
  assert.ok(fillRow);
  const slots = colorCellSlots(roles, fillRow.cells[columns[0].id]);
  assert.equal(slots.length, roles.length);
  for (let i = 0; i < roles.length; i++) {
    if (slots[i] !== null) assert.equal(slots[i].role, roles[i]);
  }
  // Accent, fill has no Border token in default state, so Border slot is null rather than shifting later roles left.
  const borderIdx = roles.indexOf("Border");
  assert.ok(borderIdx >= 0);
  assert.equal(slots[borderIdx], null);
  assert.deepEqual(
    colorCellSlots(roles, undefined),
    roles.map(() => null),
  );
});

test("bindingGrids sweep succeeds for every component with bindings and validates token names", (t) => {
  const tokenNames = new Set(allTokens.map((entry) => entry.name));
  let withColors = 0;
  let withSizes = 0;
  let withNeither = 0;
  let totalWithBindings = 0;

  for (const comp of components) {
    const lightDesktop = bindingGrids(
      comp,
      usage,
      allTokens,
      "light",
      "desktop",
    );
    const darkMobile = bindingGrids(comp, usage, allTokens, "dark", "mobile");
    assert.equal(lightDesktop.total, darkMobile.total);
    if (lightDesktop.total === 0) continue;

    if (!comp.lifecycle?.deprecatedIn) {
      totalWithBindings++;
      if (lightDesktop.colors) withColors++;
      if (lightDesktop.sizes) withSizes++;
      if (!lightDesktop.colors && !lightDesktop.sizes) withNeither++;
    }

    for (const grid of [lightDesktop, darkMobile]) {
      if (grid.colors) {
        for (const row of grid.colors.rows) {
          for (const cellTokens of Object.values(row.cells)) {
            for (const entry of cellTokens) {
              assert.ok(
                tokenNames.has(entry.token),
                `${comp.name}: color grid token ${entry.token} exists`,
              );
            }
          }
        }
      }
      if (grid.sizes) {
        for (const row of grid.sizes.rows) {
          for (const entry of Object.values(row.cells)) {
            assert.ok(
              tokenNames.has(entry.token),
              `${comp.name}: size grid token ${entry.token} exists`,
            );
          }
        }
      }
    }
  }

  t.diagnostic(
    `live components with bindings: ${totalWithBindings} (colors=${withColors}, sizes=${withSizes}, neither=${withNeither})`,
  );
  assert.ok(totalWithBindings > 0);
});
