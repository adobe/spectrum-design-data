// Copyright 2026 Adobe. All rights reserved.
import { Text } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { TokenComboBox } from "../../components/fields/TokenComboBox";
import type {
  DimensionScale,
  GeneratedDimensionValue,
} from "../../features/scales/foundation";
import type { DimensionScalePatch } from "../../features/scales/foundationState";
import {
  renameScaleStep,
  scaleStepNameOptions,
} from "../../features/scales/stepNames";

const listStyles = style({ display: "flex", flexDirection: "column", gap: 4 });
const rowStyles = style({ display: "flex", alignItems: "center", gap: 8 });
const indexStyles = style({
  font: "ui-sm",
  width: "[9ch]",
  maxWidth: "[9ch]",
  flexShrink: 0,
});
const valueStyles = style({ font: "ui-sm", flexGrow: 1, minWidth: 0 });

export interface DimensionScaleStepsProps {
  noun: string;
  scale: DimensionScale;
  values: readonly Pick<GeneratedDimensionValue, "index" | "step" | "value">[];
  /** Scale index terms from the Registry, offered as step numbers. */
  registeredIndices: readonly number[];
  isReadOnly: boolean;
  /** May throw; the caller reports the message. */
  onChange: (patch: DimensionScalePatch) => void;
  onError: (failure: unknown) => void;
}

/** One row per step: its scale index (step number), which can be renamed, and its generated value. */
export function DimensionScaleSteps({
  noun,
  scale,
  values,
  registeredIndices,
  isReadOnly,
  onChange,
  onError,
}: DimensionScaleStepsProps) {
  const rename = (index: number, step: number) =>
    onChange({
      stepNames: renameScaleStep(
        scale.stepNames,
        scale.below,
        scale.above,
        index,
        step,
      ),
    });
  return (
    <div className={listStyles} data-component="DimensionScaleSteps">
      {values.map(({ index, step, value }) => {
        const options = scaleStepNameOptions(
          registeredIndices,
          scale.below,
          scale.above,
          index,
          scale.stepNames,
        );
        return (
          <div key={index} className={rowStyles} data-scale-step={index}>
            <div className={indexStyles} data-swatch-index>
              {isReadOnly ? (
                <Text>{step}</Text>
              ) : (
                <TokenComboBox
                  inline
                  size="S"
                  ariaLabel={`Scale index for ${noun} ${step}`}
                  options={options.map((option) => ({
                    id: String(option),
                    kind: "preset" as const,
                    name: String(option),
                    displayValue: String(option),
                  }))}
                  selectedKey={String(step)}
                  displayMode="values"
                  isRequired
                  onChange={(key) => {
                    if (key === null) return;
                    try {
                      rename(index, Number(key));
                    } catch (failure) {
                      onError(failure);
                    }
                  }}
                  customValue={{
                    inputType: "number",
                    isAllowed: (text) => {
                      try {
                        renameScaleStep(
                          scale.stepNames,
                          scale.below,
                          scale.above,
                          index,
                          Number(text.trim()),
                        );
                        return true;
                      } catch {
                        return false;
                      }
                    },
                    displayValue: String(step),
                    onAccept: (text) => rename(index, Number(text.trim())),
                  }}
                />
              )}
            </div>
            <span
              className={valueStyles}
              aria-label={`Value for ${noun} ${step}`}
            >
              {value}
            </span>
          </div>
        );
      })}
    </div>
  );
}
