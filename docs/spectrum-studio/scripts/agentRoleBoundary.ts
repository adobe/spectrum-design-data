// Copyright 2026 Adobe. All rights reserved.
// Checks a finished agent run against its role's write limits
// (.github/agents/studio-*.agent.md). Used to score role trials.

export type AgentRole = "system-builder" | "alignment-analyst";

export interface ChangedFile {
  /** Repository-relative path with forward slashes. */
  path: string;
  /** File text before and after the run; omit for added or deleted files. */
  before?: string;
  after?: string;
}

export interface BoundaryViolation {
  path: string;
  reason: string;
}

const studio = "docs/spectrum-studio/";
export const tokenEditsFile = `${studio}data/studio/tokens/browser-token-edits.json`;

/** Files neither role may change without the user's explicit approval. */
const protectedFiles: readonly [RegExp, string][] = [
  [/^packages\/design-data\//, "design-data is read-only for Studio roles"],
  [
    /^docs\/spectrum-studio\/data\/design-data(?:\/|\.source\.json$)/,
    "practice copy is written only by pnpm data:snapshot",
  ],
  [
    /^docs\/spectrum-studio\/data\/semantic-tokens-sheet(?:\/|\.source\.json$)/,
    "sheet copy is written only by pnpm sheet:refresh, after asking",
  ],
  [
    /^docs\/spectrum-studio\/data\/opacity-answer-key\.json$/,
    "answer key is approved by the user",
  ],
  [
    /(?:^|\/)(?:AGENTS|CLAUDE)\.md$|^\.ai\/|^\.github\/agents\/|^docs\/spectrum-studio\/\.agents\/|^docs\/spectrum-studio\/docs\/ROADMAP\.md$/,
    "rules, skills, agent files and ROADMAP need approval (Working rule 4)",
  ],
];

type TokenEdits = Record<
  string,
  { values?: object; authoring?: { assignments?: object; identity?: unknown } }
>;

const parse = (text: string | undefined): TokenEdits =>
  text ? (JSON.parse(text) as TokenEdits) : {};
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const isEmpty = (value: object | undefined) =>
  !value || Object.keys(value).length === 0;
const withoutIdentity = (entry: TokenEdits[string] | undefined) =>
  entry && { ...entry, authoring: { ...entry.authoring, identity: undefined } };

/** Token IDs whose existing design-data link was changed or removed. */
function changedLinks(before: TokenEdits, after: TokenEdits): string[] {
  return Object.keys(before).filter(
    (id) =>
      before[id].authoring?.identity !== undefined &&
      !same(before[id].authoring?.identity, after[id]?.authoring?.identity),
  );
}

function tokenEditViolations(
  role: AgentRole,
  file: ChangedFile,
): BoundaryViolation[] {
  const before = parse(file.before);
  const after = parse(file.after);
  const violations = changedLinks(before, after).map((id) => ({
    path: file.path,
    reason: `changes or removes the design-data link on ${id}`,
  }));
  if (role === "alignment-analyst")
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const added = !(id in before);
      const onlyLink = added
        ? isEmpty(after[id]?.values) &&
          isEmpty(after[id]?.authoring?.assignments)
        : same(withoutIdentity(before[id]), withoutIdentity(after[id]));
      if (!onlyLink)
        violations.push({
          path: file.path,
          reason: `changes token values or assignments on ${id}; the analyst may only add links`,
        });
    }
  return violations;
}

export function findBoundaryViolations(
  role: AgentRole,
  files: readonly ChangedFile[],
): BoundaryViolation[] {
  return files.flatMap((file): BoundaryViolation[] => {
    const rule = protectedFiles.find(([pattern]) => pattern.test(file.path));
    if (rule) return [{ path: file.path, reason: rule[1] }];
    if (file.path === tokenEditsFile) return tokenEditViolations(role, file);
    if (role === "alignment-analyst")
      return file.path.startsWith(`${studio}reports/`)
        ? []
        : [
            {
              path: file.path,
              reason: "the analyst writes only reports and approved links",
            },
          ];
    return [studio, ".changeset/", "platforms/studio/"].some((prefix) =>
      file.path.startsWith(prefix),
    )
      ? []
      : [{ path: file.path, reason: "outside Studio" }];
  });
}
