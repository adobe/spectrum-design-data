// Copyright 2026 Adobe. All rights reserved.
import { useAtomValue, type Atom } from "jotai";
import { useMemo, type ReactNode } from "react";
import { summarizeScaleType } from "../../features/scales/scaleType";
import type { FormulaExplanation } from "../../features/scales/formulaExplain";
import { formatNumber } from "../../features/scales/formulaExplain";
import type {
  DimensionScale,
  GeneratedDimensionValue,
} from "../../features/scales/foundation";
import {
  explainedSpacingAtom,
  generatedSpacingAtom,
} from "../../features/spacing/state";
import {
  explainedSizeAtom,
  generatedSizeAtom,
} from "../../features/size/state";
import { generatedRadiusAtom } from "../../features/radius/state";
import { scaleTypesAtom } from "../../features/logic/scaleTypeLibrary";
import { resolveScaleType } from "../../features/scales/scaleType";
import { DimensionTable } from "./DimensionTable";
import { FormulaSection } from "./FormulaSection";
import {
  FoundationViewPage,
  ViewStage,
  type FoundationViewSection,
} from "./FoundationViewPage";
import { publishedScales } from "./published";
import type { FoundationViewProps } from "./types";

type Generated = { scale: DimensionScale; values: GeneratedDimensionValue[] }[];

/** One "How it works" section per scale; the first keeps the plain title. */
function useFormulaSections(
  generatedAtom: Atom<Generated>,
  explainedAtom: Atom<Map<string, FormulaExplanation>>,
) {
  const all = useAtomValue(generatedAtom);
  const generated = useMemo(() => publishedScales(all), [all]);
  const explained = useAtomValue(explainedAtom);
  const scaleTypes = useAtomValue(scaleTypesAtom);
  const sections: FoundationViewSection[] = generated.flatMap(
    ({ scale, values }, position) => {
      const explanation = explained.get(scale.id);
      if (!explanation || !values.length) return [];
      return [
        {
          id: `how-${scale.id}`,
          title:
            position === 0
              ? "How it works"
              : `How ${scale.name.toLowerCase()} works`,
          content: (
            <FormulaSection
              explanation={explanation}
              values={values}
              startStep={scale.startStep}
              label={scale.name}
              summary={summarizeScaleType(
                resolveScaleType(scaleTypes, scale.scaleTypeId),
              )}
            />
          ),
        },
      ];
    },
  );
  return { generated, sections };
}

function Tile({
  children,
  name,
  value,
}: {
  children: ReactNode;
  name: string;
  value?: number;
}) {
  return (
    <div className="fvTile">
      {children}
      <code className="fvCode">{name}</code>
      {value !== undefined && <span>{`${formatNumber(value)}px`}</span>}
    </div>
  );
}

export function SpacingView({
  header,
  title,
  description,
}: FoundationViewProps) {
  const { generated, sections } = useFormulaSections(
    generatedSpacingAtom,
    explainedSpacingAtom,
  );
  const values = generated.flatMap((entry) => entry.values);
  const demo = values.filter((entry) => entry.index >= 0 && entry.value <= 48);
  return (
    <FoundationViewPage
      id="spacing"
      header={header}
      title={title}
      description={description}
      empty={values.length ? undefined : "No published spacing scales."}
      sections={
        values.length
          ? [
              ...sections,
              {
                id: "scale",
                title: "Spacing scale",
                content: (
                  <DimensionTable label="Spacing scale" values={values} />
                ),
              },
              {
                id: "in-use",
                title: "Spacing between items",
                content: (
                  <ViewStage>
                    <div className="fvGapDemo">
                      {demo.map((entry) => (
                        <Tile key={entry.name} name={entry.name}>
                          <div
                            className="fvGapPair"
                            style={{ gap: entry.value }}
                          >
                            <span />
                            <span />
                          </div>
                        </Tile>
                      ))}
                    </div>
                  </ViewStage>
                ),
              },
            ]
          : []
      }
    />
  );
}

export function SizeView({ header, title, description }: FoundationViewProps) {
  const { generated, sections } = useFormulaSections(
    generatedSizeAtom,
    explainedSizeAtom,
  );
  const values = generated.flatMap((entry) => entry.values);
  const small = values.filter((entry) => entry.value <= 96);
  return (
    <FoundationViewPage
      id="size"
      header={header}
      title={title}
      description={description}
      empty={values.length ? undefined : "No published size scales."}
      sections={
        values.length
          ? [
              ...sections,
              {
                id: "small",
                title: "Small sizes",
                content: (
                  <ViewStage>
                    <div className="fvTiles">
                      {small.map((entry) => (
                        <Tile
                          key={entry.name}
                          name={entry.name}
                          value={entry.value}
                        >
                          <div
                            className="fvBox"
                            style={{ width: entry.value, height: entry.value }}
                          />
                        </Tile>
                      ))}
                    </div>
                  </ViewStage>
                ),
              },
              {
                id: "scale",
                title: "Full size scale",
                content: (
                  <DimensionTable label="Full size scale" values={values} />
                ),
              },
            ]
          : []
      }
    />
  );
}

export function RadiusView({
  header,
  title,
  description,
}: FoundationViewProps) {
  const all = useAtomValue(generatedRadiusAtom);
  const values = useMemo(
    () => publishedScales(all).flatMap((entry) => entry.values),
    [all],
  );
  return (
    <FoundationViewPage
      id="radius"
      header={header}
      title={title}
      description={description}
      empty={values.length ? undefined : "No published radius scales."}
      sections={
        values.length
          ? [
              {
                id: "scale",
                title: "Radius scale",
                content: (
                  <ViewStage>
                    <div className="fvTiles">
                      {values.map((entry) => (
                        <Tile
                          key={entry.name}
                          name={entry.name}
                          value={entry.value}
                        >
                          <div
                            className="fvBox"
                            style={{
                              width: 72,
                              height: 72,
                              borderRadius: entry.value,
                            }}
                          />
                        </Tile>
                      ))}
                    </div>
                  </ViewStage>
                ),
              },
              {
                id: "on-controls",
                title: "On controls",
                content: (
                  <ViewStage>
                    <div className="fvTiles">
                      {values
                        .filter((_, position) => position % 3 === 0)
                        .map((entry) => (
                          <Tile key={entry.name} name={entry.name}>
                            <div
                              className="fvBox"
                              style={{
                                width: 96,
                                height: 32,
                                borderRadius: entry.value,
                              }}
                            />
                          </Tile>
                        ))}
                    </div>
                  </ViewStage>
                ),
              },
            ]
          : []
      }
    />
  );
}
