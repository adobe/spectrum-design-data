// Copyright 2026 Adobe. All rights reserved.
import { useAtomValue } from "jotai";
import { useMemo, type ReactNode } from "react";
import { CardVisual } from "./CardVisual";
import { CategoryIcon } from "./CategoryIcon";
import { primitiveReferencesAtom } from "../features/tokens/primitiveReferenceState";
import { generatedIconsAtom } from "../features/icons/state";
import { isFoundationPublished } from "../features/foundations/types";
import { opacityResultAtom } from "../features/opacity/state";
import { elementsSurfaceStyleAtom } from "../state/view/elementsSurface";
import {
  FOUNDATION_PAGES,
  foundationSamples,
} from "../features/authoringPages";
import {
  cardVisual,
  iconCardItems,
  opacityCardItems,
  referenceCardItem,
} from "../features/authoringCardVisuals";

/** The card picture of each foundation page, keyed by page id. */
export function useFoundationCardPreviews(): Map<string, ReactNode> {
  const references = useAtomValue(primitiveReferencesAtom);
  const icons = useAtomValue(generatedIconsAtom);
  const opacity = useAtomValue(opacityResultAtom);
  // Card pictures sit on the generated background of the previewed mode, so dark mode reads as dark.
  const surface = useAtomValue(elementsSurfaceStyleAtom);
  return useMemo(
    () =>
      new Map(
        FOUNDATION_PAGES.map((foundation) => {
          const items =
            foundation.id === "opacity"
              ? opacityCardItems(opacity.levels, opacity.issues)
              : foundation.id === "icons"
                ? iconCardItems(
                    icons.find(({ scale }) => isFoundationPublished(scale)),
                  )
                : foundationSamples(
                    references,
                    foundation.category,
                    Number.POSITIVE_INFINITY,
                  ).map(referenceCardItem);
          const visual = cardVisual(items, {
            lengthLayout:
              "lengthLayout" in foundation
                ? foundation.lengthLayout
                : undefined,
          });
          return [
            foundation.id,
            <CardVisual
              key={foundation.id}
              visual={visual}
              style={surface}
              fallback={<CategoryIcon category={foundation.category} />}
            />,
          ];
        }),
      ),
    [references, icons, opacity, surface],
  );
}
