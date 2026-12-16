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
import { FoundationViewPage, ViewStage } from "./FoundationViewPage";
import { TokenLink } from "./parts";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { publishedScales } from "./published";
import { pairedScaleSections, type ScaleSectionPair } from "./sectionTitles";
import type { FoundationViewProps } from "./types";
import { useFoundationTokenDetails } from "./useFoundationTokenDetails";

type Generated = { scale: DimensionScale; values: GeneratedDimensionValue[] }[];

/**
 * Each scale's "How it works" followed by its own table. One scale keeps the page's
 * plain table title (`single`).
 */
function useScaleSections(
  generatedAtom: Atom<Generated>,
  explainedAtom: Atom<Map<string, FormulaExplanation>>,
  single: { id: string; title: string },
) {
  const all = useAtomValue(generatedAtom);
  const generated = useMemo(
    () => publishedScales(all).filter((entry) => entry.values.length),
    [all],
  );
  const explained = useAtomValue(explainedAtom);
  const scaleTypes = useAtomValue(scaleTypesAtom);
  const pairs: ScaleSectionPair[] = generated.map(({ scale, values }) => {
    const explanation = explained.get(scale.id);
    return {
      id: scale.id,
      name: scale.name,
      how: explanation && (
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
      scale: (
        <DimensionTable
          label={generated.length > 1 ? scale.name : single.title}
          values={values}
        />
      ),
    };
  });
  return {
    generated,
    sections: pairedScaleSections(pairs, {
      noun: "scale",
      verb: "works",
      single,
    }),
  };
}

function Tile({
  children,
  name,
  value,
  details,
}: {
  children: ReactNode;
  name: string;
  value?: number;
  /** Makes the whole tile open the token's details dialog; children must then be phrasing content. */
  details?: ReturnType<typeof useFoundationTokenDetails>;
}) {
  const token = details?.find(name);
  const label = (
    <>
      {children}
      <TokenNameTag name={token?.name ?? name} />
      {value !== undefined && <span>{`${formatNumber(value)}px`}</span>}
    </>
  );
  if (!token) return <div className="fvTile">{label}</div>;
  return (
    <TokenLink name={name} details={details!}>
      <span className="fvTile">{label}</span>
    </TokenLink>
  );
}

export function SpacingView({
  header,
  title,
  description,
}: FoundationViewProps) {
  const { generated, sections } = useScaleSections(
    generatedSpacingAtom,
    explainedSpacingAtom,
    { id: "scale", title: "Spacing scale" },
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
  const { generated, sections } = useScaleSections(
    generatedSizeAtom,
    explainedSizeAtom,
    { id: "scale", title: "Full size scale" },
  );
  const values = generated.flatMap((entry) => entry.values);
  return (
    <FoundationViewPage
      id="size"
      header={header}
      title={title}
      description={description}
      empty={values.length ? undefined : "No published size scales."}
      sections={values.length ? sections : []}
    />
  );
}

export function RadiusView({
  header,
  title,
  description,
}: FoundationViewProps) {
  const all = useAtomValue(generatedRadiusAtom);
  const details = useFoundationTokenDetails();
  const values = useMemo(
    () => publishedScales(all).flatMap((entry) => entry.values),
    [all],
  );
  return (
    <>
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
                            details={details}
                          >
                            <span
                              className="fvBox"
                              style={{
                                display: "block",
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
      {details.dialog}
    </>
  );
}
