// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseAiGuide, parseAiPage } from "../app/utils/packages.ts";

const md = readFileSync("src/pages/ai.md", "utf8");
const page = parseAiPage(md);
const guide = parseAiGuide(md);

test("the install comparison has the live page’s three paths and four rows", () => {
  assert.deepEqual(
    guide.comparison.map((row) => row.label),
    ["Includes", "Context cost", "Best for", "Setup"],
  );
  assert.match(guide.comparison[1].skill, /description until used/);
});

test("Cursor offers no plugin; its Remote Rule is a skill-only install that still needs the MCP server", () => {
  const cursor = page.clients.find((client) => client.id === "cursor");
  assert.ok(cursor);
  assert.equal(cursor.pluginSteps.length, 0);
  assert.match(
    cursor.skillSteps.map((s) => s.code ?? "").join(" "),
    /design-data-skill\/skills\/design-data/,
  );
  assert.ok(cursor.needsMcpWithSkill);
  for (const id of [
    "claude-code",
    "github-copilot-cli",
    "github-copilot-app",
  ]) {
    assert.ok(
      page.clients.find((client) => client.id === id)?.pluginSteps.length,
      `${id} has a plugin path`,
    );
  }
});

test("skill commands, limits, prompts, updates, and troubleshooting come from the page", () => {
  assert.equal(guide.skill.add, "npx skills add adobe/spectrum-design-data");
  assert.match(guide.skill.addForAgent, /--skill design-data -a <agent> -y/);
  assert.match(guide.skill.lookups, /node scripts\/lookup\.mjs primer/);
  assert.equal(guide.skill.limits.length, 6);
  assert.equal(guide.prompts.length, 6);
  assert.ok(guide.prompts.filter((p) => p.prompt).length >= 5);
  assert.deepEqual(
    guide.updates.map((u) => u.client),
    ["Copilot app", "Copilot CLI", "Claude Code"],
  );
  assert.equal(guide.troubleshooting.length, 3);
  assert.match(guide.duplicateWarning, /duplicates/);
  assert.match(guide.scope, /does not generate component code/);
  assert.equal(guide.resources.length, 3);
});
