// Copyright 2026 Adobe. All rights reserved.
import { Picker, PickerItem, TextField } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { scaleTypesAtom } from "../../features/logic/scaleTypeLibrary";
import {
  resolveScaleType,
  summarizeScaleType,
} from "../../features/scales/scaleType";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { isFoundationPublished } from "../../features/foundations/types";
import {
  explainedTypographyAtom,
  generatedTypographyAtom,
  resolvedTypographyDocumentAtom,
} from "../../features/typography/state";
import { typographyTokenName } from "../../features/typography/typographyTokens";
import { formatTypographyLength } from "../../features/typography/units";
import {
  previewFontStack,
  selectPreviewFont,
} from "../../features/typography/fontPreview";
import { GuideScope, TypeGuides } from "../../components/ViewGuideOverlays";
import { FormulaSection, type FormulaValue } from "./FormulaSection";
import { ViewModePage, ViewStage } from "../view-mode/ViewModePage";
import { TokenLink } from "../view-mode/parts";
import { useFoundationTokenDetails } from "./useFoundationTokenDetails";
import type { FoundationViewProps } from "./types";

const PANGRAM = "The quick brown fox jumps over the lazy dog";
const sampleFieldStyles = style({ width: "full", maxWidth: 560 });

export function TypographyView({
  header,
  title,
  description,
}: FoundationViewProps) {
  const document = useAtomValue(resolvedTypographyDocumentAtom);
  const tokens = useAtomValue(generatedTypographyAtom);
  const explanation = useAtomValue(explainedTypographyAtom);
  const registry = useAtomValue(taxonomyDocumentAtom);
  const scaleTypes = useAtomValue(scaleTypesAtom);
  const [sampleText, setSampleText] = useState("");
  const text = sampleText || PANGRAM;
  const unit = document.outputUnit;
  const defaultFont = document.fonts[0];
  const defaultStack = defaultFont
    ? previewFontStack(defaultFont.fontFamily)
    : undefined;
  const [scaleFontId, setScaleFontId] = useState<string>();
  const scaleFont = selectPreviewFont(document.fonts, scaleFontId);
  const scaleStack = scaleFont
    ? previewFontStack(scaleFont.fontFamily)
    : undefined;

  const rows = useMemo(() => {
    const naming = {
      names: document.metricNames,
      registry,
      fonts: document.fonts,
    };
    const lineHeightGroup = {
      id: `${document.previewLineHeightId}-lineHeight` as const,
    };
    return tokens.map((token) => ({
      token,
      name: typographyTokenName({ id: "font-size" }, token, naming),
      lineHeight: token.lineHeights[document.previewLineHeightId],
      lineHeightName: document.metricNames[lineHeightGroup.id]
        ? typographyTokenName(lineHeightGroup, token, naming)
        : undefined,
    }));
  }, [tokens, document, registry]);
  const details = useFoundationTokenDetails();
  const values: FormulaValue[] = rows.map(({ token, name }) => ({
    index: token.position,
    name,
    raw: explanation.rawAt(token.position),
    value: token.fontSize,
  }));

  return (
    <>
      <ViewModePage
        id="typography"
        header={header}
        title={title}
        description={description}
        empty={
          isFoundationPublished(document)
            ? undefined
            : "Typography is not published."
        }
        sections={
          isFoundationPublished(document)
            ? [
                ...(values.length
                  ? [
                      {
                        id: "how",
                        title: "How it works",
                        content: (
                          <FormulaSection
                            explanation={explanation}
                            values={values}
                            label="Type scale"
                            summary={summarizeScaleType(
                              resolveScaleType(
                                scaleTypes,
                                document.scaleTypeId,
                              ),
                            )}
                            glyph={
                              defaultStack
                                ? {
                                    kind: "text",
                                    text: "Aa",
                                    fontFamily: defaultStack,
                                  }
                                : undefined
                            }
                          />
                        ),
                      },
                    ]
                  : []),
                {
                  id: "families",
                  title: "Font families",
                  content: (
                    <div className="fvFontGrid">
                      {document.fonts.map((font) => (
                        <GuideScope
                          key={font.id}
                          className="fvFontCard"
                          visibility="faint"
                        >
                          <TypeGuides
                            className="fvFontAa"
                            style={{
                              fontFamily: previewFontStack(font.fontFamily),
                            }}
                            aria-hidden="true"
                          >
                            Aa
                          </TypeGuides>
                          <strong>{font.fontFamily}</strong>
                          <span className="fvMuted">{font.name}</span>
                        </GuideScope>
                      ))}
                    </div>
                  ),
                },
                {
                  id: "scale",
                  title: "Type scale",
                  content: (
                    <>
                      <div className="fvPageTools">
                        <TextField
                          label="Sample text"
                          labelPosition="side"
                          placeholder={PANGRAM}
                          value={sampleText}
                          onChange={setSampleText}
                          styles={sampleFieldStyles}
                        />
                        {scaleFont && (
                          <Picker
                            label="Font family"
                            labelPosition="side"
                            value={scaleFont.id}
                            onChange={(key) => {
                              if (key != null) setScaleFontId(String(key));
                            }}
                          >
                            {document.fonts.map((font) => (
                              <PickerItem key={font.id} id={font.id}>
                                {font.fontFamily}
                              </PickerItem>
                            ))}
                          </Picker>
                        )}
                      </div>
                      <ViewStage>
                        <div className="fvTypeRows">
                          {[...rows]
                            .reverse()
                            .map(
                              ({ token, name, lineHeight, lineHeightName }) => (
                                <GuideScope
                                  key={token.position}
                                  className="fvTypeRow"
                                  visibility="hover"
                                >
                                  <div className="fvTypeMeta">
                                    <TokenLink name={name} details={details} />
                                    <span>
                                      {formatTypographyLength(
                                        token.fontSize,
                                        unit,
                                      )}
                                      {lineHeight && (
                                        <>
                                          {" / "}
                                          {lineHeightName ? (
                                            <TokenLink
                                              name={lineHeightName}
                                              details={details}
                                              label={`${details.find(lineHeightName)?.name ?? lineHeightName}, ${formatTypographyLength(lineHeight.length, unit)}`}
                                            >
                                              {formatTypographyLength(
                                                lineHeight.length,
                                                unit,
                                              )}
                                            </TokenLink>
                                          ) : (
                                            formatTypographyLength(
                                              lineHeight.length,
                                              unit,
                                            )
                                          )}
                                        </>
                                      )}
                                    </span>
                                  </div>
                                  <TypeGuides
                                    className="fvTypeSample"
                                    style={{
                                      fontFamily: scaleStack,
                                      fontSize: `${token.fontSize}px`,
                                      lineHeight: lineHeight
                                        ? `${lineHeight.length}px`
                                        : undefined,
                                    }}
                                  >
                                    {text}
                                  </TypeGuides>
                                </GuideScope>
                              ),
                            )}
                        </div>
                      </ViewStage>
                    </>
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
