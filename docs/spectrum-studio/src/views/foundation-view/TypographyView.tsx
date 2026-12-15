// Copyright 2026 Adobe. All rights reserved.
import { TextField } from "@react-spectrum/s2";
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
import { previewFontStack } from "../../features/typography/fontPreview";
import { FormulaSection, type FormulaValue } from "./FormulaSection";
import { FoundationViewPage, ViewStage } from "./FoundationViewPage";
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

  const rows = useMemo(
    () =>
      tokens.map((token) => ({
        token,
        name: typographyTokenName({ id: "font-size" }, token, {
          names: document.metricNames,
          registry,
          fonts: document.fonts,
        }),
        lineHeight: token.lineHeights[document.previewLineHeightId],
      })),
    [tokens, document, registry],
  );
  const values: FormulaValue[] = rows.map(({ token, name }) => ({
    index: token.position,
    name,
    raw: explanation.rawAt(token.position),
    value: token.fontSize,
  }));

  return (
    <FoundationViewPage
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
                            resolveScaleType(scaleTypes, document.scaleTypeId),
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
                      <div key={font.id} className="fvFontCard">
                        <div
                          className="fvFontAa"
                          style={{
                            fontFamily: previewFontStack(font.fontFamily),
                          }}
                          aria-hidden="true"
                        >
                          Aa
                        </div>
                        <strong>{font.fontFamily}</strong>
                        <span className="fvMuted">{font.name}</span>
                      </div>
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
                    </div>
                    <ViewStage>
                      <div className="fvTypeRows">
                        {[...rows]
                          .reverse()
                          .map(({ token, name, lineHeight }) => (
                            <div key={token.position} className="fvTypeRow">
                              <div className="fvTypeMeta">
                                <code className="fvCode">{name}</code>
                                <span>
                                  {lineHeight
                                    ? `${formatTypographyLength(token.fontSize, unit)} / ${formatTypographyLength(lineHeight.length, unit)}`
                                    : formatTypographyLength(
                                        token.fontSize,
                                        unit,
                                      )}
                                </span>
                              </div>
                              <div
                                className="fvTypeSample"
                                style={{
                                  fontFamily: defaultStack,
                                  fontSize: `${token.fontSize}px`,
                                  lineHeight: lineHeight
                                    ? `${lineHeight.length}px`
                                    : undefined,
                                }}
                              >
                                {text}
                              </div>
                            </div>
                          ))}
                      </div>
                    </ViewStage>
                  </>
                ),
              },
            ]
          : []
      }
    />
  );
}
