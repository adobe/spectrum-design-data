// Copyright 2026 Adobe. All rights reserved.
// Checks every i-button text in Quiet blueprint's content/explainers.ts:
//   - the body has at most 45 words (an i explains a label; longer text belongs on the sheet),
//   - the title is sentence case (only the first word, acronyms, and product names capitalized),
//   - every entry is used somewhere in the variation (TypeScript already rejects unknown ids).
//
//   node scripts/check-explainers.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EXPLAINERS } from "../app/content/explainers.ts";

const ROOT = path.resolve(fileURLToPath(new URL("../app", import.meta.url)));
const MAX_WORDS = 45;
const PROPER = new Set([
  "Spectrum",
  "Figma",
  "Homebrew",
  "React",
  "Web",
  "Components",
]);

function sources(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (
      /\.(ts|tsx)$/.test(name) &&
      !full.endsWith(path.join("content", "explainers.ts"))
    )
      out.push(readFileSync(full, "utf8"));
  }
  return out;
}

const code = sources(ROOT).join("\n");
const problems = [];
for (const [id, entry] of Object.entries(EXPLAINERS)) {
  const count = entry.body.split(/\s+/).filter(Boolean).length;
  if (count > MAX_WORDS)
    problems.push(
      `${id}: body has ${count} words; keep it to ${MAX_WORDS} or move it onto the sheet.`,
    );
  const [, ...rest] = entry.title.split(/\s+/);
  const shouting = rest.filter(
    (w) => /^[A-Z][a-z]/.test(w) && !PROPER.has(w.replace(/[^\w]/g, "")),
  );
  if (shouting.length)
    problems.push(
      `${id}: title "${entry.title}" is not sentence case (${shouting.join(", ")}).`,
    );
  if (!code.includes(`'${id}'`) && !code.includes(`"${id}"`))
    problems.push(`${id}: no InfoTip uses this entry; use it or delete it.`);
}

if (problems.length) {
  console.error(`Explainer problems:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(
  `Explainers are within limits (${Object.keys(EXPLAINERS).length} entries).`,
);
