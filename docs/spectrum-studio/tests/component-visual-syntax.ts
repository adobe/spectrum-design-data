// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const files = [
  "src/features/components/visualModel.ts",
  "src/features/components/visualState.ts",
  "src/features/components/visualProjection.ts",
  "src/features/components/visualRuntime.ts",
  "src/views/components/ComponentEditor.tsx",
  "src/views/components/ComponentEditor.stories.tsx",
  "src/pages/Components.tsx",
  "src/features/edit-session/editorPreview.worker.ts",
  "src/features/edit-session/editorPreviewWork.ts",
  "src/features/impact/componentImpact.ts",
];
for (const path of files) {
  const parsed = ts.transpileModule(
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8"),
    {
      fileName: path,
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  );
  assert.deepEqual(
    parsed.diagnostics?.filter(
      (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
    ),
    [],
    `${path} must have valid syntax. This is not a type check.`,
  );
}
console.log(
  "Component canvas: changed-source syntax passed; this is not a type check.",
);
