// Copyright 2026 Adobe. All rights reserved.

import { readFileSync, readdirSync } from "node:fs";
import test from "ava";
import { Dataset } from "../pkg/node/design_data_wasm.js";

const request = (options = {}, mode = {}) => ({
  component: "studio-button",
  size: "m",
  states: [],
  options,
  mode: { colorScheme: "light", scale: "desktop", ...mode },
});

function source() {
  return {
    tokens: [
      { uuid: "height", name: { property: "height" }, value: 32 },
      { uuid: "compact-height", name: { property: "height" }, value: 20 },
      {
        uuid: "light-fill",
        conceptId: "fill",
        name: { property: "color", colorScheme: "light" },
        value: "#123456",
      },
      {
        uuid: "dark-fill",
        conceptId: "fill",
        name: { property: "color", colorScheme: "dark" },
        value: "#abcdef",
      },
    ],
    modeSets: [
      { name: "colorScheme", modes: ["light", "dark"], default: "light" },
    ],
    components: [
      {
        name: "studio-button",
        options: { compact: { type: "boolean", default: true } },
      },
    ],
    relationships: [
      {
        uuid: "button-height",
        scope: {
          component: "studio-button",
          part: "container",
          property: "height",
        },
        $ref: "height",
      },
      {
        uuid: "button-compact-height",
        scope: {
          component: "studio-button",
          part: "container",
          property: "height",
          options: { compact: true },
        },
        $ref: "compact-height",
      },
      {
        uuid: "button-fill",
        scope: {
          component: "studio-button",
          part: "container",
          property: "color",
        },
        $ref: "fill",
      },
    ],
    visuals: [
      {
        component: "studio-button",
        root: "container",
        sizeScale: { m: 100 },
        parts: {
          container: {
            kind: "box",
            props: {
              width: { value: 48 },
              height: {
                relationship: { property: "height", part: "container" },
              },
              fill: { relationship: { property: "color", part: "container" } },
            },
          },
        },
      },
    ],
  };
}

const sceneFor = (dataset, input, req = request()) =>
  JSON.parse(dataset.renderScene(input.visuals[0], req));

test("fromSource renders caller relationships, option defaults, and mode values", (t) => {
  const input = source();
  const dataset = Dataset.fromSource(input);
  try {
    const compact = sceneFor(dataset, input);
    t.deepEqual(compact.diagnostics, []);
    t.is(
      compact.nodes[0].h,
      20,
      "the component declaration supplies the default",
    );
    t.is(compact.nodes[0].fill, "#123456");
    const regular = sceneFor(dataset, input, request({ compact: false }));
    t.is(
      regular.nodes[0].h,
      32,
      "relationship conditions use the current option",
    );
    const dark = sceneFor(dataset, input, request({}, { colorScheme: "dark" }));
    t.is(dark.nodes[0].fill, "#abcdef");
    t.deepEqual(dataset.visualRecipes(), ["studio-button"]);
    t.deepEqual(dataset.visualRecipe("studio-button"), input.visuals[0]);
    t.is(
      dataset.renderComponentSvg(request()),
      dataset.renderSvg(input.visuals[0], request()),
    );
    t.is(dataset.componentRelationships("studio-button").length, 3);
  } finally {
    dataset.free();
  }
});

test("fromSource replacements update geometry and measurements without mutating prior datasets", (t) => {
  const input = source();
  const original = Dataset.fromSource(input);
  t.teardown(() => original.free());
  const before = sceneFor(original, input, request({ compact: false }));
  input.tokens[0].value = 44;
  const changed = Dataset.fromSource(input);
  t.teardown(() => changed.free());
  const after = sceneFor(changed, input, request({ compact: false }));
  t.deepEqual(after.diagnostics, []);
  t.is(after.nodes[0].h, 44);
  const height = (scene) =>
    scene.measurements.find(
      (measurement) =>
        measurement.part === "container" && measurement.kind === "height",
    );
  t.is(height(before).h, 32);
  t.is(height(after).h, 44);
  t.is(height(after).token.value, "44");
  t.deepEqual(
    sceneFor(original, input, request({ compact: false })),
    before,
    "the original scene cache and Rust-owned source remain unchanged",
  );
  t.is(
    sceneFor(changed, input).nodes[0].h,
    20,
    "unrelated option is unchanged",
  );

  input.relationships[0].$ref = "compact-height";
  const rebound = Dataset.fromSource(input);
  t.teardown(() => rebound.free());
  t.is(sceneFor(rebound, input, request({ compact: false })).nodes[0].h, 20);
});

test("fromSource does not fill missing catalogs from embedded Spectrum data", (t) => {
  const dataset = Dataset.fromSource({ tokens: [] });
  try {
    t.is(dataset.tokenCount(), 0);
    t.deepEqual(dataset.visualRecipes(), []);
    t.is(dataset.visualRecipe("action-button"), undefined);
    t.throws(
      () =>
        dataset.renderComponentSvg({
          ...request(),
          component: "action-button",
        }),
      {
        message: /no visual recipe/,
      },
    );
  } finally {
    dataset.free();
  }
});

test("fromSource requires a token array", (t) => {
  t.throws(() => Dataset.fromSource({}), { message: /tokens/ });
  t.throws(() => Dataset.fromSource({ tokens: {} }));
});

test("fromSource keeps registered recipes independent of later JavaScript edits", (t) => {
  const input = source();
  const original = Dataset.fromSource(input);
  t.teardown(() => original.free());
  const before = original.renderComponentSvg(request());
  input.visuals[0].parts.container.props.width.value = 96;
  input.visuals[0].authoringNote = "Preserve unfamiliar metadata";
  const changed = Dataset.fromSource(input);
  t.teardown(() => changed.free());
  t.is(original.renderComponentSvg(request()), before);
  t.is(
    sceneFor(changed, { visuals: [changed.visualRecipe("studio-button")] })
      .nodes[0].w,
    96,
  );
  t.is(
    changed.visualRecipe("studio-button").authoringNote,
    input.visuals[0].authoringNote,
  );
  t.not(changed.renderComponentSvg(request()), before);
});

test("fromSource reports missing references during rendering without rejecting the source", (t) => {
  const input = source();
  input.relationships[0].$ref = "missing-height";
  const dataset = Dataset.fromSource(input);
  try {
    const scene = sceneFor(dataset, input, request({ compact: false }));
    t.true(scene.diagnostics.length > 0);
    t.is(
      sceneFor(dataset, input).nodes[0].h,
      20,
      "an unrelated option remains usable",
    );
  } finally {
    dataset.free();
  }
});

const documents = (directory) =>
  readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(new URL(name, directory), "utf8")));
const canonical = (path) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../packages/design-data/${path}`, import.meta.url),
      "utf8",
    ),
  );

test("fromSource Action button agrees with embedded rendering, including icons and facets", (t) => {
  const embedded = Dataset.embedded();
  t.teardown(() => embedded.free());
  const input = {
    tokens: embedded.query("").map((token) => token.raw),
    modeSets: documents(
      new URL("../../../packages/design-data/mode-sets/", import.meta.url),
    ),
    components: [canonical("components/action-button.json")],
    relationships: canonical("relationships/action-button.json"),
    visuals: [canonical("visuals/action-button.json")],
    icons: [canonical("icons/ui.json"), canonical("icons/workflow.json")],
    behaviors: [canonical("behaviors/action-button.json")],
    behaviorPatterns: [
      canonical("behaviors/patterns/press.json"),
      canonical("behaviors/patterns/interactive.json"),
    ],
  };
  const dataset = Dataset.fromSource(input);
  t.teardown(() => dataset.free());
  for (const changes of [
    {},
    { size: "s", mode: { colorScheme: "dark", scale: "desktop" } },
    { options: { isQuiet: true, isSelected: true, isEmphasized: true } },
    { options: { isSelected: true, isDisabled: true } },
    { options: { isPending: true } },
    { options: { hasHoldIcon: true }, states: ["keyboard-focus"] },
  ]) {
    const req = {
      ...request(),
      component: "action-button",
      label: "Save",
      ...changes,
    };
    const actual = JSON.parse(dataset.renderScene(input.visuals[0], req));
    t.deepEqual(actual.diagnostics, []);
    t.deepEqual(
      actual,
      JSON.parse(embedded.renderScene(input.visuals[0], req)),
      JSON.stringify(changes),
    );
    t.is(
      dataset.renderComponentSvg(req),
      embedded.renderComponentSvg(req),
      `SVG: ${JSON.stringify(changes)}`,
    );
  }
});

for (const [label, change, message] of [
  [
    "non-object token",
    (input) => {
      input.tokens[0] = 4;
    },
    /tokens\[0\]/,
  ],
  [
    "duplicate token",
    (input) => {
      input.tokens.push(input.tokens[0]);
    },
    /duplicate token/,
  ],
  [
    "invalid token ID",
    (input) => {
      input.tokens[0].uuid = "";
    },
    /tokens\[0\]\.uuid/,
  ],
  [
    "missing component identity",
    (input) => {
      delete input.components[0].name;
    },
    /components\[0\]\.name/,
  ],
  [
    "duplicate component",
    (input) => {
      input.components.push(input.components[0]);
    },
    /duplicate identity/,
  ],
  [
    "invalid modes",
    (input) => {
      input.modeSets[0].modes = ["light", "light"];
    },
    /modeSets\[0\].*distinct/,
  ],
  [
    "invalid default",
    (input) => {
      input.modeSets[0].default = "missing";
    },
    /modeSets\[0\].*default/,
  ],
  [
    "missing scope",
    (input) => {
      delete input.relationships[0].scope;
    },
    /relationships\[0\]\.scope/,
  ],
  [
    "unsupported scope",
    (input) => {
      input.relationships[0].scope.surprise = true;
    },
    /relationships\[0\].*surprise/,
  ],
  [
    "duplicate relationship",
    (input) => {
      input.relationships.push(input.relationships[0]);
    },
    /duplicate identity/,
  ],
  [
    "invalid visual",
    (input) => {
      delete input.visuals[0].component;
    },
    /visuals\[0\]\.component/,
  ],
  [
    "invalid icons",
    (input) => {
      input.icons = [{}];
    },
    /icons\[0\]\.set/,
  ],
  [
    "invalid behavior",
    (input) => {
      input.behaviors = [{}];
    },
    /behaviors\[0\]\.component/,
  ],
  [
    "invalid pattern",
    (input) => {
      input.behaviorPatterns = [{}];
    },
    /behaviorPatterns\[0\]\.pattern/,
  ],
]) {
  test(`fromSource rejects ${label} with an input location`, (t) => {
    const input = source();
    change(input);
    t.throws(() => Dataset.fromSource(input), { message });
  });
}

test("fromSource is available through the web entrypoint without a browser", async (t) => {
  const web = await import("../pkg/web/design_data_wasm.js");
  await web.default({
    module_or_path: readFileSync(
      new URL("../pkg/web/design_data_wasm_bg.wasm", import.meta.url),
    ),
  });
  const input = source();
  const dataset = web.Dataset.fromSource(input);
  try {
    const scene = sceneFor(dataset, input);
    t.deepEqual(scene.diagnostics, []);
    t.is(scene.nodes[0].h, 20);
  } finally {
    dataset.free();
  }
});

test("fromSource accepts object-form modes and rejects a repeated object mode name", (t) => {
  const input = source();
  input.modeSets = [
    {
      name: "colorScheme",
      modes: [{ name: "light", uuid: "m-light" }, { name: "dark" }],
      default: "dark",
    },
  ];
  const dataset = Dataset.fromSource(input);
  t.teardown(() => dataset.free());
  const dark = sceneFor(dataset, input, request({}, { colorScheme: "dark" }));
  t.deepEqual(dark.diagnostics, []);

  input.modeSets[0].modes = [{ name: "light" }, { name: "light", uuid: "x" }];
  t.throws(() => Dataset.fromSource(input), {
    message: /modeSets\[0\].*distinct/,
  });
  input.modeSets[0].modes = [{ uuid: "no-name" }];
  t.throws(() => Dataset.fromSource(input), {
    message: /modeSets\[0\].*modes/,
  });
});
