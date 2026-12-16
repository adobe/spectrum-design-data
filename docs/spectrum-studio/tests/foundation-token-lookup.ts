// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { tokenNameIndex } from "../src/features/tokens/tokenNameIndex";

const token = (
  id: string,
  name: string,
  generatedName?: string,
  tier?: string,
) => ({ id, name, generatedName, tier });

// A renamed token is still found by the name the foundation page shows.
const renamed = tokenNameIndex([token("a", "custom-name", "spacing-100")]);
assert.equal(renamed.get("spacing-100")?.id, "a");
assert.equal(renamed.get("custom-name")?.id, "a");

// A generated name beats another token's custom name.
const clash = tokenNameIndex([
  token("custom", "spacing-200"),
  token("generated", "renamed", "spacing-200"),
]);
assert.equal(clash.get("spacing-200")?.id, "generated");

// Primitives win when tiers share a name.
const tiers = tokenNameIndex([
  token("semantic", "gray-100", "gray-100", "semantic"),
  token("primitive", "gray-100", "gray-100", "primitive"),
]);
assert.equal(tiers.get("gray-100")?.id, "primitive");

// Unknown names have no token.
assert.equal(tokenNameIndex([]).get("missing"), undefined);

console.log("foundation-token-lookup: ok");
