// Copyright 2026 Adobe. All rights reserved.
// Generated semantics never appear as picker options in any editor (the
// object's own or another object's). Pickers read primitive sources only.
// See `.agents/skills/editor-experience/references/standard.md` (TE-3).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { structuresEditorDefinition } from "../src/panels/structures/editorDefinition";
import { stylesEditorDefinition } from "../src/panels/styles/editorDefinition";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");
const semanticSource = /tshirt|semantic|structures\/|styles\/|\.semantics\b/i;

// Structures pickers: primitiveReferencesAtom reads foundation outputs only.
const structureSource = read("src/features/tokens/primitiveReferenceState.ts");
for (const [, path] of structureSource.matchAll(/from "([^"]+)"/g))
  assert.doesNotMatch(
    path,
    semanticSource,
    `primitiveReferencesAtom imports ${path}, which can carry generated semantics.`,
  );

// Styles pickers: styleContexts passes no semantics to canonicalBaseAliasRows.
const styleSource = read("src/features/styles/artifacts.ts");
const contexts = styleSource.slice(
  styleSource.indexOf("export function styleContexts("),
);
assert.match(
  contexts,
  /canonicalBaseAliasRows\(\s*foundation,\s*undefined,/,
  "styleContexts must pass undefined (no semantics) to canonicalBaseAliasRows.",
);

// Files that render a token picker do not read generated semantics. Shared
// editor blocks in src/panels/design render pickers for every editor.
const pickerFiles = [structuresEditorDefinition, stylesEditorDefinition]
  .flatMap((editor) => editor.ui)
  .concat("src/panels/design")
  .flatMap((directory) =>
    readdirSync(join(root, directory), { recursive: true })
      .map(String)
      .filter((file) => file.endsWith(".tsx") && !file.includes(".stories."))
      .map((file) => join(directory, file)),
  )
  .filter((file) =>
    /import \{[^}]*\bTokenComboBox\b[^}]*\} from/.test(read(file)),
  );
assert.ok(pickerFiles.length >= 2, "Expected token pickers in both editors.");
for (const file of pickerFiles)
  for (const [, path] of read(file).matchAll(/from "([^"]+)"/g))
    assert.doesNotMatch(
      path,
      /tshirt|semantic/i,
      `${relative("src", file)} renders a token picker and imports ${path}.`,
    );

console.log(`editor picker sources: ${pickerFiles.length} picker files`);
