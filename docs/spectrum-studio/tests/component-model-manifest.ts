// Copyright 2026 Adobe. All rights reserved.
// Keeps the component model manifest, the code and the decision tables in
// docs/component-model.md in agreement (component-model.md, section 11).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  COMPONENT_RECORD_FIELDS,
  COMPONENTS_SCHEMA_VERSION,
  MODEL_CONCEPTS,
  MODEL_INVARIANTS,
  OUTSIDE_COMPONENT_WRITERS,
} from "../src/features/components/modelManifest";
import {
  createComponent,
  EMPTY_COMPONENTS,
} from "../src/features/components/model";
import { isComponentsDocument } from "../src/features/components/validation";
import { randomUUID } from "node:crypto";

const root = join(import.meta.dirname, "..");
const OWNER = "src/features/components/";

function sourceFiles(folder: string): string[] {
  return readdirSync(join(root, folder)).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(join(root, path)).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}
const files = [...sourceFiles("src"), ...sourceFiles("tests")].map((file) => ({
  file: relative(root, join(root, file)),
  text: readFileSync(join(root, file), "utf8"),
}));

// Decisions come from the doc tables only, so they are never copied here.
const doc = readFileSync(join(root, "docs/component-model.md"), "utf8");
const decisions = new Set(
  [...doc.matchAll(/^\| ([DE]\d+) \|/gm)].map((match) => match[1]),
);
assert.ok(
  decisions.has("D1") && decisions.has("E1"),
  "Decision tables were not found.",
);

/** Tags written as `// D1` or `// D1, E6: why`. */
function decisionTags(text: string): string[] {
  return [
    ...text.matchAll(
      /\/\/\s*((?:[DE]\d{1,2})(?:\s*,\s*[DE]\d{1,2})*)(?=[\s:.]|$)/gm,
    ),
  ].flatMap((match) => match[1].split(/\s*,\s*/));
}
assert.deepEqual(decisionTags("x(); // D1, E6: target\n// E2E run\n// D2."), [
  "D1",
  "E6",
  "D2",
]);

// Decision trace: every tag names a decision that exists.
const unknownTags = files.flatMap(({ file, text }) =>
  decisionTags(text)
    .filter((tag) => !decisions.has(tag))
    .map((tag) => `${file}: ${tag}`),
);
assert.deepEqual(
  unknownTags,
  [],
  "Decision tags must name a decision in docs/component-model.md.",
);
for (const item of [...MODEL_CONCEPTS, ...MODEL_INVARIANTS])
  for (const decision of item.decisions)
    assert.ok(
      decisions.has(decision),
      `${"name" in item ? item.name : item.id}: unknown decision ${decision}.`,
    );

// Concepts have one owner that exists.
const names = MODEL_CONCEPTS.map((concept) => concept.name);
assert.equal(
  new Set(names).size,
  names.length,
  "Concept names must be unique.",
);
for (const concept of MODEL_CONCEPTS)
  assert.ok(
    existsSync(join(root, concept.owner)),
    `${concept.name}: owner ${concept.owner} is missing.`,
  );

// Single owner: only the owner or a listed coordinator writes component records.
const writes = (text: string) =>
  /\bset\(\s*componentsDocumentAtom\s*,/.test(text);
const listed = new Set(OUTSIDE_COMPONENT_WRITERS.map((writer) => writer.file));
const unlisted = files
  .filter(
    ({ file, text }) =>
      file.startsWith("src/") && !file.startsWith(OWNER) && writes(text),
  )
  .map(({ file }) => file)
  .filter((file) => !listed.has(file));
assert.deepEqual(
  unlisted,
  [],
  "Only src/features/components writes component records; list coordinators in modelManifest.ts.",
);
for (const writer of OUTSIDE_COMPONENT_WRITERS) {
  const source = files.find(({ file }) => file === writer.file);
  assert.ok(
    source && writes(source.text),
    `${writer.file} no longer writes components; remove it from the manifest.`,
  );
  assert.ok(writer.reason.trim(), `${writer.file} needs a reason.`);
}

// Stored fields: the validator accepts exactly the listed fields.
assert.equal(EMPTY_COMPONENTS.schemaVersion, COMPONENTS_SCHEMA_VERSION);
const record = {
  ...createComponent({
    $id: `urn:leonardo:${randomUUID()}`,
    name: "example",
    displayName: "Example",
    meta: { category: "actions", documentationUrl: "https://example.com/" },
  }),
  catalogId: "fixture",
};
const documentWith = (value: object) => ({
  schemaVersion: COMPONENTS_SCHEMA_VERSION,
  components: [value],
});
assert.ok(
  isComponentsDocument(documentWith(record)),
  "A record with the listed fields must validate.",
);
const without = (field: string) => {
  const rest: Record<string, unknown> = { ...record };
  delete rest[field];
  return rest;
};
for (const field of COMPONENT_RECORD_FIELDS.required)
  assert.equal(
    isComponentsDocument(documentWith(without(field))),
    false,
    `Required field ${field} must be required.`,
  );
for (const field of COMPONENT_RECORD_FIELDS.optional)
  assert.ok(
    isComponentsDocument(documentWith(without(field))),
    `Optional field ${field} must be optional.`,
  );
assert.equal(
  isComponentsDocument(documentWith({ ...record, unlisted: true })),
  false,
  "Fields missing from the manifest must be rejected.",
);

// Invariants name their enforcing checks.
for (const invariant of MODEL_INVARIANTS)
  assert.ok(
    invariant.enforcedBy === "planned" || invariant.enforcedBy.length > 0,
    `${invariant.id} needs a check.`,
  );

console.log(
  `component model manifest: ${MODEL_CONCEPTS.length} concepts, ${decisions.size} decisions, ${files.length} files scanned.`,
);
