// Copyright 2026 Adobe. All rights reserved.
import {
  Disclosure,
  DisclosurePanel,
  DisclosureTitle,
  Picker,
  PickerItem,
} from "@react-spectrum/s2";
import { useMemo, useState } from "react";
import { LazySpectrumIcon } from "../../components/fields/IconSamplePicker";
import { MathFormula } from "../../components/logic/MathFormula";
import { GlyphGuides, GuideScope } from "../../components/ViewGuideOverlays";
import type { LineHeightIconExplanation } from "../../features/icons/generate";
import type { SpectrumIconName } from "../../features/icons/spectrumIconCatalog.generated";
import {
  formatNumber,
  formulaChart,
  growthRange,
  valuesChart,
  type FormulaChart,
  type FormulaExplanation,
} from "../../features/scales/formulaExplain";
import { Term } from "../view-mode/parts";

/** One generated value; `index` is the generator's index before `startStep`. */
export interface FormulaValue {
  index: number;
  name: string;
  raw: number;
  value: number;
}

/** What each chart step draws instead of a square, sized to its value. */
export type ChartGlyph =
  | { kind: "text"; text: string; fontFamily: string }
  | { kind: "icon"; name: SpectrumIconName };

const partText = (value: number, unit: string) =>
  `${formatNumber(value)}${unit}`;

/** Room after the last value, matching the gap between values, so full-size text such as "Aa" is not cut off. */
const TEXT_GLYPH_TRAIL = 0.5;

/**
 * Growth chart: one square (or glyph) per value, side by side, with the line through their
 * top-left corners. `lineLabel` names the line in the key.
 */
export function GrowthChart({
  chart,
  values,
  current,
  label,
  glyph,
  lineLabel = "Formula",
}: {
  chart: FormulaChart;
  values: readonly FormulaValue[];
  current?: FormulaValue;
  label: string;
  glyph?: ChartGlyph;
  lineLabel?: string;
}) {
  if (!values.length) return null;
  const sizes = values.map((value) => value.value);
  const growth = growthRange(values);
  const trail =
    glyph?.kind === "text"
      ? (chart.boxes.at(-1)?.size ?? 0) * TEXT_GLYPH_TRAIL
      : 0;
  const viewBox = `0 -2 ${chart.width + trail} ${chart.height + 2}`;
  const preserveAspectRatio = "xMidYMax meet";
  const plot = (
    <svg
      viewBox={viewBox}
      preserveAspectRatio={preserveAspectRatio}
      role="img"
      aria-label={`${label} values from ${formatNumber(Math.min(...sizes))}px to ${formatNumber(Math.max(...sizes))}px`}
    >
      {chart.boxes.map((box, position) => {
        const value = values[position];
        const className = value === current ? "on" : undefined;
        const title = (
          <title>{`${value.name}: ${formatNumber(value.value)}px`}</title>
        );
        if (glyph?.kind === "text")
          return (
            <g key={box.index} className={className}>
              {title}
              <rect
                x={box.x}
                y={chart.height - box.size}
                width={box.size}
                height={box.size}
              />
              <text
                x={box.x}
                y={chart.height - box.size / 2}
                fontSize={box.size}
                textAnchor="start"
                dominantBaseline="central"
                style={{ fontFamily: glyph.fontFamily }}
              >
                {glyph.text}
              </text>
            </g>
          );
        if (glyph?.kind === "icon")
          return (
            <g key={box.index} className={className}>
              {title}
              <rect
                x={box.x}
                y={chart.height - box.size}
                width={box.size}
                height={box.size}
              />
              <foreignObject
                x={box.x}
                y={chart.height - box.size}
                width={box.size}
                height={box.size}
              >
                <LazySpectrumIcon
                  name={glyph.name}
                  size={box.size}
                  inheritColor
                />
              </foreignObject>
            </g>
          );
        return (
          <rect
            key={box.index}
            x={box.x}
            y={chart.height - box.size}
            width={box.size}
            height={box.size}
            rx={Math.min(2, box.size / 4)}
            className={className}
          >
            {title}
          </rect>
        );
      })}
      <polyline
        points={chart.points
          .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
          .join(" ")}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
  return (
    <figure className="fvGrowth" data-glyph={glyph?.kind}>
      {glyph ? (
        <GuideScope visibility="hover" className="viewGuideAnchor">
          {plot}
          <GlyphGuides
            viewBox={viewBox}
            preserveAspectRatio={preserveAspectRatio}
            boxes={chart.boxes.map((box) => ({
              x: box.x,
              y: chart.height - box.size,
              size: box.size,
            }))}
            glyph={glyph}
          />
        </GuideScope>
      ) : (
        plot
      )}
      <figcaption>
        <span className="fvKey fvKeyBox" />
        Value <span className="fvKey fvKeyLine" />
        {lineLabel}
        {growth && (
          <>
            {" · Growth per step: "}
            <strong>
              {growth.first === growth.last
                ? `${growth.first}%`
                : `${growth.first}% → ${growth.last}%`}
            </strong>
          </>
        )}
      </figcaption>
    </figure>
  );
}

/** The formula with and without this scale's numbers, what `i` counts, and the formula's parameters. */
function FormulaMath({
  explanation,
  summary,
  origin,
}: {
  explanation: FormulaExplanation;
  summary: string;
  origin?: FormulaValue;
}) {
  return (
    <div className="fvFormulaGrid">
      <div className="fvMath" aria-label="Formula">
        <div className="fvMathGeneral">
          <MathFormula latex={explanation.latex} fallback={summary} />
        </div>
        {explanation.filledLatex && (
          <div className="fvMathFilled">
            <MathFormula latex={explanation.filledLatex} fallback={summary} />
          </div>
        )}
        <p className="fvMathNote">
          {origin
            ? `i = steps from ${origin.name} (${explanation.from} to ${explanation.to})`
            : `i = ${explanation.from} to ${explanation.to}`}
        </p>
      </div>
      <dl className="fvParams">
        {explanation.parts.map((part) => (
          <div key={part.id}>
            <dt>{part.label}</dt>
            <dd>{partText(part.value, part.unit)}</dd>
          </div>
        ))}
        <div>
          <dt>Formula</dt>
          <dd>
            <Term name={explanation.name} />
          </dd>
        </div>
        {explanation.roundingLines.length > 0 && (
          <div>
            <dt>Rounding</dt>
            <dd>{explanation.roundingName}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/**
 * "How it works": the formula's description, a growth chart of the generated values and,
 * behind a disclosure, the formula with this scale's numbers, a worked example and the
 * rounding rule. Every word and number comes from the scale's data.
 */
export function FormulaSection({
  explanation,
  values,
  startStep = 0,
  label,
  summary,
  glyph,
}: {
  explanation: FormulaExplanation;
  values: readonly FormulaValue[];
  startStep?: number;
  /** Scale name for the chart's accessible label. */
  label: string;
  /** Plain-text formula shown while KaTeX loads or when it cannot render. */
  summary: string;
  glyph?: ChartGlyph;
}) {
  const [selected, setSelected] = useState<number>(
    () =>
      values.find((value) => value.index === 0)?.index ?? values[0]?.index ?? 0,
  );
  const chart = useMemo(
    () => formulaChart(explanation, values, startStep),
    [explanation, values, startStep],
  );
  const current = values.find((value) => value.index === selected) ?? values[0];
  if (!current) return null;
  const formulaIndex = current.index + startStep;
  const origin = values.find((value) => value.index + startStep === 0);
  const worked = explanation.workedLatex(formulaIndex);
  const rounds = explanation.roundingLines.length > 0;

  return (
    <div className="fvFormula" data-component="FormulaSection">
      <p className="fvFormulaLede">{explanation.description}</p>
      <GrowthChart
        chart={chart}
        values={values}
        current={current}
        label={label}
        glyph={glyph}
      />
      <Disclosure isQuiet>
        <DisclosureTitle>Show the formula</DisclosureTitle>
        <DisclosurePanel>
          <div className="fvFormulaBody">
            <FormulaMath
              explanation={explanation}
              summary={summary}
              origin={origin}
            />
            <div className="fvWorked">
              <Picker
                label="Worked example"
                labelPosition="side"
                size="S"
                selectedKey={String(current.index)}
                onSelectionChange={(key) => setSelected(Number(key))}
              >
                {values.map((value) => (
                  <PickerItem id={String(value.index)} key={value.index}>
                    {value.name}
                  </PickerItem>
                ))}
              </Picker>
              <div className="fvWorkedLine">
                <span>{`i = ${formatNumber(formulaIndex)} →`}</span>
                {worked && <MathFormula latex={worked} fallback={summary} />}
                <span>
                  {"= "}
                  <strong>{Number(current.raw.toFixed(2))}</strong>
                </span>
                {rounds && (
                  <span>
                    {"→ rounds to "}
                    <strong>{`${formatNumber(current.value)}px`}</strong>
                  </span>
                )}
              </div>
            </div>
            {rounds && (
              <>
                <h3 className="fvFormulaSub">Rounding</h3>
                <ul className="fvRuleList">
                  {explanation.roundingLines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </DisclosurePanel>
      </Disclosure>
    </div>
  );
}

const ICON_SIZE_LATEX = String.raw`\text{icon size} = \text{font size} \times m`;
const ICON_SIZE_SUMMARY = "Icon size = font size × line height multiplier";
const decimal = (value: number) => Number(value.toFixed(3));

/**
 * "How it works" for icons sized by a line height: the growth chart, then behind a disclosure
 * both steps that make each size (the type scale's font size, then font size × the line height
 * multiplier) with a worked example and both rounding rules.
 */
export function LineHeightFormulaSection({
  explanation,
  values,
  label,
  lineHeightName,
  summary,
  glyph,
}: {
  explanation: LineHeightIconExplanation;
  values: readonly FormulaValue[];
  label: string;
  lineHeightName: string;
  /** Plain-text type scale formula shown while KaTeX loads or when it cannot render. */
  summary: string;
  glyph?: ChartGlyph;
}) {
  const [selected, setSelected] = useState<number>(
    () =>
      values.find((value) => value.index === 0)?.index ?? values[0]?.index ?? 0,
  );
  const chart = useMemo(() => valuesChart(values), [values]);
  const current = values.find((value) => value.index === selected) ?? values[0];
  const step = explanation.steps.find((item) => item.index === current?.index);
  if (!current || !step) return null;
  const { typeScale, multiplier } = explanation;
  const origin = values.find((value) => value.index === 0);
  const worked = typeScale.workedLatex(step.index);
  const multiplierText =
    multiplier.kind === "fixed"
      ? `${decimal(multiplier.value)}`
      : `${decimal(multiplier.outputAtFrom)} at ${formatNumber(multiplier.from)}px → ${decimal(multiplier.outputAtTo)} at ${formatNumber(multiplier.to)}px (${multiplier.interpolationName})`;

  return (
    <div className="fvFormula" data-component="LineHeightFormulaSection">
      <p className="fvFormulaLede">
        {"Each icon is as tall as the "}
        <Term name={lineHeightName} />
        {
          " line height at the matching type step: the type step's font size times the line height multiplier, rounded."
        }
      </p>
      <GrowthChart
        chart={chart}
        values={values}
        current={current}
        label={label}
        glyph={glyph}
        lineLabel="Line height"
      />
      <Disclosure isQuiet>
        <DisclosureTitle>Show the formula</DisclosureTitle>
        <DisclosurePanel>
          <div className="fvFormulaBody">
            <h3 className="fvFormulaSub">Font size</h3>
            <p className="fvMuted">{typeScale.description}</p>
            <FormulaMath
              explanation={typeScale}
              summary={summary}
              origin={origin}
            />
            <h3 className="fvFormulaSub">Icon size</h3>
            <div className="fvFormulaGrid">
              <div className="fvMath" aria-label="Icon size formula">
                <div className="fvMathGeneral">
                  <MathFormula
                    latex={ICON_SIZE_LATEX}
                    fallback={ICON_SIZE_SUMMARY}
                  />
                </div>
                <p className="fvMathNote">m = line height multiplier</p>
              </div>
              <dl className="fvParams">
                <div>
                  <dt>Line height</dt>
                  <dd>
                    <Term name={lineHeightName} />
                  </dd>
                </div>
                <div>
                  <dt>Multiplier</dt>
                  <dd>{multiplierText}</dd>
                </div>
                {explanation.roundingLines.length > 0 && (
                  <div>
                    <dt>Rounding</dt>
                    <dd>{explanation.roundingName}</dd>
                  </div>
                )}
              </dl>
            </div>
            <div className="fvWorked">
              <Picker
                label="Worked example"
                labelPosition="side"
                size="S"
                selectedKey={String(current.index)}
                onSelectionChange={(key) => setSelected(Number(key))}
              >
                {values.map((value) => (
                  <PickerItem id={String(value.index)} key={value.index}>
                    {value.name}
                  </PickerItem>
                ))}
              </Picker>
              <div className="fvWorkedLine">
                <span>{`i = ${formatNumber(step.index)} →`}</span>
                {worked && <MathFormula latex={worked} fallback={summary} />}
                <span>
                  {"= "}
                  <strong>{decimal(step.fontSizeRaw)}</strong>
                </span>
                <span>
                  {"→ font size "}
                  <strong>{`${formatNumber(step.fontSize)}px`}</strong>
                </span>
              </div>
              <div className="fvWorkedLine">
                <span>
                  {`${formatNumber(step.fontSize)}px × ${decimal(step.multiplier)} = `}
                  <strong>{decimal(step.product)}</strong>
                </span>
                <span>
                  {"→ rounds to "}
                  <strong>{`${formatNumber(step.lineHeight)}px`}</strong>
                </span>
                {step.value !== step.lineHeight && (
                  <span>
                    {"→ kept within the icon size limits: "}
                    <strong>{`${formatNumber(step.value)}px`}</strong>
                  </span>
                )}
              </div>
            </div>
            {(typeScale.roundingLines.length > 0 ||
              explanation.roundingLines.length > 0) && (
              <>
                <h3 className="fvFormulaSub">Rounding</h3>
                {typeScale.roundingLines.length > 0 && (
                  <>
                    <p className="fvMuted">{`Font size: ${typeScale.roundingName}`}</p>
                    <ul className="fvRuleList">
                      {typeScale.roundingLines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </>
                )}
                {explanation.roundingLines.length > 0 && (
                  <>
                    <p className="fvMuted">{`Line height: ${explanation.roundingName}`}</p>
                    <ul className="fvRuleList">
                      {explanation.roundingLines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </div>
        </DisclosurePanel>
      </Disclosure>
    </div>
  );
}
