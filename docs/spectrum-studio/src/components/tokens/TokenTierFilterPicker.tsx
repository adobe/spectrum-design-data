// Copyright 2026 Adobe. All rights reserved.
import { Picker, PickerItem } from "@react-spectrum/s2";
import { TOKEN_TIERS, type TokenTierFilter } from "../../features/tokens/tier";
import { TIER_LABELS } from "../../panels/registry/RegistryFilters";

const tierFilters = new Set<string>(["all", "unclassified", ...TOKEN_TIERS]);

export function TokenTierFilterPicker({
  value,
  onChange,
}: {
  value: TokenTierFilter;
  onChange: (value: TokenTierFilter) => void;
}) {
  return (
    <Picker
      label="Tier"
      labelPosition="side"
      value={value}
      onChange={(key) => {
        const next = String(key);
        if (tierFilters.has(next)) onChange(next as TokenTierFilter);
      }}
    >
      <PickerItem id="all">All</PickerItem>
      {TOKEN_TIERS.map((tier) => (
        <PickerItem key={tier} id={tier}>
          {TIER_LABELS[tier]}
        </PickerItem>
      ))}
      <PickerItem id="unclassified">Unclassified</PickerItem>
    </Picker>
  );
}
