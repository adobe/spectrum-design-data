// Copyright 2026 Adobe. All rights reserved.
import { useMemo } from "react";
import { useAtomValue } from "jotai";
import { releaseReferenceAtom } from "../design-data/referenceState";
import { modeSetsAtom } from "../modes/state";
import { browserModeContextAtom } from "./browserState";
import { browserTokenEditsAtom } from "./browserEdits";
import type { BrowserToken, BrowserTokenEdits } from "./browserModel";
import type { ModeSet } from "../modes/model";
import {
  aggregateReleaseStatuses,
  browserReleaseRecord,
  browserReleaseContext,
  tokenReleaseStatus,
} from "./releaseStatus";

export interface TokenReleaseMode {
  token: BrowserToken;
  modeKey: string;
}

export function useTokenReleaseStatus(
  token?: BrowserToken,
  modeKey?: string,
  modes?: readonly TokenReleaseMode[],
  options?: {
    includeRequiredModes?: boolean;
    modeSets?: readonly ModeSet[];
    edits?: BrowserTokenEdits;
  },
) {
  const reference = useAtomValue(releaseReferenceAtom);
  const workingEdits = useAtomValue(browserTokenEditsAtom);
  const workingModeSets = useAtomValue(modeSetsAtom);
  const edits = options?.edits ?? workingEdits;
  const modeSets = options?.modeSets ?? workingModeSets;
  const includeRequiredModes = options?.includeRequiredModes ?? false;
  const activeMode = useAtomValue(browserModeContextAtom);
  return useMemo(() => {
    const assess = ({ token, modeKey }: TokenReleaseMode) => {
      return tokenReleaseStatus(
        browserReleaseRecord(token, edits, modeKey),
        reference,
        browserReleaseContext(token.type, modeKey, modeSets),
      );
    };
    return modes
      ? aggregateReleaseStatuses(
          modes.map(assess),
          includeRequiredModes ? reference : undefined,
        )
      : token
        ? assess({ token, modeKey: modeKey ?? activeMode.key })
        : aggregateReleaseStatuses([]);
  }, [
    reference,
    edits,
    modeSets,
    activeMode.key,
    token,
    modeKey,
    modes,
    includeRequiredModes,
  ]);
}
