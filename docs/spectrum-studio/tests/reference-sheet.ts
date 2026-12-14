// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  readReferenceSheetSource,
  referenceSheetDirectory,
  referenceSheetSourceFile,
  referenceSheetStatus,
  tabExportUrl,
  writeReferenceSheet,
  type ReferenceSheetSource,
} from "../scripts/referenceSheet";

const shipped = readReferenceSheetSource(referenceSheetDirectory());
const files = shipped.tabs.map((tab) => tab.file);
assert.equal(new Set(files).size, files.length, "tab files are unique");
assert.ok(shipped.tabs.some((tab) => tab.name === "Taxonomy"));

const source: ReferenceSheetSource = {
  ...shipped,
  fetchedAt: null,
  staleAfterDays: 14,
  tabs: [
    { name: "Taxonomy", gid: "1", file: "taxonomy.csv", use: "builder" },
    { name: "Color [mapping]", gid: "2", file: "map.csv", use: "analyst" },
  ],
};
assert.equal(
  tabExportUrl(source, source.tabs[1]),
  `https://docs.google.com/spreadsheets/d/${source.spreadsheetId}/export?format=csv&gid=2`,
);

const csvResponse = (body: string) => ({
  ok: true,
  status: 200,
  headers: { get: () => "text/csv; charset=utf-8" },
  text: async () => body,
});

const root = mkdtempSync(join(tmpdir(), "reference-sheet-"));
const directory = join(root, "sheet");
try {
  writeFileSync(referenceSheetSourceFile(directory), JSON.stringify(source));
  assert.equal(referenceSheetStatus(source, directory).state, "missing");

  // A private or moved sheet returns an HTML page: nothing is written.
  await assert.rejects(
    writeReferenceSheet(directory, async (url) =>
      url.endsWith("gid=2")
        ? {
            ok: true,
            status: 200,
            headers: { get: () => "text/html" },
            text: async () => "<html>",
          }
        : csvResponse("a,b"),
    ),
    /Color \[mapping\]/,
  );
  assert.equal(existsSync(join(directory, "taxonomy.csv")), false);
  assert.equal(readReferenceSheetSource(directory).fetchedAt, null);

  const fetchedAt = new Date("2026-03-01T00:00:00Z");
  await writeReferenceSheet(
    directory,
    async (url) => csvResponse(url.endsWith("gid=1") ? "term\nx" : "a,b\n"),
    fetchedAt,
  );
  assert.equal(
    readFileSync(join(directory, "taxonomy.csv"), "utf8"),
    "term\nx\n",
  );
  const saved = readReferenceSheetSource(directory);
  assert.equal(saved.fetchedAt, fetchedAt.toISOString());

  assert.deepEqual(
    referenceSheetStatus(saved, directory, new Date("2026-03-15T00:00:00Z")),
    { state: "fresh", ageDays: 14, missingFiles: [] },
  );
  assert.equal(
    referenceSheetStatus(saved, directory, new Date("2026-03-16T00:00:00Z"))
      .state,
    "stale",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log("Reference sheet copy checks passed.");
