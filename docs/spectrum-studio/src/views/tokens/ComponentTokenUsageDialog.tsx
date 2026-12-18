// Copyright 2026 Adobe. All rights reserved.
import {
  Button,
  ButtonGroup,
  Content,
  Dialog,
  Heading,
} from "@react-spectrum/s2";
import {
  Cell,
  Column,
  Row,
  TableBody,
  TableHeader,
  TableView,
} from "@react-spectrum/s2/TableView";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useMemo } from "react";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";
import { canonicalJson } from "../../features/design-data/canonicalJson";
import type { ComponentRecord } from "../../features/components/model";
import { componentRelationships } from "../../features/components/projection";
import type { TaxonomyDocument } from "../../features/taxonomy/model";

const tableStyles = style({ width: "full", height: 280, minWidth: 0 });
const viaStyles = style({
  display: "flex",
  alignItems: "center",
  gap: 4,
  minWidth: 0,
});
const descriptionStyles = style({ font: "body", marginTop: 0 });

/** Overview of how one component uses the selected token. */
export function ComponentTokenUsageDialog({
  component,
  taxonomy,
  tokenName,
  assignmentIds,
  directTokenName,
  onOpenComponent,
}: {
  component: ComponentRecord;
  taxonomy: TaxonomyDocument;
  /** The centered token; omit when a Structure or Style is centered. */
  tokenName?: string;
  /** Assignments whose reference reaches the selected token or the owner's tokens. */
  assignmentIds: readonly string[];
  /** Name of the token an assignment references directly, when known. */
  directTokenName: (ref: string) => string | undefined;
  onOpenComponent: () => void;
}) {
  const rows = useMemo(() => {
    const wanted = new Set(assignmentIds);
    try {
      return {
        items: componentRelationships(component, taxonomy).filter((row) =>
          wanted.has(row.uuid),
        ),
      };
    } catch (error) {
      return {
        items: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }, [assignmentIds, component, taxonomy]);
  const { description } = component.declaration;
  return (
    <Dialog size="L" isDismissible>
      {({ close }) => (
        <>
          <Heading slot="title">{component.declaration.displayName}</Heading>
          <Content>
            {description && <p className={descriptionStyles}>{description}</p>}
            <TableView
              aria-label="Uses this token"
              styles={tableStyles}
              overflowMode="truncate"
            >
              <TableHeader>
                <Column id="part" isRowHeader minWidth={100}>
                  Part
                </Column>
                <Column id="property" minWidth={90}>
                  Property
                </Column>
                <Column id="scope" minWidth={100}>
                  Applies when
                </Column>
                <Column id="token" minWidth={160}>
                  Token
                </Column>
              </TableHeader>
              <TableBody
                items={rows.items.map((row) => ({ ...row, id: row.uuid }))}
                renderEmptyState={() =>
                  rows.error
                    ? `This component's assignments could not be read: ${rows.error}`
                    : "No assignments use this token."
                }
              >
                {(row) => {
                  const direct = row.$ref
                    ? directTokenName(row.$ref)
                    : undefined;
                  const scope = row.scope.options
                    ? canonicalJson(row.scope.options)
                    : "All contexts";
                  return (
                    <Row
                      id={row.id}
                      textValue={`${row.scope.part ?? "Whole component"} ${row.scope.property}`}
                    >
                      <Cell>{row.scope.part ?? "Whole component"}</Cell>
                      <Cell>{row.scope.property}</Cell>
                      <Cell>{scope}</Cell>
                      <Cell>
                        <span className={viaStyles}>
                          {tokenName ? (
                            <>
                              <TokenNameTag name={tokenName} />
                              {direct && direct !== tokenName && (
                                <>
                                  via <TokenNameTag name={direct} />
                                </>
                              )}
                            </>
                          ) : (
                            direct && <TokenNameTag name={direct} />
                          )}
                        </span>
                      </Cell>
                    </Row>
                  );
                }}
              </TableBody>
            </TableView>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={close}>
              Close
            </Button>
            <Button
              variant="accent"
              onPress={() => {
                close();
                onOpenComponent();
              }}
            >
              Open component page
            </Button>
          </ButtonGroup>
        </>
      )}
    </Dialog>
  );
}
