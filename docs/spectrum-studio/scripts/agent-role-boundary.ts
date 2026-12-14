// Copyright 2026 Adobe. All rights reserved.
// Lists files an agent run changed outside its role's limits.
// Usage: agent-role-boundary.ts system-builder|alignment-analyst [base-ref]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { studioRoot } from "./checkInventory";
import {
  findBoundaryViolations,
  tokenEditsFile,
  type AgentRole,
  type ChangedFile,
} from "./agentRoleBoundary";

const [role, base = "HEAD"] = process.argv.slice(2) as [AgentRole, string?];
if (role !== "system-builder" && role !== "alignment-analyst") {
  console.error(
    "Usage: agent-role-boundary.ts system-builder|alignment-analyst [base-ref]",
  );
  process.exit(2);
}

const repo = resolve(studioRoot, "../..");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8" });
const lines = (text: string) => text.split("\n").filter(Boolean);
const paths = [
  ...new Set([
    ...lines(git("diff", "--name-only", base)),
    ...lines(git("ls-files", "--others", "--exclude-standard")),
  ]),
];

const files: ChangedFile[] = paths.map((path) => {
  if (path !== tokenEditsFile) return { path };
  const full = join(repo, path);
  let before: string | undefined;
  try {
    before = git("show", `${base}:${path}`);
  } catch {
    before = undefined;
  }
  return {
    path,
    before,
    after: existsSync(full) ? readFileSync(full, "utf8") : undefined,
  };
});

const violations = findBoundaryViolations(role, files);
console.log(
  `${paths.length} changed file(s) since ${base}; ${violations.length} outside the ${role} role.`,
);
for (const { path, reason } of violations) console.log(`- ${path}: ${reason}`);
if (violations.length) process.exitCode = 1;
