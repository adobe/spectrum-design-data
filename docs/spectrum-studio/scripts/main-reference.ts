// Copyright 2026 Adobe. All rights reserved.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import type { AnalysisInput } from "../src/features/design-data/comparison";
import { referenceRecords } from "../src/features/design-data/referenceRecords";
import { referenceOutputMetadata } from "../src/features/design-data/materialization";

function git(root: string, args: string[], input?: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "git",
      ["-C", root, ...args],
      { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, timeout: 30_000 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
    child.stdin?.end(input);
  });
}

export async function mainReferenceRevision(root: string): Promise<string> {
  return (
    await git(root, [
      "rev-parse",
      "--verify",
      "refs/remotes/origin/main^{commit}",
    ])
  )
    .toString()
    .trim();
}

export async function mainReferenceWatchPaths(root: string): Promise<string[]> {
  const paths = await git(root, [
    "rev-parse",
    "--path-format=absolute",
    "--git-path",
    "refs/remotes/origin/main",
    "--git-path",
    "packed-refs",
  ]);
  return paths.toString().trim().split("\n");
}

export function parseGitBlobs(
  output: Buffer,
  paths: readonly string[],
): Map<string, string> {
  const files = new Map<string, string>();
  let offset = 0;
  for (const path of paths) {
    const end = output.indexOf(10, offset);
    const header = output.subarray(offset, end).toString();
    const match = /^[0-9a-f]+ blob (\d+)$/.exec(header);
    if (end < 0 || !match)
      throw new Error(`Main reference blob unavailable: ${path}.`);
    const size = Number(match[1]);
    offset = end + 1;
    if (offset + size >= output.length || output[offset + size] !== 10)
      throw new Error(`Main reference blob is incomplete: ${path}.`);
    files.set(path, output.subarray(offset, offset + size).toString());
    offset += size + 1;
  }
  if (offset !== output.length)
    throw new Error("Unexpected main reference blob data.");
  return files;
}

export function mainReferenceFromFiles(
  revision: string,
  files: ReadonlyMap<string, string>,
): AnalysisInput {
  const input: AnalysisInput = {
    source: {
      kind: "reference",
      referenceOrigin: "fetched-main",
      root: "Fetched origin/main",
      revision,
      hash: "",
      dirty: false,
      version: "unavailable",
      validator: "Read-only main snapshot; SDK validation not run",
    },
    records: [],
    categories: [],
    schemas: [],
    errors: [],
    inventoryStatus: "unavailable",
    limitations: [
      "Pinned to fetched origin/main, not a live remote or an npm release. SDK validation and architectural checkout assessment were not run.",
    ],
  };
  const hash = createHash("sha256");
  const axes = new Set(["colorScheme", "contrast", "scale", "platform"]);
  const parsed = new Map<string, unknown>();
  for (const [path, text] of [...files].sort(([a], [b]) =>
    a.localeCompare(b, "en"),
  )) {
    hash.update(path).update("\0").update(text).update("\0");
    try {
      const value: unknown = JSON.parse(text);
      parsed.set(path, value);
      if (
        path.startsWith("packages/design-data/mode-sets/") &&
        value &&
        typeof value === "object" &&
        "name" in value &&
        typeof value.name === "string"
      )
        axes.add(value.name);
    } catch (error) {
      input.errors.push(
        `${path}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  const versions: string[] = [];
  for (const path of [
    "packages/design-data/package.json",
    "packages/design-data-spec/package.json",
  ]) {
    const value = parsed.get(path);
    if (
      !value ||
      typeof value !== "object" ||
      !("version" in value) ||
      typeof value.version !== "string"
    )
      input.errors.push(
        `Main reference package metadata unavailable: ${path}.`,
      );
    else versions.push(value.version);
  }
  input.source.version = versions.join("; ") || "unavailable";
  for (const [path, value] of parsed) {
    if (path.startsWith("packages/design-data-spec/schemas/")) {
      input.schemas.push(
        path.slice("packages/design-data-spec/schemas/".length),
      );
    } else if (
      path.startsWith("packages/design-data/") &&
      !path.endsWith("/package.json")
    ) {
      input.records.push(
        ...referenceRecords(
          path.slice("packages/design-data/".length),
          value,
          [...axes],
          (message) => input.errors.push(message),
        ),
      );
    }
  }
  if (!input.records.some((row) => row.category === "tokens"))
    input.errors.push("Main reference tokens inventory is empty.");
  if (!input.schemas.length)
    input.errors.push("Main reference schemas inventory is empty.");
  input.source.hash = hash.digest("hex");
  input.inventoryStatus = input.errors.length ? "partial" : "complete";
  input.categories = [
    ...new Set(input.records.map((row) => row.category)),
  ].sort();
  input.outputMetadata = referenceOutputMetadata(input.records, [...axes]);
  return input;
}

export async function loadMainReference(
  root: string,
  revision?: string,
): Promise<AnalysisInput> {
  const commit = revision ?? (await mainReferenceRevision(root));
  if (!/^[0-9a-f]{40,64}$/.test(commit))
    throw new Error("Invalid main reference revision.");
  const listing = await git(root, [
    "ls-tree",
    "-r",
    "--name-only",
    "-z",
    commit,
    "--",
    "packages/design-data",
    "packages/design-data-spec/schemas",
    "packages/design-data-spec/package.json",
  ]);
  const paths = listing
    .toString()
    .split("\0")
    .filter((path) => path.endsWith(".json"));
  const blobs = await git(
    root,
    ["cat-file", "--batch"],
    paths.map((path) => `${commit}:${path}\n`).join(""),
  );
  return mainReferenceFromFiles(commit, parseGitBlobs(blobs, paths));
}
