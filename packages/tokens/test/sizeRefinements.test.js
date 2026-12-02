/*
Copyright 2026 Adobe. All rights reserved.
Licensed under the Apache License, Version 2.0.
*/

import test from "ava";
import { getAllTokens, readJson } from "../index.js";

const sourceUrl = new URL("../../design-data/", import.meta.url);
const sourceTokens = (
  await Promise.all(
    ["layout", "layout-component"].map((file) =>
      readJson(new URL(`tokens/${file}.tokens.json`, sourceUrl)),
    ),
  )
).flat();
const legacyTokens = await getAllTokens();
// Canonical records no longer pin legacyKey: find each by the uuid the legacy
// output carries. A scale-set has a desktop and a mobile record.
const keyByUuid = new Map();
for (const [key, token] of Object.entries(legacyTokens)) {
  for (const t of token.sets ? Object.values(token.sets) : [token]) {
    if (t.uuid) keyByUuid.set(t.uuid, key);
  }
}
const legacyKeyOf = (token) => keyByUuid.get(token.uuid);
const byKey = new Map(
  sourceTokens
    .filter((token) => token.name.scale !== "mobile")
    .map((token) => [legacyKeyOf(token), token]),
);
const legacy = (key) => legacyTokens[key].sets?.desktop ?? legacyTokens[key];
const aliasSchema =
  "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/alias.json";

for (const [key, targetKey, value] of [
  ["container-maximum-width-2x-small", "size-1200", "144px"],
  ["container-maximum-width-extra-small", "size-1300", "192px"],
  ["container-maximum-width-small", "size-1400", "240px"],
  ["list-item-minimum-height", "size-600", "40px"],
]) {
  test(`${key} aliases ${targetKey} (${value}) in canonical and legacy data`, (t) => {
    const token = byKey.get(key);
    const target = byKey.get(targetKey);

    t.truthy(token);
    t.truthy(target);
    t.is(token.$schema, aliasSchema);
    t.is(token.$ref, target.uuid);
    t.false(Object.hasOwn(token, "value"));
    t.is(target.value, value);
    t.is(legacy(key).$schema, aliasSchema);
    t.is(legacy(key).value, `{${targetKey}}`);
    t.is(legacy(targetKey).value, value);
    t.is(legacy(key).uuid, token.uuid);
  });
}

test("the new container maximum width uses the 2x-small taxonomy", (t) => {
  t.deepEqual(byKey.get("container-maximum-width-2x-small").name, {
    structure: "container",
    property: "maximum-width",
    size: "xxs",
    scale: "desktop",
  });
});

for (const [key, uuid, value] of [
  ["banner-width", "1236fe9c-ea39-415c-94b6-e35333bbfe39", "896px"],
  ["banner-height", "b9e67494-44bb-48d9-b4e6-d2385c6ab41d", "56px"],
  ["banner-minimum-height", "e271c350-f967-4425-8f24-12be5f43f7c7", "56px"],
]) {
  test(`${key} drops the medium size while preserving its identity and value`, (t) => {
    const token = byKey.get(key);

    t.truthy(token);
    t.false(Object.hasOwn(token.name, "size"));
    t.is(token.uuid, uuid);
    t.is(token.value, value);
    t.false(byKey.has(`${key}-medium`));
    t.false(Object.hasOwn(legacyTokens, `${key}-medium`));
    t.is(legacy(key).uuid, uuid);
    t.is(legacy(key).value, value);
  });
}

for (const [file, key, targetKey, count] of [
  [
    "card",
    "card-maximum-width-extra-small",
    "container-maximum-width-2x-small",
    1,
  ],
  [
    "card",
    "card-maximum-width-large",
    "container-maximum-width-extra-large",
    1,
  ],
  [
    "card",
    "card-maximum-width-extra-large",
    "container-maximum-width-2x-large",
    1,
  ],
  ["tooltip", "tooltip-maximum-width", "container-maximum-width-2x-small", 2],
  [
    "illustrated-message",
    "illustrated-message-horizontal-maximum-width",
    "container-maximum-width-2x-large",
    1,
  ],
  ["alert-banner", "alert-banner-minimum-height", "banner-minimum-height", 2],
]) {
  test(`${key} maps every scale to ${targetKey}`, async (t) => {
    const relationships = await readJson(
      new URL(`relationships/${file}.json`, sourceUrl),
    );
    const matches = relationships.filter((token) => token.legacyKey === key);
    const target = byKey.get(targetKey);

    t.is(matches.length, count);
    t.truthy(target);
    for (const token of matches) {
      t.is(token.lifecycle.replacedBy, target.uuid);
    }
    t.is(legacyTokens[key].renamed, targetKey);
  });
}

const byUuid = new Map(sourceTokens.map((token) => [token.uuid, token]));
const resolvePx = (token) =>
  token.$ref
    ? resolvePx(byUuid.get(token.$ref))
    : Number.parseFloat(token.value);
const mobileTwins = sourceTokens.filter(
  (token) =>
    token.name.scale === "mobile" &&
    token.rationale?.startsWith("Mobile value: desktop x 1.25"),
);

test("mobile twins are desktop x 1.25, rounded half up", (t) => {
  t.true(mobileTwins.length > 0);
  for (const twin of mobileTwins) {
    const desktop = sourceTokens.find(
      (token) =>
        token.conceptId === twin.conceptId && token.name.scale === "desktop",
    );
    t.truthy(desktop, legacyKeyOf(twin));
    t.is(
      Number.parseFloat(twin.value),
      Math.floor(resolvePx(desktop) * 1.25 + 0.5),
      legacyKeyOf(twin),
    );
    t.deepEqual(Object.keys(legacyTokens[legacyKeyOf(twin)].sets), [
      "desktop",
      "mobile",
    ]);
  }
});

test("hand-set mobile values keep the previous S2 mobile size", (t) => {
  for (const [key, mobile] of [
    ["banner-width", "680px"],
    ["container-maximum-width-large", "248px"],
    ["container-minimum-width-extra-large", "216px"],
    ["field-width-2x-large", "312px"],
  ]) {
    t.is(legacyTokens[key].sets.mobile.value, mobile, key);
  }
});

test("color controls stay active and scale 1.25x on mobile", (t) => {
  for (const [key, desktop, mobile] of [
    ["color-control-track-width", "24px", "30px"],
    ["color-slider-minimum-length", "80px", "100px"],
    ["color-wheel-minimum-width", "144px", "180px"],
  ]) {
    t.is(legacyTokens[key].sets.desktop.value, desktop, key);
    t.is(legacyTokens[key].sets.mobile.value, mobile, key);
    t.falsy(legacyTokens[key].deprecated, key);
    t.falsy(legacyTokens[key].renamed, key);
  }
});

test("shared heights gain mobile values so their old tokens rename to a mobile-aware token", (t) => {
  for (const [key, desktop, mobile, olds] of [
    ["base-height-2x-large", "56px", "70px", ["component-height-400"]],
    ["base-height-3x-large", "64px", "80px", ["component-height-500"]],
    [
      "list-item-height-large",
      "48px",
      "60px",
      ["table-row-height-large", "table-section-header-row-height-extra-large"],
    ],
    [
      "list-item-height-extra-large",
      "56px",
      "70px",
      ["table-row-height-extra-large"],
    ],
    [
      "list-item-height-extra-small",
      "24px",
      "30px",
      ["table-section-header-row-height-small"],
    ],
  ]) {
    t.is(legacyTokens[key].sets.desktop.value, desktop, key);
    t.is(legacyTokens[key].sets.mobile.value, mobile, key);
    for (const old of olds) {
      t.is(legacyTokens[old].renamed, key, old);
      t.is(
        legacyTokens[old].sets.mobile.value,
        legacyTokens[key].sets.mobile.value,
        old,
      );
    }
  }
});

test("component tokens stay active at the sizes the S2 team set", (t) => {
  for (const [key, desktop, mobile] of [
    ["color-area-height", "192px", "240px"],
    ["color-area-width", "192px", "240px"],
    ["color-wheel-width", "192px", "240px"],
    ["color-area-minimum-height", "64px", "80px"],
    ["color-area-minimum-width", "64px", "80px"],
    ["color-handle-size", "16px", "20px"],
    ["color-handle-size-key-focus", "32px", "40px"],
  ]) {
    t.is(legacyTokens[key].sets.desktop.value, desktop, key);
    t.is(legacyTokens[key].sets.mobile.value, mobile, key);
    t.falsy(legacyTokens[key].deprecated, key);
    t.falsy(legacyTokens[key].renamed, key);
  }
  for (const [key, value] of [
    ["illustrated-message-vertical-maximum-width", "352px"],
    ["card-minimum-width-large", "288px"],
    ["standard-dialog-minimum-width", "288px"],
    ["alert-dialog-minimum-width", "288px"],
  ]) {
    t.is(legacyTokens[key].value, value, key);
    t.falsy(legacyTokens[key].deprecated, key);
  }
  t.is(
    legacyTokens["illustrated-message-maximum-width"].value,
    "{illustrated-message-vertical-maximum-width}",
  );
});

test("mobile relationships point at the mobile twin, not the desktop token", async (t) => {
  for (const [file, key] of [
    ["table", "table-row-height-large-regular"],
    ["table", "table-row-height-extra-large-regular"],
    ["table", "table-row-height-medium-regular"],
    ["table", "table-row-height-small-regular"],
    ["field", "field-width"],
  ]) {
    const relationships = await readJson(
      new URL(`relationships/${file}.json`, sourceUrl),
    );
    const mobile = relationships.find(
      (r) => r.legacyKey === key && r.scope.options.scale === "mobile",
    );
    t.is(byUuid.get(mobile.$ref).name.scale, "mobile", key);
  }
});
