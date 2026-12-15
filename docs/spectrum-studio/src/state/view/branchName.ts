// Copyright 2026 Adobe. All rights reserved.

// Characters Git never allows in a ref name (see `git check-ref-format`).
const FORBIDDEN = new Set(["~", "^", ":", "?", "*", "[", "\\"]);
const isControl = (character: string) => {
  const code = character.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
};

/** Fixes typing that has one obvious Git-safe form; anything else is left for `branchNameError`. */
export function formatBranchName(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/\/{2,}/g, "/")
    .replace(/\.{2,}/g, ".");
}

/** Removes leading and trailing dashes, dots and slashes, which Git rejects there. */
export function trimBranchName(name: string): string {
  return name.replace(/^[-./]+|[-./]+$/g, "");
}

/** Returns why a formatted name isn't a valid new branch, or null when it is. */
export function branchNameError(
  name: string,
  existing: readonly string[],
): string | null {
  const forbidden = [
    ...new Set(
      [...name].map((character) =>
        isControl(character)
          ? "control characters"
          : FORBIDDEN.has(character)
            ? `“${character}”`
            : null,
      ),
    ),
  ].filter((label) => label != null);
  if (forbidden.length)
    return `Branch names can't include ${forbidden.join(", ")}.`;
  if (name.includes("@{")) return "Branch names can't include “@{”.";
  const trimmed = trimBranchName(name);
  if (trimmed === "@") return "“@” on its own isn't a valid branch name.";
  const parts = trimmed.split("/");
  if (parts.some((part) => part.startsWith(".")))
    return "No part between slashes can start with a dot.";
  if (parts.some((part) => part.endsWith(".lock")))
    return "No part between slashes can end with “.lock”.";
  if (existing.includes(trimmed))
    return `A branch named “${trimmed}” already exists.`;
  return null;
}
