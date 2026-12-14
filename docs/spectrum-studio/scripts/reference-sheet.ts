// Copyright 2026 Adobe. All rights reserved.
// Refreshes (--write) or reports the age of (--status) the semantic tokens sheet copy.
import {
  readReferenceSheetSource,
  referenceSheetDirectory,
  referenceSheetStatus,
  writeReferenceSheet,
} from "./referenceSheet";

const mode = process.argv[2];
const directory = referenceSheetDirectory();

if (mode === "--write") {
  const source = await writeReferenceSheet(directory);
  console.log(
    `Saved ${source.tabs.length} tab(s) from the semantic tokens sheet on ${source.fetchedAt}.`,
  );
} else if (mode === "--status") {
  const source = readReferenceSheetSource(directory);
  const status = referenceSheetStatus(source, directory);
  if (status.state === "missing")
    console.log(
      `No complete copy yet${status.missingFiles.length ? ` (missing ${status.missingFiles.join(", ")})` : ""}. Run pnpm sheet:refresh.`,
    );
  else
    console.log(
      `Copy saved ${source.fetchedAt} (${status.ageDays} day(s) old)${status.state === "stale" ? `, older than ${source.staleAfterDays} days. Ask before refreshing.` : "."}`,
    );
} else {
  console.error("Usage: reference-sheet.ts --write | --status");
  process.exitCode = 2;
}
