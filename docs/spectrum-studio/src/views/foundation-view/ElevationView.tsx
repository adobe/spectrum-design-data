// Copyright 2026 Adobe. All rights reserved.
import { Text } from "@react-spectrum/s2";
import { useAtomValue } from "jotai";
import { useMemo, type ReactNode } from "react";
import type { GeneratedShadow } from "../../features/elevation/model";
import {
  explainElevationLayer,
  shadowCss,
} from "../../features/elevation/generate";
import { elevationTokenName } from "../../features/elevation/output";
import {
  generatedElevationAtom,
  resolvedElevationAtom,
} from "../../features/elevation/state";
import { formatNumber } from "../../features/scales/formulaExplain";
import { summarizeScaleType } from "../../features/scales/scaleType";
import { ELEVATION_FORMULAS } from "../../features/elevation/formulas";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { isFoundationPublished } from "../../features/foundations/types";
import { elementsSurfaceStyleAtom } from "../../state/view/elementsSurface";
import { FormulaSection } from "./FormulaSection";
import { FoundationTokenTable } from "./FoundationTokenTable";
import {
  FoundationViewPage,
  ViewStage,
  type FoundationViewSection,
} from "./FoundationViewPage";
import type { FoundationViewProps } from "./types";
import { Term } from "./parts";
import { howItWorksTitle } from "./sectionTitles";

const px = (value: number) => `${formatNumber(value)}px`;

export function ElevationView({
  header,
  title,
  description,
}: FoundationViewProps) {
  const document = useAtomValue(resolvedElevationAtom);
  const published = isFoundationPublished(document);
  const levels = useAtomValue(generatedElevationAtom);
  const registry = useAtomValue(taxonomyDocumentAtom);
  const surface = useAtomValue(elementsSurfaceStyleAtom);
  const names = useMemo(
    () => levels.map((level) => elevationTokenName(document, level, registry)),
    [document, levels, registry],
  );
  const several = document.layers.length > 1;

  const formulaSections: FoundationViewSection[] = document.layers.flatMap(
    (layer, position) => {
      const explanation = explainElevationLayer(document, layer);
      const formula = ELEVATION_FORMULAS.find(
        (item) => item.id === layer.scaleTypeId,
      );
      if (!explanation || !formula || !levels.length) return [];
      const values = levels.map((level, at) => {
        const blur =
          level.shadows.find((shadow) => shadow.layerId === layer.id)?.blur ??
          0;
        return { index: level.index, name: names[at]!, raw: blur, value: blur };
      });
      return [
        {
          id: `how-${layer.id}`,
          ...(position === 0 && !several
            ? { title: "How it works" }
            : howItWorksTitle(layer.label)),
          content: (
            <FormulaSection
              explanation={explanation}
              values={values}
              label={`${layer.label} blur`}
              summary={summarizeScaleType(formula)}
            />
          ),
        },
      ];
    },
  );

  const dark = surface.color !== "#000000";
  const sections: FoundationViewSection[] = levels.length
    ? [
        ...formulaSections,
        {
          id: "levels",
          title: "Elevation levels",
          content: (
            <ViewStage style={{ colorScheme: dark ? "dark" : "light" }}>
              <div className="fvElevGrid">
                {levels.map((level, at) => (
                  <div
                    key={level.id}
                    className="fvElevCard"
                    style={{ boxShadow: shadowCss(level) }}
                  >
                    <strong>{names[at]}</strong>
                    {level.shadows.map((shadow) => (
                      <span key={shadow.layerId} className="fvElevValues">
                        {`y ${px(shadow.offsetY)} · blur ${px(shadow.blur)}`}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </ViewStage>
          ),
        },
        {
          id: "values",
          title: "Values",
          content: (
            <FoundationTokenTable
              label="Elevation values"
              extraColumns={[
                ...(several
                  ? [{ id: "shadow", label: "Shadow", width: 120 }]
                  : []),
                { id: "y", label: "y", width: 80 },
                { id: "blur", label: "Blur", width: 80 },
                { id: "color", label: "Color", width: 180 },
              ]}
              rows={levels.map((level, at) => {
                const lines = (
                  text: (shadow: GeneratedShadow) => ReactNode,
                ) => (
                  <div className="fvTableLines">
                    {level.shadows.map((shadow) => (
                      <span key={shadow.layerId}>{text(shadow)}</span>
                    ))}
                  </div>
                );
                return {
                  name: names[at]!,
                  value: shadowCss(level),
                  extra: [
                    ...(several
                      ? [
                          lines((shadow) => {
                            const layer = document.layers.find(
                              (item) => item.id === shadow.layerId,
                            );
                            return layer && <Term name={layer.label} />;
                          }),
                        ]
                      : []),
                    lines((shadow) => px(shadow.offsetY)),
                    lines((shadow) => px(shadow.blur)),
                    lines((shadow) => (
                      <code className="fvCode">{shadow.color}</code>
                    )),
                  ],
                };
              })}
            />
          ),
        },
      ]
    : [
        {
          id: "levels",
          title: "Elevation levels",
          content: <Text>No shadows</Text>,
        },
      ];

  return (
    <FoundationViewPage
      id="elevation"
      header={header}
      title={title}
      description={description}
      empty={published ? undefined : "Elevation is not published."}
      sections={published ? sections : []}
    />
  );
}
