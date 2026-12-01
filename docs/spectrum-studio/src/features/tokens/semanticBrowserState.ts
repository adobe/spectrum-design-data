// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import { workingTshirtArtifactsAtom } from "../design-data/tshirtState";
import {
  liveTshirtRow,
  selectedTshirtRows,
} from "../design-data/tshirtArtifacts";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import { blockingProjectionIssues } from "../taxonomy/model";
import { primitiveReferencesAtom } from "./primitiveReferenceState";
import { browserModeContextAtom } from "./browserState";
import type { BrowserToken } from "./browserModel";
import { semanticTokenSource } from "./semanticSource";
import { styleArtifactsAtom } from "../styles/state";
import { styleBrowserToken } from "../styles/artifacts";
import { authoringSourceSnapshotAtom } from "../edit-session/state";
import { canonicalTokenModeKey } from "./browserModel";

export const semanticBrowserStateAtom = atom(
  (
    get,
  ):
    | { status: "ready"; tokens: BrowserToken[] }
    | { status: "error"; error: string; tokens: BrowserToken[] } => {
    const state = get(workingTshirtArtifactsAtom);
    const errors: string[] = [];
    const tokens: BrowserToken[] = [];
    const message = (failure: unknown) =>
      failure instanceof Error ? failure.message : String(failure);
    let selection: Record<string, string> = {};
    try {
      selection = Object.fromEntries(
        JSON.parse(get(browserModeContextAtom).key) as [string, string][],
      );
    } catch (failure) {
      return { status: "error", error: message(failure), tokens: [] };
    }
    if (state.status === "error") errors.push(state.error);
    else {
      const registry = get(taxonomyDocumentAtom);
      const references = get(primitiveReferencesAtom);
      // Sizes come from the generated rows, which follow each Structure's Registry sizes.
      const sizesByOwner = new Map<string, Set<string>>();
      for (const row of state.bundle.semantics) {
        const sizes = sizesByOwner.get(row.structureId) ?? new Set<string>();
        sizes.add(row.size);
        sizesByOwner.set(row.structureId, sizes);
      }
      for (const [owner, sizes] of sizesByOwner)
        for (const size of sizes)
          for (const canonical of selectedTshirtRows(
            state.bundle,
            owner,
            size,
            selection,
          )) {
            try {
              const row = liveTshirtRow(canonical, references);
              const source = semanticTokenSource(row, registry);
              const blockingIssues = blockingProjectionIssues(
                source.projection,
              );
              if (blockingIssues.length)
                throw new Error(blockingIssues.join(" "));
              tokens.push({
                ...source,
                description: row.mapping.warning ?? "",
                status: "draft",
                nameOverridden: false,
                valueOverridden: false,
                stale: false,
              });
            } catch (failure) {
              errors.push(message(failure));
            }
          }
    }
    try {
      const styles = get(styleArtifactsAtom);
      const snapshot = get(authoringSourceSnapshotAtom);
      for (const row of styles.rows.filter(
        (row) => row.modeKey === canonicalTokenModeKey(selection),
      )) {
        try {
          tokens.push(styleBrowserToken(row, snapshot));
        } catch (failure) {
          errors.push(message(failure));
        }
      }
      errors.push(...styles.issues.map((issue) => issue.message));
    } catch (failure) {
      errors.push(message(failure));
    }
    return errors.length
      ? { status: "error", tokens, error: [...new Set(errors)].join(" ") }
      : { status: "ready", tokens };
  },
);
