// Copyright 2026 Adobe. All rights reserved.
import { PickerItem } from "@react-spectrum/s2";
import { Picker } from "../../components/fields/Picker";
import type { OptionProperty } from "../../features/option-groups/model";
import type {
  StructureInstance,
  StructureReferenceSetting,
} from "../../features/structures/children";
import {
  referenceSettingFromKey,
  referenceSettingKey,
} from "../../features/structures/passAlong";

/**
 * How a placed Structure's options reach the Structure that places it: keep
 * the placed default, pass the option along as this Structure's own, or fix it.
 */
export function StructureReferenceSettings({
  reference,
  properties,
  isReadOnly,
  onChange,
}: {
  reference: StructureInstance;
  properties: readonly OptionProperty[];
  isReadOnly: boolean;
  onChange: (
    propertyId: string,
    setting: StructureReferenceSetting | undefined,
  ) => void;
}) {
  if (!properties.length) return null;
  return (
    <>
      {properties.map((property) => (
        <Picker
          key={property.id}
          size="S"
          label={property.name}
          isDisabled={isReadOnly}
          selectedKey={referenceSettingKey(reference.settings?.[property.id])}
          onSelectionChange={(key) => {
            if (key !== null)
              onChange(
                property.id,
                referenceSettingFromKey(String(key), property),
              );
          }}
        >
          <PickerItem id="default">Use its default</PickerItem>
          <PickerItem id="include">Pass along as an option</PickerItem>
          {property.kind === "boolean"
            ? [
                <PickerItem key="true" id="fix:true">
                  Always on
                </PickerItem>,
                <PickerItem key="false" id="fix:false">
                  Always off
                </PickerItem>,
              ]
            : property.options.map((option) => (
                <PickerItem key={option.id} id={`fix:${option.id}`}>
                  {`Always ${option.name}`}
                </PickerItem>
              ))}
        </Picker>
      ))}
    </>
  );
}
