// Copyright 2026 Adobe. All rights reserved.
import type { DimensionDocument } from "../scales/foundation";
import type { ElevationDocument } from "../elevation/model";
import { clampScaleRange } from "../scales/stepNames";
import { tokenUuid } from "./model";
import type { ColorSystemDocument } from "../color-system/model";
import { dataVisMemberId } from "../color-system/data-vis/identity";
import type { TypographyDocument } from "../typography/model";
import {
  iconScaleRange,
  WORKFLOW_ICON_SCALE_ID,
  type IconScale,
  type IconsDocument,
} from "../icons/model";
import { typographyTokenGroups } from "../typography/typographyTokens";

export type PrimitiveReferenceFamily =
  | "size"
  | "spacing"
  | "radius"
  | "icons"
  | "elevation"
  | "color"
  | "typography";
export const authoringReferencePattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Icons scales moved from Size and keep Size's identity key, so their IDs and links stay stable. */
export const identityFamily = <T extends string>(family: T) =>
  family === "icons" ? "size" : family;

/**
 * Workflow icon sizes were once published by Typography as `workflow-icon-size`. Icons now
 * publishes them and keeps that identity key, so their token IDs and alias links stay stable.
 */
const WORKFLOW_ICON_IDENTITY = "authoring-typography:v1:workflow-icon-size";

export function primitiveReferenceId(
  family: PrimitiveReferenceFamily,
  sourceId: string,
  index: number,
) {
  if (family === "typography")
    return tokenUuid(
      `authoring-typography:v1:${sourceId.replace(/^typography:/, "")}:${index}`,
    );
  if (family === "icons" && sourceId === WORKFLOW_ICON_SCALE_ID)
    return tokenUuid(`${WORKFLOW_ICON_IDENTITY}:${index}`);
  return tokenUuid(
    `authoring-primitive:v1:${identityFamily(family)}:${sourceId}:${index}`,
  );
}
export function typographyReferenceCoordinates(document: TypographyDocument) {
  const coordinates = new Map<
    string,
    { metricId: string; unit?: "px" | "multiplier" }
  >();
  for (const font of document.fonts)
    coordinates.set(font.conceptId, { metricId: "font-family" });
  for (const group of typographyTokenGroups(document)) {
    for (
      let index = -Math.abs(Math.round(document.smallSizes));
      index <= Math.round(document.largeSizes);
      index++
    ) {
      coordinates.set(
        primitiveReferenceId("typography", `typography:${group.id}`, index),
        { metricId: group.id, unit: group.isUnitless ? "multiplier" : "px" },
      );
    }
  }
  return coordinates;
}

export function dimensionReferenceIds(
  family: "size" | "spacing" | "radius" | "icons",
  document: Pick<DimensionDocument, "scales">,
) {
  return new Set(
    document.scales.flatMap((scale) => {
      const { below, above } = clampScaleRange(scale.below, scale.above);
      return Array.from({ length: below + above + 1 }, (_, offset) =>
        primitiveReferenceId(family, scale.id, offset - below),
      );
    }),
  );
}

/** Reference IDs of named icon scales; Workflow and Line height scales span Typography's type steps. */
export function iconReferenceIds(
  scales: readonly IconScale[],
  typography?: Pick<TypographyDocument, "smallSizes" | "largeSizes">,
) {
  return dimensionReferenceIds("icons", {
    scales: scales.map((scale) => ({
      ...scale,
      ...(typography ? iconScaleRange(scale, typography) : {}),
    })),
  });
}

export function elevationReferenceIds(document: ElevationDocument) {
  const { below, above } = clampScaleRange(document.below, document.above);
  return new Set(
    document.layers.length
      ? Array.from({ length: below + above + 1 }, (_, offset) =>
          primitiveReferenceId("elevation", document.id, offset - below),
        )
      : [],
  );
}

export function availablePrimitiveReferences(sources: {
  spacing: DimensionDocument;
  size: DimensionDocument;
  radius: DimensionDocument;
  elevation: ElevationDocument;
  color?: ColorSystemDocument;
  typography?: TypographyDocument;
  icons?: IconsDocument;
}) {
  const available = new Map<string, PrimitiveReferenceFamily>();
  for (const family of ["spacing", "size", "radius"] as const) {
    for (const id of dimensionReferenceIds(family, sources[family]))
      available.set(id, family);
  }
  if (sources.icons)
    for (const id of iconReferenceIds(
      sources.icons.scales.filter((scale) => scale.nameRef),
      sources.typography,
    ))
      available.set(id, "icons");
  for (const id of elevationReferenceIds(sources.elevation))
    available.set(id, "elevation");
  for (const scale of sources.color?.dataVisScales ?? [])
    if (scale.kind === "categorical") {
      for (const member of scale.members)
        available.set(dataVisMemberId(scale.id, member.id), "color");
    }
  if (sources.typography)
    for (const id of typographyReferenceCoordinates(sources.typography).keys())
      available.set(id, "typography");
  return available;
}
