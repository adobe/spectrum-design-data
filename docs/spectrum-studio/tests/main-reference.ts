// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, isAbsolute } from "node:path";
import { promisify } from "node:util";
import {
  loadMainReference,
  mainReferenceRevision,
  mainReferenceWatchPaths,
  mainReferenceFromFiles,
  parseGitBlobs,
} from "../scripts/main-reference";

const files = new Map([
  ["packages/design-data/package.json", '{"version":"1.0"}'],
  ["packages/design-data-spec/package.json", '{"version":"2.0"}'],
  [
    "packages/design-data/tokens/size.json",
    JSON.stringify([
      {
        uuid: "main-row",
        conceptId: "main-concept",
        name: { property: "size", density: "compact" },
        value: { value: 8, unit: "px" },
      },
    ]),
  ],
  [
    "packages/design-data/mode-sets/density.json",
    '{"uuid":"density","name":"density","default":"compact","modes":["compact","comfortable"]}',
  ],
  ["packages/design-data-spec/schemas/token.json", "{}"],
]);
const first = mainReferenceFromFiles("a".repeat(40), files);
assert.equal(first.source.referenceOrigin, "fetched-main");
assert.equal(first.source.revision, "a".repeat(40));
assert.equal(first.source.dirty, false);
assert.equal(first.inventoryStatus, "complete", first.errors.join("\n"));
assert.deepEqual(
  first.records.find((row) => row.identity === "main-row")?.context,
  { density: "compact" },
);
assert.equal(
  mainReferenceFromFiles("b".repeat(40), files).source.hash,
  first.source.hash,
);
const changed = new Map(files);
changed.set(
  "packages/design-data/tokens/size.json",
  files
    .get("packages/design-data/tokens/size.json")!
    .replace('"value":8', '"value":9'),
);
assert.notEqual(
  mainReferenceFromFiles("a".repeat(40), changed).source.hash,
  first.source.hash,
);
const broken = new Map(files);
broken.set("packages/design-data/tokens/size.json", "[null]");
assert.equal(
  mainReferenceFromFiles("a".repeat(40), broken).inventoryStatus,
  "partial",
);
const missing = mainReferenceFromFiles("a".repeat(40), new Map());
assert.equal(missing.inventoryStatus, "partial");
assert(missing.errors.some((issue) => issue.includes("tokens inventory")));
assert(missing.errors.some((issue) => issue.includes("schemas inventory")));

const texts = ["Unicode data: \u00e9\n", "{}"];
const blobs = Buffer.concat(
  texts.map((text) =>
    Buffer.concat([
      Buffer.from(`abc blob ${Buffer.byteLength(text)}\n`),
      Buffer.from(text),
      Buffer.from("\n"),
    ]),
  ),
);
assert.deepEqual(
  [...parseGitBlobs(blobs, ["first", "second"]).values()],
  texts,
);
assert.throws(
  () => parseGitBlobs(blobs.subarray(0, -1), ["first", "second"]),
  /incomplete/,
);
assert.throws(
  () => parseGitBlobs(Buffer.from("abc missing\n"), ["first"]),
  /unavailable/,
);
assert.throws(() => parseGitBlobs(blobs, ["first"]), /Unexpected/);
const fixture = await mkdtemp(join(tmpdir(), "studio-main-reference-"));
const runGit = async (...args: string[]) =>
  (
    await promisify(execFile)(
      "git",
      [
        "-C",
        fixture,
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "user.name=Studio fixture",
        "-c",
        "user.email=fixture@example.invalid",
        ...args,
      ],
      { timeout: 5_000 },
    )
  ).stdout.trim();
try {
  await runGit("init", "--quiet");
  for (const [path, text] of files) {
    await mkdir(dirname(join(fixture, path)), { recursive: true });
    await writeFile(join(fixture, path), text);
  }
  await runGit("add", ".");
  await runGit("commit", "--quiet", "-m", "Fixture main data");
  const revision = await runGit("rev-parse", "HEAD");
  await assert.rejects(mainReferenceRevision(fixture), /origin\/main/);
  await runGit("update-ref", "refs/remotes/origin/main", revision);
  await writeFile(
    join(fixture, "packages/design-data/tokens/size.json"),
    "invalid working data",
  );
  const pinned = await loadMainReference(fixture);
  assert.equal(pinned.inventoryStatus, "complete", pinned.errors.join("\n"));
  assert.equal(pinned.source.revision, revision);
  assert.equal(
    pinned.records.find((row) => row.identity === "main-row")?.value,
    8,
  );
  const paths = await mainReferenceWatchPaths(fixture);
  assert.equal(paths.length, 2);
  assert(paths.every(isAbsolute));
  await writeFile(
    join(fixture, "packages/design-data/tokens/size.json"),
    changed.get("packages/design-data/tokens/size.json")!,
  );
  await runGit("add", ".");
  await runGit("commit", "--quiet", "-m", "Fixture branch-only change");
  assert.equal((await loadMainReference(fixture)).source.revision, revision);
  assert.equal(
    (await loadMainReference(fixture)).source.hash,
    pinned.source.hash,
  );
  const next = await runGit("rev-parse", "HEAD");
  await runGit("update-ref", "refs/remotes/origin/main", next);
  assert.equal(
    (await loadMainReference(fixture)).records.find(
      (row) => row.identity === "main-row",
    )?.value,
    9,
  );
  assert.equal(
    (await loadMainReference(fixture, revision)).source.hash,
    pinned.source.hash,
  );
} finally {
  await rm(fixture, { recursive: true, force: true });
}
console.log(
  "Main reference fixtures: committed records, custom modes, hashes and batch framing passed.",
);
