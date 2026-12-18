// Copyright 2026 Adobe. All rights reserved.
// The playground's Preview view: a switch or dropdown for each exposed
// property, and a layer over the drawing that acts like the real component.
// Hover, press and keyboard focus pick the matching preloaded drawing; the
// Interaction property is never a control here.
import { PickerItem, Switch } from "@react-spectrum/s2";
import { useRef, useState, type KeyboardEvent } from "react";
import { Picker } from "../../components/fields/Picker";
import type {
  OptionValue,
  Selection,
} from "../../features/components/editorModel";
import { INTERACTION_PROPERTY_ID } from "../../features/components/interactionAxes";
import type { OptionProperty } from "../../features/option-groups/model";
import { NO_INTERACTION, type LiveInteraction } from "./componentPlayground";
import "./ComponentPlaygroundPreview.css";

export function PreviewControls({
  name,
  controls,
  selection,
  onPick,
}: {
  name: string;
  controls: readonly OptionProperty[];
  selection: Selection;
  onPick: (id: string, value: OptionValue) => void;
}) {
  const shown = controls.filter(
    (property) => property.id !== INTERACTION_PROPERTY_ID,
  );
  if (!shown.length) return null;
  return (
    <div
      className="componentPreviewControls"
      role="group"
      aria-label={`${name} options`}
    >
      {shown.map((property) =>
        property.kind === "boolean" ? (
          <Switch
            key={property.id}
            isSelected={selection[property.id] === true}
            onChange={(on) => onPick(property.id, on)}
          >
            {property.name}
          </Switch>
        ) : (
          <Picker
            key={property.id}
            label={property.name}
            labelPosition="top"
            selectedKey={String(selection[property.id])}
            onSelectionChange={(key) =>
              key !== null && onPick(property.id, String(key))
            }
          >
            {property.options.map((option) => (
              <PickerItem key={option.id} id={option.id}>
                {option.name}
              </PickerItem>
            ))}
          </Picker>
        ),
      )}
    </div>
  );
}

const isPressKey = (event: KeyboardEvent) =>
  event.key === " " || event.key === "Enter";

/** Covers the drawing and reports hover, press and keyboard focus. */
export function LivePreviewTarget({
  name,
  disabled,
  onChange,
}: {
  name: string;
  disabled: boolean;
  onChange: (live: LiveInteraction) => void;
}) {
  const [live, setLive] = useState(NO_INTERACTION);
  // Events can fire back to back (press then focus), so merge into the latest.
  const latest = useRef(NO_INTERACTION);
  const update = (next: Partial<LiveInteraction>) => {
    latest.current = { ...latest.current, ...next };
    setLive(latest.current);
    onChange(latest.current);
  };
  return (
    <div
      className="componentLiveTarget"
      role="button"
      aria-label={`Try ${name}`}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      data-hovered={live.hovered || undefined}
      data-pressed={live.pressed || undefined}
      data-focus-visible={live.focused || undefined}
      onPointerEnter={() => update({ hovered: true })}
      onPointerLeave={() => update({ hovered: false, pressed: false })}
      onPointerDown={() => update({ pressed: true })}
      onPointerUp={() => update({ pressed: false })}
      onPointerCancel={() => update({ pressed: false })}
      onKeyDown={(event) => {
        if (!isPressKey(event) || event.repeat) return;
        event.preventDefault();
        update({ pressed: true });
      }}
      onKeyUp={(event) => isPressKey(event) && update({ pressed: false })}
      onFocus={(event) =>
        update({ focused: event.currentTarget.matches(":focus-visible") })
      }
      onBlur={() => update({ focused: false, pressed: false })}
    />
  );
}
