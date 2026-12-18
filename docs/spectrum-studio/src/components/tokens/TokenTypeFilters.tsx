// Copyright 2026 Adobe. All rights reserved.
import { Picker, PickerItem, Text } from "@react-spectrum/s2";
import AppsAll from "@react-spectrum/s2/icons/AppsAll";
import {
  tokenPanelRegistry,
  type TokenPanelId,
} from "../../features/tokens/view/tokenPanelRegistry";

export function TokenTypeFilters({
  value,
  onChange,
}: {
  value: TokenPanelId | "all";
  onChange: (value: TokenPanelId | "all") => void;
}) {
  return (
    <Picker
      label="Category"
      labelPosition="side"
      value={value}
      onChange={(key) => {
        const next = String(key);
        if (next === "all" || Object.hasOwn(tokenPanelRegistry, next))
          onChange(next as TokenPanelId | "all");
      }}
    >
      <PickerItem id="all" textValue="All">
        <AppsAll />
        <Text slot="label">All</Text>
      </PickerItem>
      {Object.values(tokenPanelRegistry).map((definition) => (
        <PickerItem
          key={definition.id}
          id={definition.id}
          textValue={definition.label}
        >
          {definition.icon}
          <Text slot="label">{definition.label}</Text>
        </PickerItem>
      ))}
    </Picker>
  );
}
