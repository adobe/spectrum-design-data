// Copyright 2026 Adobe. All rights reserved.
import { COLOR_PARAMETERS } from "../color-system/resolution";
import { elevationOwnerIds } from "../elevation/output";
import type { ElevationDocument } from "../elevation/model";
import { capabilityOwners } from "../modes/ownership";
import { opacityAxes, type OpacitySource } from "../opacity/generation";
import { NEW_TOKEN_TYPES, type NewTokenType } from "./creationFlow";

export interface ManualModeSource extends OpacitySource {
  elevation?: ElevationDocument;
}

/** Mode sets a manual token varies by when it does not choose its own. */
export function manualTypeModeSetIds(
  source: ManualModeSource,
  type: NewTokenType,
  groupId?: string,
): Set<string> {
  const owners: Partial<Record<string, string>> = capabilityOwners(
    source.modeSets,
  );
  const result = new Set<string>();
  const own = (capability: string) => {
    if (owners[capability]) result.add(owners[capability]);
  };
  if (type === "colors") COLOR_PARAMETERS.forEach(own);
  else if (type === "opacity")
    opacityAxes(source).forEach((axis) => result.add(axis.id));
  else if (type === "typography" && groupId !== "font-family") {
    own("typography.textZoom");
    own("typography.textSize");
  } else if (type === "elevation")
    elevationOwnerIds(source.modeSets, source, source.elevation).forEach(
      (axis) => result.add(axis),
    );
  return result;
}

/**
 * Token types that vary by a mode set, derived from what it drives: the
 * defaults for new tokens, component sizing, and manual tokens that chose it.
 */
export function modeSetTokenTypes(
  source: ManualModeSource,
  modeSetId: string,
): NewTokenType[] {
  const types = new Set<NewTokenType>(
    NEW_TOKEN_TYPES.filter((type) =>
      manualTypeModeSetIds(source, type).has(modeSetId),
    ),
  );
  if (capabilityOwners(source.modeSets)["size.componentSize"] === modeSetId) {
    types.add("size");
    types.add("radius");
  }
  for (const edit of Object.values(source.browserTokenEdits ?? {})) {
    const manual = edit.authoring?.manual;
    if (manual?.modeSetIds?.includes(modeSetId)) types.add(manual.type);
  }
  return NEW_TOKEN_TYPES.filter((type) => types.has(type));
}
