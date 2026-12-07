// Copyright 2026 Adobe. All rights reserved.
import type { EditSessionSnapshot } from "../edit-session/state";
import { createZip } from "../design-data/zipArchive";
import {
  presetDefaultModeId,
  supportedModes,
  type Preset,
  type PresetSizing,
} from "./presets";

/**
 * Applies a preset to an authoring snapshot: size multipliers stack on the
 * authored sizing, each mode set keeps only its supported modes with the
 * preset default first, and an excluded set keeps only its own default mode.
 */
export function applyPresetToSnapshot(
  snapshot: EditSessionSnapshot,
  preset: Preset,
  sizing: PresetSizing,
): EditSessionSnapshot {
  const next = structuredClone(snapshot);
  if (next.componentSizing)
    next.componentSizing.componentSize *= sizing.componentSize;
  next.typography.textSize *= sizing.textSize;
  next.modeSets = next.modeSets.map((set) => {
    const defaultModeId = presetDefaultModeId(preset, set);
    const modes = preset.excludedModeSetIds.includes(set.id)
      ? set.modes.filter((mode) => mode.id === set.defaultModeId)
      : supportedModes(preset, set);
    return { ...set, defaultModeId, modes };
  });
  next.presets = {
    schemaVersion: 1,
    ...(snapshot.presets?.sizeReferenceStructureId && {
      sizeReferenceStructureId: snapshot.presets.sizeReferenceStructureId,
    }),
    presets: [structuredClone(preset)],
  };
  return next;
}

/** A zip with the preset definition and the preset-applied snapshot. */
export function presetExportZip(
  snapshot: EditSessionSnapshot,
  preset: Preset,
  sizing: PresetSizing,
): Uint8Array {
  return createZip([
    {
      path: "preset.json",
      text: `${JSON.stringify({ preset, sizing }, null, 2)}\n`,
    },
    {
      path: "snapshot.json",
      text: `${JSON.stringify(applyPresetToSnapshot(snapshot, preset, sizing), null, 2)}\n`,
    },
  ]);
}
