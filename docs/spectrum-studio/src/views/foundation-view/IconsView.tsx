// Copyright 2026 Adobe. All rights reserved.
import { TextField } from "@react-spectrum/s2";
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import {
  IconSamplePicker,
  LazySpectrumIcon,
} from "../../components/fields/IconSamplePicker";
import { iconScaleFollowsTypeSteps } from "../../features/icons/generate";
import type { SpectrumIconName } from "../../features/icons/spectrumIconCatalog.generated";
import {
  explainedIconsAtom,
  explainedLineHeightIconsAtom,
  generatedIconsAtom,
} from "../../features/icons/state";
import { scaleTypesAtom } from "../../features/logic/scaleTypeLibrary";
import { formatNumber } from "../../features/scales/formulaExplain";
import {
  resolveScaleType,
  summarizeScaleType,
} from "../../features/scales/scaleType";
import {
  generatedTypographyAtom,
  resolvedTypographyDocumentAtom,
} from "../../features/typography/state";
import { lineHeightName } from "../../features/typography/lineHeightNames";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { IconScalePreview } from "../IconsElements";
import {
  FormulaSection,
  LineHeightFormulaSection,
  type FormulaValue,
} from "./FormulaSection";
import {
  FoundationViewPage,
  ViewStage,
  type FoundationViewSection,
} from "./FoundationViewPage";
import { publishedScales } from "./published";
import type { FoundationViewProps } from "./types";

const DEFAULT_TEXT_ICON: SpectrumIconName = "Home";
const DEFAULT_LABEL = "Label";

/** "Workflow" becomes "Workflow icons"; a name that already ends in "icons" is kept. */
function iconScaleTitle(name: string) {
  return /\bicons?$/i.test(name.trim()) ? name : `${name} icons`;
}

export function IconsView({ header, title, description }: FoundationViewProps) {
  const allGenerated = useAtomValue(generatedIconsAtom);
  const generated = useMemo(
    () => publishedScales(allGenerated),
    [allGenerated],
  );
  const explained = useAtomValue(explainedIconsAtom);
  const explainedLineHeight = useAtomValue(explainedLineHeightIconsAtom);
  const scaleTypes = useAtomValue(scaleTypesAtom);
  const typography = useAtomValue(resolvedTypographyDocumentAtom);
  const registry = useAtomValue(taxonomyDocumentAtom);
  const typeSteps = useAtomValue(generatedTypographyAtom);
  const [textIcon, setTextIcon] = useState<SpectrumIconName>(DEFAULT_TEXT_ICON);
  const [label, setLabel] = useState("");
  const lineHeightLabel = (id: string | undefined) => {
    if (!id) return "";
    try {
      return lineHeightName(typography, registry, id);
    } catch {
      return id;
    }
  };

  const howSections: FoundationViewSection[] = generated.flatMap(
    ({ scale, values, issue }, position) => {
      const explanation = explained.get(scale.id);
      const sectionTitle =
        position === 0
          ? "How it works"
          : `How ${scale.name.toLowerCase()} works`;
      if (issue || !values.length) return [];
      const chartValues: FormulaValue[] = values.map((value) => ({
        index: value.index,
        name: String(value.step),
        raw: value.raw,
        value: value.value,
      }));
      const glyph = { kind: "icon", name: textIcon } as const;
      if (scale.source === "line-height") {
        const lineHeightExplanation = explainedLineHeight.get(scale.id);
        if (!lineHeightExplanation) return [];
        return [
          {
            id: `how-${scale.id}`,
            title: sectionTitle,
            content: (
              <LineHeightFormulaSection
                explanation={lineHeightExplanation}
                values={chartValues}
                label={scale.name}
                lineHeightName={lineHeightLabel(scale.lineHeightId)}
                glyph={glyph}
                summary={summarizeScaleType(
                  resolveScaleType(scaleTypes, typography.scaleTypeId),
                )}
              />
            ),
          },
        ];
      }
      if (!explanation) return [];
      return [
        {
          id: `how-${scale.id}`,
          title: sectionTitle,
          content: (
            <FormulaSection
              explanation={explanation}
              values={chartValues}
              startStep={scale.startStep}
              label={scale.name}
              glyph={glyph}
              summary={summarizeScaleType(
                resolveScaleType(
                  scaleTypes,
                  scale.source === "follow-typography"
                    ? typography.scaleTypeId
                    : scale.scaleTypeId,
                ),
              )}
            />
          ),
        },
      ];
    },
  );

  const scaleSections: FoundationViewSection[] = generated.map((entry) => ({
    id: `scale-${entry.scale.id}`,
    title: iconScaleTitle(entry.scale.name),
    content: <IconScalePreview generated={entry} isViewMode />,
  }));

  // Icons with text pairs each type step with the icon size that follows the same step.
  const textScale = generated.find(
    ({ scale, issue }) => !issue && iconScaleFollowsTypeSteps(scale),
  );
  const textRows = textScale
    ? textScale.values.flatMap((value) => {
        const type = typeSteps.find((token) => token.position === value.index);
        return type ? [{ value, fontSize: type.fontSize }] : [];
      })
    : [];

  return (
    <FoundationViewPage
      id="icons"
      header={header}
      title={title}
      description={description}
      sections={[
        ...howSections,
        ...scaleSections,
        ...(textRows.length
          ? [
              {
                id: "with-text",
                title: "Icons with text",
                content: (
                  <>
                    <div className="fvPageTools">
                      <IconSamplePicker
                        selectedIcon={textIcon}
                        onChange={setTextIcon}
                      />
                      <TextField
                        label="Label"
                        labelPosition="side"
                        placeholder={DEFAULT_LABEL}
                        value={label}
                        onChange={setLabel}
                      />
                    </div>
                    <ViewStage>
                      {textRows.map(({ value, fontSize }) => (
                        <div
                          key={value.step}
                          className="fvIconTextRow"
                          data-icon-step={value.step}
                        >
                          <span className="fvIconMeta">{value.step}</span>
                          <span
                            className="fvIconTextDemo"
                            style={{ fontSize: `${fontSize}px` }}
                            title={`${formatNumber(value.value)}px icon, ${formatNumber(fontSize)}px text`}
                          >
                            <LazySpectrumIcon
                              name={textIcon}
                              size={value.value}
                              inheritColor
                            />
                            <span>{label || DEFAULT_LABEL}</span>
                          </span>
                        </div>
                      ))}
                    </ViewStage>
                  </>
                ),
              },
            ]
          : []),
      ]}
      empty={generated.length ? undefined : "No published icon scales."}
    />
  );
}
