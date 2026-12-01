// Copyright 2026 Adobe. All rights reserved.
// Static editor-contract check. See `.agents/skills/editor-experience/`.
// A baseline entry is a known violation recorded in docs/known-debt.md. When
// the debt is fixed this check fails until the baseline entry is removed.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EDITOR_REGIONS,
  editorDefinitionIssues,
  type EditorDefinition,
} from "../src/panels/design/editorContract";
import { EDITOR_PREVIEW_KINDS } from "../src/features/edit-session/editorPreviewKinds";
import { structuresEditorDefinition } from "../src/panels/structures/editorDefinition";
import { stylesEditorDefinition } from "../src/panels/styles/editorDefinition";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");
const filesIn = (directory: string) =>
  readdirSync(join(root, directory), { recursive: true })
    .map(String)
    .map((file) => join(directory, file));
const sourceFiles = (directory: string) =>
  filesIn(directory).filter(
    (file) => /\.tsx?$/.test(file) && !file.includes(".stories."),
  );

const editors: EditorDefinition[] = [
  structuresEditorDefinition,
  stylesEditorDefinition,
];
const knownDebt = read("docs/known-debt.md");
const debtIds = new Set(
  [...knownDebt.matchAll(/^\| (DEBT-\d{3}) \|/gm)].map((match) => match[1]),
);
const assertDebt = (id: string, context: string) =>
  assert.ok(
    debtIds.has(id),
    `${context} cites ${id}, which is not in docs/known-debt.md.`,
  );

// Contract shape.
assert.deepEqual(
  editorDefinitionIssues({
    ...stylesEditorDefinition,
    regions: {
      ...stylesEditorDefinition.regions,
      layers: { status: "gap", debt: "later", note: "" },
    },
  }),
  ['The "layers" gap must name a DEBT-### item.'],
);
assert.equal(
  new Set(editors.map((editor) => editor.key)).size,
  editors.length,
  "Each editor needs its own key.",
);

const previewWork = read("src/features/edit-session/editorPreviewWork.ts");
const sharedDirectories = ["src/panels/design", "src/components"];

for (const editor of editors) {
  const name = editor.label;
  assert.deepEqual(editorDefinitionIssues(editor), [], name);
  assert.ok(
    (EDITOR_PREVIEW_KINDS as readonly string[]).includes(editor.key),
    `${name}: "${editor.key}" is not an editor preview kind.`,
  );
  assert.match(
    previewWork,
    new RegExp(`input\\.kind (===|!==) "${editor.key}"`),
    `${name}: computeEditorPreview has no "${editor.key}" branch.`,
  );
  assert.ok(
    existsSync(join(root, editor.feature)),
    `${name}: ${editor.feature} is missing.`,
  );
  const uiFiles = editor.ui.flatMap(sourceFiles);
  const uiSource = uiFiles.map(read).join("\n");
  for (const region of EDITOR_REGIONS) {
    const value = editor.regions[region];
    if (value.status === "gap") assertDebt(value.debt, `${name} ${region}`);
    if (value.status === "domain")
      assert.ok(
        uiFiles.some((file) => basename(file) === `${value.component}.tsx`),
        `${name} ${region}: ${value.component}.tsx is not in ${editor.ui.join(", ")}.`,
      );
    if (value.status === "shared") {
      assert.ok(
        sharedDirectories.some((directory) =>
          existsSync(join(root, directory, `${value.component}.tsx`)),
        ),
        `${name} ${region}: shared ${value.component}.tsx is not in ${sharedDirectories.join(" or ")}.`,
      );
      assert.match(
        uiSource,
        new RegExp(`import \\{[^}]*\\b${value.component}\\b[^}]*\\} from`),
        `${name} ${region}: no ${name} file imports the shared ${value.component}.`,
      );
    }
  }
  assert.ok(
    editor.ui.flatMap(filesIn).some((file) => file.endsWith(".stories.tsx")),
    `${name} has no stories.`,
  );
  assert.ok(
    readdirSync(join(root, "tests")).some((file) =>
      file.startsWith(editor.key.replace(/s$/, "")),
    ),
    `${name} has no tests.`,
  );
  assert.match(
    knownDebt,
    new RegExp(`^## ${name}$`, "m"),
    `docs/known-debt.md has no "## ${name}" section.`,
  );
}

/** Files that break a rule; each entry must still break it and cite its debt. */
function checkRule(
  rule: string,
  violations: string[],
  baseline: Record<string, string>,
) {
  for (const [file, debt] of Object.entries(baseline)) {
    assertDebt(debt, `${rule} baseline for ${file}`);
    assert.ok(
      violations.includes(file),
      `${rule}: ${file} is fixed. Remove its baseline entry and close ${debt}.`,
    );
  }
  const unexpected = violations.filter((file) => !(file in baseline));
  assert.deepEqual(unexpected, [], `${rule}: ${unexpected.join(", ")}`);
}

const editorUiFiles = [
  ...new Set([
    ...editors.flatMap((editor) => editor.ui.flatMap(sourceFiles)),
    ...sourceFiles("src/panels/design"),
  ]),
];
const relativeTo = (file: string) => relative("src", file);

// UL-1: every delete in the editor UI goes through notify.remove.
checkRule(
  "A delete outside notify.remove",
  editorUiFiles
    .filter((file) => {
      const source = read(file);
      return (
        /store\.set\(remove\w+Atom|\bremove[A-Z]\w*\(/.test(source) &&
        !source.includes("notify.remove")
      );
    })
    .map(relativeTo),
  {},
);

// UL-1: a rule applied to a Structure can also be removed in the editor.
assert.match(
  read("src/panels/structures/StructureGenerationControls.tsx"),
  /notify\.remove\(\{\s*kind: "rule"[\s\S]*removeStructureRuleAtom[\s\S]*restoreStructureRuleAtom/,
  "Structure generation controls must offer Remove rule with Undo",
);

// WP-1: views and panels call narrow feature commands, not whole-record saves.
checkRule(
  "A view or panel saves a whole record",
  editorUiFiles
    .filter((file) => /\bsave\w*Atom\b/.test(read(file)))
    .map(relativeTo),
  {},
);

// PF-1: only derived preview content sits inside DerivedContentBoundary,
// including panels rendered through a component defined in the same file or
// through a local JSX variable such as `{content}`.
const panelTag = /<(DesignEditorPanel|DesignMetadataPanel|DesignProperties)\b/;
const panelsInsideBoundary = (source: string) => {
  const panelComponents = source
    .split(/^(?=(?:export )?(?:function|const) \w+)/m)
    .filter((chunk) => panelTag.test(chunk))
    .map((chunk) => /^(?:export )?(?:function|const) (\w+)/.exec(chunk)?.[1])
    .filter(Boolean);
  const expand = (block: string, depth = 0): string =>
    depth > 3
      ? block
      : block.replace(/\{(\w+)\}/g, (match, name: string) => {
          const value = new RegExp(
            `\\n(\\s*)const ${name} = ([\\s\\S]*?)\\n\\1(?:const|let|return)\\b`,
          ).exec(source)?.[2];
          return value ? expand(value, depth + 1) : match;
        });
  return [
    ...source.matchAll(
      /<DerivedContentBoundary[\s\S]*?<\/DerivedContentBoundary>/g,
    ),
  ]
    .map(([block]) => expand(block))
    .some(
      (block) =>
        panelTag.test(block) ||
        panelComponents.some((name) => new RegExp(`<${name}\\b`).test(block)),
    );
};
assert.ok(
  panelsInsideBoundary(
    "const Content = memo(function Content() { return <DesignEditorPanel />; });\n" +
      "export function View() { return <DerivedContentBoundary><Content /></DerivedContentBoundary>; }",
  ),
  "PF-1 check must see panels rendered through a local component",
);
assert.ok(
  panelsInsideBoundary(
    "function Content() { return <DesignEditorPanel />; }\n" +
      "export function View() {\n  const content = useMemo(() => <Content />, []);\n" +
      "  return <DerivedContentBoundary>{content}</DerivedContentBoundary>;\n}",
  ),
  "PF-1 check must follow a local JSX variable",
);
checkRule(
  "Editing panels inside DerivedContentBoundary",
  editorUiFiles
    .filter((file) => panelsInsideBoundary(read(file)))
    .map(relativeTo),
  {},
);

// PR-2: no stray copies in src.
checkRule(
  "A stray .new, .bak or .orig file",
  filesIn("src")
    .filter((file) => /\.(new|bak|orig)$/.test(file))
    .map(relativeTo),
  {},
);

console.log(
  `editor contract: ${editors.length} editors, ${EDITOR_REGIONS.length} regions each`,
);
