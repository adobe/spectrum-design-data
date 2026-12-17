// Copyright 2026 Adobe. All rights reserved.
import { useId } from "react";
import type { StaticExplainerId } from "../content/explainers";
import s from "../site.module.css";
import { InfoTip } from "./InfoTip";

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface ChoiceProps<T extends string> {
  legend: string;
  hideLegend?: boolean;
  labelPosition?: "top" | "side";
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange: (value: T) => void;
  note?: string;
  help?: StaticExplainerId;
  size?: "xs" | "s" | "m";
}

// A segmented single choice. Gen 2 beta.5 ships no radio group or picker, so this composes native
// radios (arrow keys, form semantics) with Spectrum layer and selection tokens.
export function Choice<T extends string>({
  legend,
  hideLegend = false,
  labelPosition = "top",
  value,
  options,
  onChange,
  note,
  help,
  size = "m",
}: ChoiceProps<T>) {
  const name = useId();
  const noteId = `${name}-note`;
  const side = labelPosition === "side" && !hideLegend;
  const optionsEl = (
    <div className={s.choiceOptions}>
      {options.map((option) => (
        <label
          key={option.value}
          className={
            size === "xs"
              ? `${s.choiceOption} ${s.choiceOptionXs}`
              : size === "s"
                ? `${s.choiceOption} ${s.choiceOptionS}`
                : s.choiceOption
          }
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
  return (
    <fieldset className={s.choice} aria-describedby={note ? noteId : undefined}>
      <legend className={hideLegend || side ? s.srOnly : s.choiceLegend}>
        <span>{legend}</span>
        {help && !hideLegend && !side ? (
          <InfoTip id={help} label={legend} />
        ) : null}
      </legend>
      {side ? (
        <div className={s.choiceRow}>
          <span className={s.choiceSideLabel}>
            <span aria-hidden="true">{legend}</span>
            {help ? <InfoTip id={help} label={legend} /> : null}
          </span>
          {optionsEl}
        </div>
      ) : (
        optionsEl
      )}
      {note ? (
        <p id={noteId} className={s.choiceNote}>
          {note}
        </p>
      ) : null}
    </fieldset>
  );
}
