// Copyright 2026 Adobe. All rights reserved.
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { resolvedElevationAtom } from "../../features/elevation/state";
import {
  isFoundationPublished,
  type FoundationPublishingMetadata,
} from "../../features/foundations/types";
import { resolvedTypographyDocumentAtom } from "../../features/typography/state";

/** View mode documents published data only; "Hide from publishing" leaves an item out entirely. */
export function publishedScales<
  Entry extends { scale: FoundationPublishingMetadata },
>(entries: readonly Entry[]): Entry[] {
  return entries.filter((entry) => isFoundationPublished(entry.scale));
}

/** Foundation pages whose whole document is hidden from publishing. */
export function unpublishedFoundationIds(documents: {
  typography: FoundationPublishingMetadata;
  elevation: FoundationPublishingMetadata;
}): ReadonlySet<string> {
  return new Set(
    (["typography", "elevation"] as const).filter(
      (id) => !isFoundationPublished(documents[id]),
    ),
  );
}

/** Typography or Elevation pages whose whole document is hidden from publishing. */
export function useUnpublishedFoundationIds() {
  const typography = useAtomValue(resolvedTypographyDocumentAtom);
  const elevation = useAtomValue(resolvedElevationAtom);
  return useMemo(
    () => unpublishedFoundationIds({ typography, elevation }),
    [typography, elevation],
  );
}
