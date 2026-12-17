// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import {
  defaultDraw,
  sceneRequest,
  sizesOf,
} from "../app/utils/componentOptions.ts";
import { labelCollisions, sceneToPlan } from "../app/utils/plan.ts";

const require = createRequire(import.meta.url);
const { Engine } = require("@adobe/design-data-visual");
const components = JSON.parse(
  readFileSync("generated/components.json", "utf8"),
);
const compiledComponents = Object.keys(
  JSON.parse(readFileSync("../../sdk/wasm-visual/catalog.json", "utf8"))
    .compiled ?? {},
).sort();
const byName = new Map(components.map((c) => [c.name, c]));

function resolveVariantPath(req) {
  const rel = `${req.component}/${req.size}-${req.colorScheme}-${req.scale}.json`;
  return require.resolve(`@adobe/design-data-visual/variants/${rel}`);
}

function scene(component, draw, colorScheme = "light") {
  const req = sceneRequest(component, draw, colorScheme);
  const variant = readFileSync(resolveVariantPath(req), "utf8");
  const engine = new Engine(variant);
  const payload = {
    component: req.component,
    size: req.size,
    states: req.states,
    options: req.options,
    mode: { colorScheme: req.colorScheme, scale: req.scale },
    label: req.label,
    ...(req.slots !== undefined ? { slots: req.slots } : {}),
    ...(req.icon !== undefined ? { icon: req.icon } : {}),
    ...(req.width !== undefined ? { width: req.width } : {}),
  };
  try {
    return JSON.parse(engine.scene(JSON.stringify(payload)));
  } finally {
    engine.free();
  }
}

const textNodes = (s) =>
  (s.nodes ?? []).filter(
    (n) => n.kind === "text" && typeof n.part === "string",
  );

const sweepSizesOf = (component) => {
  const keys = sizesOf(component);
  return [
    ...new Set([
      keys[0],
      keys[Math.floor((keys.length - 1) / 2)],
      keys[keys.length - 1],
    ]),
  ];
};

const drawn = components.filter((c) => c.hasVisual);

test("every compiled recipe appears in the live component index", () => {
  assert.deepEqual(
    drawn.map((component) => component.name).sort(),
    compiledComponents,
  );
});

for (const component of drawn) {
  test(`${component.name} draws cleanly across sizes, modes, and widths`, () => {
    const base = defaultDraw(component);
    const anatomy = component.anatomy.map((a) => a.name);
    const cases = [
      ...sweepSizesOf(component).map((size) => ({
        draw: { ...base, size },
        colorScheme: "light",
      })),
      { draw: base, colorScheme: "dark" },
      { draw: { ...base, scale: "mobile" }, colorScheme: "light" },
      { draw: { ...base, scale: "mobile" }, colorScheme: "dark" },
    ];
    for (const { draw, colorScheme } of cases) {
      const tag = `${component.name} ${draw.size} ${colorScheme} ${draw.scale}`;
      const s = scene(component, draw, colorScheme);
      const unexpected = (s.diagnostics ?? []).map(String);
      assert.deepEqual(unexpected, [], tag);
      assert.ok(
        s.width > 0 && s.height > 0,
        `${tag}: non-positive scene size ${s.width}x${s.height}`,
      );
      const emptyContainer = (s.nodes ?? []).find(
        (n) => n.part === "container" && (n.width <= 0 || n.height <= 0),
      );
      assert.equal(emptyContainer, undefined, `${tag}: empty container node`);
      // An empty label beside an icon still reserves the icon-to-label gap, so the icon draws off
      // center. Blank calendar cells have no icon and stay allowed.
      const parts = new Set((s.nodes ?? []).map((n) => n.part));
      const emptyLabels = textNodes(s)
        .filter(
          (n) =>
            n.part.endsWith(".label") &&
            n.text === "" &&
            parts.has(n.part.replace(/\.label$/, ".icon")),
        )
        .map((n) => n.part);
      assert.deepEqual(
        emptyLabels,
        [],
        `${tag}: slot fills need their own label text`,
      );

      for (const frameWidth of [900, 340]) {
        const plan = sceneToPlan(s, {
          frameWidth,
          unit: 8,
          fontSize: 12,
          anatomy,
        });
        const dims = plan.marks.filter((m) => m.kind !== "balloon").length;
        const measured = (s.measurements ?? []).length;
        assert.ok(
          measured === 0 || dims > 0,
          `${tag} (${frameWidth}px): no marks for ${measured} measurements`,
        );
        assert.deepEqual(
          labelCollisions(plan).map(([a, b]) => `${a.text} × ${b.text}`),
          [],
          `${tag} (${frameWidth}px)`,
        );
        for (const label of plan.labels) {
          assert.ok(
            label.x >= 0 &&
              label.y >= 0 &&
              label.x + label.w <= plan.width &&
              label.y + label.h <= plan.height,
            `${tag} (${frameWidth}px): ${label.text} outside the frame`,
          );
        }
      }
    }
  });
}

test("button M carries the values Blueprint shows", () => {
  const button = byName.get("button");
  const plan = sceneToPlan(
    scene(button, { ...defaultDraw(button), size: "m" }),
    {
      frameWidth: 900,
      unit: 8,
      fontSize: 12,
      anatomy: button.anatomy.map((a) => a.name),
    },
  );
  const labels = plan.marks
    .filter((m) => m.kind === "dim")
    .map((m) => `${m.token}=${m.label}`);
  assert.ok(labels.includes("base-height-medium=32"), labels.join(", "));
  assert.ok(
    labels.includes("base-padding-horizontal-medium=12"),
    labels.join(", "),
  );
  assert.ok(labels.includes("base-gap-medium=6"), labels.join(", "));
});

test("the collision check catches two labels in one place", () => {
  const button = byName.get("button");
  const plan = sceneToPlan(
    scene(button, { ...defaultDraw(button), size: "m" }),
    { frameWidth: 900, unit: 8, fontSize: 12, anatomy: ["container"] },
  );
  const forced = {
    ...plan,
    labels: [...plan.labels, { ...plan.labels[0], text: "seeded" }],
  };
  assert.equal(labelCollisions(forced).length >= 1, true);
});

test("square and tall blueprints stay within the height cap on desktop", () => {
  for (const name of [
    "color-area",
    "standard-panel",
    "select-box",
    "tree-view",
  ]) {
    const c = byName.get(name);
    const plan = sceneToPlan(scene(c, defaultDraw(c)), {
      frameWidth: 960,
      unit: 8,
      fontSize: 12,
      anatomy: c.anatomy.map((a) => a.name),
    });
    assert.ok(
      plan.height <= 460,
      `${name} rendered ${plan.width}x${plan.height} at ${plan.scale}x`,
    );
  }
});

test("invisible containers render as guides and visible shapes take primary weight", () => {
  const rolesOf = (name, patch = {}) => {
    const c = byName.get(name);
    const base = defaultDraw(c);
    const draw = {
      ...base,
      ...(patch.state ? { state: patch.state } : {}),
      options: { ...base.options, ...(patch.options ?? {}) },
    };
    const plan = sceneToPlan(scene(c, draw), {
      frameWidth: 900,
      unit: 8,
      fontSize: 12,
      anatomy: c.anatomy.map((a) => a.name),
    });
    return {
      plan,
      byPart: new Map(plan.outlines.map((o) => [o.part, o.role])),
    };
  };

  // Invisible outer container wraps visible controls.
  const checkbox = rolesOf("checkbox");
  assert.equal(checkbox.byPart.get("container"), "guide");
  assert.equal(checkbox.byPart.get("box"), "primary");
  assert.equal(checkbox.byPart.get("label"), "content");

  const sw = rolesOf("switch");
  assert.equal(sw.byPart.get("container"), "guide");
  assert.equal(sw.byPart.get("track"), "primary");
  assert.equal(sw.byPart.get("handle"), "detail");

  // Peer slotted controls inside an invisible wrapper share primary weight.
  const actionGroup = rolesOf("action-group");
  assert.equal(actionGroup.byPart.get("container"), "guide");
  assert.equal(actionGroup.byPart.get("action-buttons"), "guide");
  assert.equal(actionGroup.byPart.get("action-buttons-1"), "primary");
  assert.equal(actionGroup.byPart.get("action-buttons-2"), "primary");
  assert.equal(actionGroup.byPart.get("action-buttons-3"), "primary");

  // Visible outer container stays primary while invisible nested layout wrappers recede to guides.
  const dialog = rolesOf("alert-dialog");
  assert.equal(dialog.byPart.get("container"), "primary");
  assert.equal(dialog.byPart.get("header"), "guide");
  assert.equal(dialog.byPart.get("footer"), "guide");
  assert.equal(dialog.byPart.get("button-group"), "guide");
  assert.equal(dialog.byPart.get("button-group-1"), "detail");

  // Transparent fill (quiet action-button) is a guide; black rgb(0, 0, 0) border (swatch) stays solid.
  const quietAction = rolesOf("action-button", { options: { isQuiet: true } });
  assert.equal(quietAction.byPart.get("container"), "guide");

  const swatch = rolesOf("swatch");
  assert.equal(swatch.byPart.get("container"), "guide");
  assert.equal(swatch.byPart.get("opacity-checkerboard"), "primary");
  assert.equal(swatch.byPart.get("container.border"), "detail");

  // Zero-paint components keep their container as a guide and focus rings as focus.
  const heading = rolesOf("heading");
  assert.equal(heading.byPart.get("container"), "guide");
  assert.equal(heading.byPart.get("text"), "content");

  // Recursive composites and multi-divider shells keep peer painted parts at uniform weight.
  const tree = rolesOf("tree-view");
  assert.equal(tree.byPart.get("container"), "guide");
  assert.equal(tree.byPart.get("row-1.checkbox.box"), "detail");
  assert.equal(tree.byPart.get("row-1.row-level-1-1.checkbox.box"), "detail");

  const accordion = rolesOf("accordion");
  assert.equal(accordion.byPart.get("container"), "guide");
  assert.equal(accordion.byPart.get("container-divider"), "detail");
  assert.equal(accordion.byPart.get("divider"), "detail");

  const focusedButton = rolesOf("button", { state: "keyboard-focus" });
  assert.equal(focusedButton.byPart.get("container"), "primary");
  assert.equal(focusedButton.byPart.get("focus-indicator"), "focus");

  // Guides paint before solid shapes and focus rings paint last.
  const colorHandle = rolesOf("color-handle");
  const order = colorHandle.plan.outlines.map((o) => o.role);
  assert.ok(
    order.lastIndexOf("guide") < order.indexOf("primary"),
    order.join(", "),
  );
  assert.equal(focusedButton.plan.outlines.at(-1)?.role, "focus");
});
