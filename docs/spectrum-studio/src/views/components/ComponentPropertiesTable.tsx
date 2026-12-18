// Copyright 2026 Adobe. All rights reserved.
// The playground's properties table: every exposed property with a toggle
// group of its allowed values. Picking a value changes the preview; hovering a
// property's values highlights the parts it changes.
import {
  Cell,
  Column,
  Row,
  TableBody,
  TableHeader,
  TableView,
  ToggleButton,
  ToggleButtonGroup,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import type {
  OptionValue,
  Selection,
} from "../../features/components/editorModel";
import type { OptionProperty } from "../../features/option-groups/model";
import { propertyChoices } from "./componentPageData";

const tableStyles = style({ width: "full", minWidth: 0 });
const sourceStyles = style({
  display: "block",
  font: "detail-sm",
  color: "neutral-subdued",
});
// The table cell adds about 4px; this matches the 8px a one-line row leaves
// above and below its buttons once a value group wraps.
const valuesStyles = style({ paddingY: 4 });

export function ComponentPropertiesTable({
  name,
  controls,
  sources,
  selection,
  onPick,
  onHover,
}: {
  name: string;
  controls: readonly OptionProperty[];
  sources: ReadonlyMap<string, string>;
  selection: Selection;
  onPick: (id: string, value: OptionValue) => void;
  onHover?: (propertyId?: string) => void;
}) {
  if (!controls.length) return null;
  return (
    <div style={{ minWidth: 0 }}>
      <TableView
        aria-label={`${name} properties`}
        isQuiet
        overflowMode="wrap"
        styles={tableStyles}
      >
        <TableHeader>
          <Column id="property" isRowHeader minWidth={120}>
            Property
          </Column>
          <Column id="values" minWidth={160}>
            Values
          </Column>
        </TableHeader>
        <TableBody items={controls} dependencies={[selection, sources]}>
          {(property) => (
            <Row id={property.id} textValue={property.name}>
              <Cell>
                {property.name}
                {sources.has(property.id) && (
                  <span className={sourceStyles}>
                    from {sources.get(property.id)}
                  </span>
                )}
              </Cell>
              <Cell>
                <div
                  className={valuesStyles}
                  onMouseEnter={() => onHover?.(property.id)}
                  onMouseLeave={() => onHover?.(undefined)}
                >
                  <ToggleButtonGroup
                    aria-label={property.name}
                    size="S"
                    selectionMode="single"
                    disallowEmptySelection
                    // Long value lists wrap onto more lines in the cell.
                    UNSAFE_style={{ flexWrap: "wrap" }}
                    selectedKeys={[String(selection[property.id])]}
                    onSelectionChange={(keys) => {
                      const key = [...keys][0];
                      const choice = propertyChoices(property).find(
                        (entry) => String(entry.value) === key,
                      );
                      if (choice) onPick(property.id, choice.value);
                    }}
                  >
                    {propertyChoices(property).map((choice) => (
                      <ToggleButton
                        key={String(choice.value)}
                        id={String(choice.value)}
                      >
                        {choice.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </div>
              </Cell>
            </Row>
          )}
        </TableBody>
      </TableView>
    </div>
  );
}
