// Copyright 2026 Adobe. All rights reserved.
import { tokenDisplayName, type ResolvedToken } from "./model";
import type { BrowserTokenEdits } from "./browserEditTypes";
import type { ColorSystemDocument } from "../color-system/model";
import { normalizeManualColorOutput } from "./colorOutput";
import { tokenEdit } from "./canonicalIdentity";
import { resolveBrowserTokens } from "./browserResolution";
import { browserColorSources } from "./colorBrowserSources";
import { ColorOutputError } from "../color-system/outputContrast";
import type { ModeSet } from "../modes/model";
import { modeSetDefaultMode } from "../modes/combinations";

export function canonicalTokenModeKey(selection: Record<string, string>) {
  return JSON.stringify(
    Object.entries(selection).sort(([first], [second]) =>
      first.localeCompare(second),
    ),
  );
}

/**
 * The full mode key of one exported row: every mode set, with the row's mode
 * from `context` (mode-set key -> mode key) or the set's default. Color hand
 * edits are stored under this key.
 */
export function contextTokenModeKey(
  modeSets: readonly ModeSet[],
  context: Readonly<Record<string, unknown>>,
): string {
  return canonicalTokenModeKey(
    Object.fromEntries(
      modeSets.flatMap((modeSet) => {
        const mode =
          modeSet.modes.find((item) => item.key === context[modeSet.key]) ??
          modeSetDefaultMode(modeSet);
        return mode ? [[modeSet.id, mode.id]] : [];
      }),
    ),
  );
}

export function tokenModePairs(modeKey: string): [string, string][] {
  const selection: unknown = JSON.parse(modeKey);
  if (!Array.isArray(selection))
    throw new Error("This token has an invalid mode assignment.");
  const pairs: [string, string][] = [];
  for (const pair of selection) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      typeof pair[0] !== "string" ||
      typeof pair[1] !== "string"
    )
      throw new Error("This token has an invalid mode assignment.");
    pairs.push([pair[0], pair[1]]);
  }
  return pairs;
}

export function resolveBrowserColorToken(
  token: ResolvedToken,
  edits: BrowserTokenEdits,
  modeKey: string,
  document?: ColorSystemDocument,
): ResolvedToken {
  const edit = tokenEdit(edits, token.uuid);
  if (!edit)
    return document ? normalizeManualColorOutput(token, document) : token;
  const name = edit.name,
    value = edit.values[modeKey];
  const resolved = {
    ...token,
    name:
      name === undefined ? token.name : { colorName: name, contrastValue: "" },
    value: value ? String(value.value) : token.value,
    nameOverridden: token.nameOverridden || name !== undefined,
    valueOverridden: token.valueOverridden || value !== undefined,
    stale:
      token.stale ||
      !!(value && value.baseline !== token.generated.value) ||
      !!(
        edit.nameBaseline &&
        edit.nameBaseline !== tokenDisplayName(token.generated.name)
      ),
  };
  return document ? normalizeManualColorOutput(resolved, document) : resolved;
}

export function resolveBrowserColorTokens(
  tokens: ResolvedToken[],
  edits: BrowserTokenEdits,
  modeKey: string,
  document: ColorSystemDocument,
  onBlocked?: (token: ResolvedToken, error: ColorOutputError) => void,
): ResolvedToken[] {
  const evaluate = (token: ResolvedToken, resolve: () => ResolvedToken) => {
    try {
      return [resolve()];
    } catch (error) {
      if (!onBlocked || !(error instanceof ColorOutputError)) throw error;
      onBlocked(token, error);
      return [];
    }
  };
  const legacy = tokens.flatMap((token) =>
    evaluate(token, () =>
      resolveBrowserColorToken(token, edits, modeKey, document),
    ),
  );
  if (
    !Object.values(edits).some(
      (edit) =>
        Object.keys(edit.authoring?.assignments ?? {}).length ||
        edit.authoring?.lifecycle?.frozen,
    )
  )
    return legacy;
  const resolved = new Map(
    resolveBrowserTokens(browserColorSources(legacy), edits, modeKey).map(
      (row) => [row.sourceId ?? row.id, row],
    ),
  );
  return legacy.flatMap((token) =>
    evaluate(token, () => {
      const row = resolved.get(token.uuid);
      if (!row) throw new Error(`Color token ${token.uuid} is unavailable.`);
      if (row.validationError) throw new Error(row.validationError);
      return normalizeManualColorOutput(
        {
          ...token,
          value: String(row.value),
          valueOverridden: row.valueOverridden,
          stale: row.stale,
        },
        document,
      );
    }),
  );
}
