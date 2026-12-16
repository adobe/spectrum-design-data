// Copyright 2026 Adobe. All rights reserved.
import { Picker, PickerItem, TextField } from "@react-spectrum/s2";
import { useAtom, useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import {
  IconSamplePicker,
  LazySpectrumIcon,
} from "../../components/fields/IconSamplePicker";
import { iconScaleFollowsTypeSteps } from "../../features/icons/generate";
import { iconTextLineHeight } from "../../features/icons/model";
import type { SpectrumIconName } from "../../features/icons/spectrumIconCatalog.generated";
import {
  explainedIconsAtom,
  explainedLineHeightIconsAtom,
  generatedIconsAtom,
  iconScaleSampleIconsAtom,
  iconTokenScalesAtom,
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
import {
  iconScaleDisplayName,
  iconScaleSubject,
} from "../../features/taxonomy/naming";
import { IconScalePreview } from "../IconsElements";
import {
  GuideScope,
  IconKeylines,
  TypeGuides,
} from "../../components/ViewGuideOverlays";
import type { IconKeylineId } from "../../components/viewGuides";

// Alignment with text depends only on the icon's viewBox.
const ICON_TEXT_KEYLINES: readonly IconKeylineId[] = ["view-box"];
import {
  FormulaSection,
  LineHeightFormulaSection,
  type FormulaValue,
} from "./FormulaSection";
import { ViewModePage, ViewStage } from "../view-mode/ViewModePage";
import { TokenLink } from "../view-mode/parts";
import { publishedScales } from "./published";
import { pairedScaleSections, type ScaleSectionPair } from "./sectionTitles";
import { nounPhraseWords } from "../../features/taxonomy/termPresentation";
import type { FoundationViewProps } from "./types";
import { useFoundationTokenDetails } from "./useFoundationTokenDetails";

const DEFAULT_TEXT_ICON: SpectrumIconName = "Home";
const DEFAULT_LABEL = "Label";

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
  const iconTokenScales = useAtomValue(iconTokenScalesAtom);
  const scaleTokens = useMemo(
    () =>
      new Map(
        iconTokenScales.map(({ scale, values }) => [
          scale.id,
          new Map(values.map((value) => [value.step, value.name])),
        ]),
      ),
    [iconTokenScales],
  );
  const details = useFoundationTokenDetails();
  const [sampleIcons, setSampleIcons] = useAtom(iconScaleSampleIconsAtom);
  const [textScaleId, setTextScaleId] = useState<string>();
  const [label, setLabel] = useState("");
  const lineHeightLabel = (id: string | undefined) => {
    if (!id) return "";
    try {
      return lineHeightName(typography, registry, id);
    } catch {
      return id;
    }
  };

  const scalePairs: ScaleSectionPair[] = generated.map((entry) => {
    const { scale, values, issue } = entry;
    const tokens = scaleTokens.get(scale.id);
    const subject = iconScaleSubject(registry, scale);
    const label = nounPhraseWords(subject, "icons");
    const pair = {
      id: scale.id,
      name: subject,
      scale: (
        <IconScalePreview
          generated={entry}
          isViewMode
          stepName={(step) => {
            const name = tokens?.get(step);
            return name ? (
              <TokenLink name={name} details={details} />
            ) : undefined;
          }}
        />
      ),
    };
    if (issue || !values.length) return pair;
    const explanation = explained.get(scale.id);
    const chartValues: FormulaValue[] = values.map((value) => ({
      index: value.index,
      name: String(value.step),
      raw: value.raw,
      value: value.value,
    }));
    const glyph = {
      kind: "icon",
      name: sampleIcons[scale.id] ?? DEFAULT_TEXT_ICON,
    } as const;
    if (scale.source === "line-height") {
      const lineHeightExplanation = explainedLineHeight.get(scale.id);
      if (!lineHeightExplanation) return pair;
      return {
        ...pair,
        how: (
          <LineHeightFormulaSection
            explanation={lineHeightExplanation}
            values={chartValues}
            label={label}
            lineHeightName={lineHeightLabel(scale.lineHeightId)}
            glyph={glyph}
            summary={summarizeScaleType(
              resolveScaleType(scaleTypes, typography.scaleTypeId),
            )}
          />
        ),
      };
    }
    if (!explanation) return pair;
    return {
      ...pair,
      how: (
        <FormulaSection
          explanation={explanation}
          values={chartValues}
          startStep={scale.startStep}
          label={label}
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
    };
  });

  // Icons with text pairs each type step with the icon size in the same position from the base.
  const textScales = generated.filter(
    ({ issue, values }) => !issue && values.length,
  );
  const textScale =
    textScales.find(({ scale }) => scale.id === textScaleId) ??
    textScales.find(({ scale }) => iconScaleFollowsTypeSteps(scale)) ??
    textScales[0];
  const textIcon = textScale
    ? (sampleIcons[textScale.scale.id] ?? DEFAULT_TEXT_ICON)
    : DEFAULT_TEXT_ICON;
  const textRows = textScale
    ? textScale.values.flatMap((value) => {
        const type = typeSteps.find((token) => token.position === value.index);
        return type
          ? [
              {
                value,
                fontSize: type.fontSize,
                lineHeight: iconTextLineHeight(textScale.scale, type),
              },
            ]
          : [];
      })
    : [];

  return (
    <>
      <ViewModePage
        id="icons"
        header={header}
        title={title}
        description={description}
        sections={[
          ...pairedScaleSections(scalePairs, { noun: "icons", verb: "work" }),
          ...(textRows.length
            ? [
                {
                  id: "with-text",
                  title: "Icons with text",
                  content: (
                    <>
                      <div className="fvPageTools">
                        {textScales.length > 1 && (
                          <Picker
                            label="Icon scale"
                            labelPosition="side"
                            selectedKey={textScale!.scale.id}
                            onSelectionChange={(key) =>
                              setTextScaleId(String(key))
                            }
                          >
                            {textScales.map(({ scale }) => {
                              const name = iconScaleDisplayName(
                                registry,
                                scale,
                              );
                              return (
                                <PickerItem
                                  id={scale.id}
                                  key={scale.id}
                                  textValue={name}
                                >
                                  {name}
                                </PickerItem>
                              );
                            })}
                          </Picker>
                        )}
                        <IconSamplePicker
                          selectedIcon={textIcon}
                          onChange={(icon) => {
                            if (textScale)
                              setSampleIcons((current) => ({
                                ...current,
                                [textScale.scale.id]: icon,
                              }));
                          }}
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
                        {textRows.map(({ value, fontSize, lineHeight }) => (
                          <div
                            key={value.step}
                            className="fvIconTextRow"
                            data-icon-step={value.step}
                          >
                            <span className="fvIconMeta">{value.step}</span>
                            <GuideScope
                              as="span"
                              visibility="hover"
                              style={{
                                fontSize: `${fontSize}px`,
                                ...(lineHeight && {
                                  lineHeight: `${lineHeight}px`,
                                }),
                              }}
                              title={`${formatNumber(value.value)}px icon, ${formatNumber(fontSize)}px text${lineHeight ? `, ${formatNumber(lineHeight)}px line height` : ""}`}
                            >
                              <TypeGuides as="span" className="fvIconTextDemo">
                                <IconKeylines
                                  size={value.value}
                                  keylines={ICON_TEXT_KEYLINES}
                                >
                                  <LazySpectrumIcon
                                    name={textIcon}
                                    size={value.value}
                                    inheritColor
                                  />
                                </IconKeylines>
                                <span data-guide-line="">
                                  {label || DEFAULT_LABEL}
                                </span>
                              </TypeGuides>
                            </GuideScope>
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
      {details.dialog}
    </>
  );
}
