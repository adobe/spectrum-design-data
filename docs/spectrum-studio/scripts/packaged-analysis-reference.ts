// Copyright 2026 Adobe. All rights reserved.
import { createHash } from "node:crypto";
import { loadMainReference } from "./main-reference";
import { canonicalJson } from "../src/features/design-data/canonicalJson";
import type { MainPackagedReference } from "../src/features/design-data/packagedReference";
import type { AnalysisInput } from "../src/features/design-data/comparison";

export function packageMainReference(input: AnalysisInput) {
  if (input.inventoryStatus !== "complete")
    throw new Error(
      `Packaged main inventory is incomplete: ${input.errors.join("; ")}`,
    );
  const snapshot: MainPackagedReference = {
    schemaVersion: 2,
    recordsHash: createHash("sha256")
      .update(canonicalJson(input.records))
      .digest("hex"),
    input,
  };
  return JSON.stringify(snapshot);
}

export async function packagedAnalysisReference(root: string) {
  return packageMainReference(await loadMainReference(root));
}
