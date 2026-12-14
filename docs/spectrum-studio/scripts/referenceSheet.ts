// Copyright 2026 Adobe. All rights reserved.
// Dated copy of the Spectrum Semantic Tokens Google Sheet. The sheet stays the
// source of truth; agents read this copy and report its age.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type ReferenceSheetTab = {
  name: string;
  gid: string;
  file: string;
  use: "builder" | "analyst";
};

export type ReferenceSheetSource = {
  description: string;
  spreadsheetId: string;
  url: string;
  staleAfterDays: number;
  fetchedAt: string | null;
  tabs: ReferenceSheetTab[];
};

export type ReferenceSheetStatus = {
  state: "missing" | "stale" | "fresh";
  ageDays: number | null;
  missingFiles: string[];
};

type Fetch = (url: string) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

const DAY_MS = 24 * 60 * 60 * 1000;

export function referenceSheetDirectory(
  root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
): string {
  return join(root, "data/semantic-tokens-sheet");
}

// The record sits beside its folder, like `data/design-data.source.json`.
export function referenceSheetSourceFile(directory: string): string {
  return `${directory}.source.json`;
}

export function readReferenceSheetSource(
  directory: string,
): ReferenceSheetSource {
  return JSON.parse(readFileSync(referenceSheetSourceFile(directory), "utf8"));
}

export function tabExportUrl(
  source: ReferenceSheetSource,
  tab: ReferenceSheetTab,
): string {
  return `https://docs.google.com/spreadsheets/d/${source.spreadsheetId}/export?format=csv&gid=${tab.gid}`;
}

export function referenceSheetStatus(
  source: ReferenceSheetSource,
  directory: string,
  now = new Date(),
): ReferenceSheetStatus {
  const missingFiles = source.tabs
    .map((tab) => tab.file)
    .filter((file) => !existsSync(join(directory, file)));
  if (!source.fetchedAt || missingFiles.length)
    return { state: "missing", ageDays: null, missingFiles };
  const ageDays = Math.floor(
    (now.getTime() - new Date(source.fetchedAt).getTime()) / DAY_MS,
  );
  return {
    state: ageDays > source.staleAfterDays ? "stale" : "fresh",
    ageDays,
    missingFiles,
  };
}

// Downloads every tab first and writes nothing unless all succeed, so a
// private or renamed sheet never leaves a half-updated copy.
export async function writeReferenceSheet(
  directory: string,
  fetchTab: Fetch = fetch,
  now = new Date(),
): Promise<ReferenceSheetSource> {
  const source = readReferenceSheetSource(directory);
  const downloads: [ReferenceSheetTab, string][] = [];
  for (const tab of source.tabs) {
    const response = await fetchTab(tabExportUrl(source, tab));
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.includes("text/csv"))
      throw new Error(
        `Could not download the "${tab.name}" tab (HTTP ${response.status}, ${type || "no content type"}). Check that the sheet is still public and the tab id (gid ${tab.gid}) is current.`,
      );
    downloads.push([tab, await response.text()]);
  }
  mkdirSync(directory, { recursive: true });
  for (const [tab, csv] of downloads)
    writeFileSync(
      join(directory, tab.file),
      csv.endsWith("\n") ? csv : `${csv}\n`,
    );
  const updated = { ...source, fetchedAt: now.toISOString() };
  writeFileSync(
    referenceSheetSourceFile(directory),
    `${JSON.stringify(updated, null, 2)}\n`,
  );
  return updated;
}
