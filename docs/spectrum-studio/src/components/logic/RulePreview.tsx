// Copyright 2026 Adobe. All rights reserved.
import { PickerItem } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { authoringSnapshotAtom } from "../../features/edit-session/state";
import { conditionSources } from "../../features/logic/conditional";
import { rulesAtom } from "../../features/logic/library";
import { isTshirtRule, type Rule } from "../../features/logic/model";
import {
  conditionalPreviewMatrix,
  conditionalPreviewOptions,
  generatorCardVisual,
  generatorPreviewOptions,
} from "../../features/logic/ruleCardVisuals";
import { scaleTypesAtom } from "../../features/logic/scaleTypeLibrary";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { primitiveReferencesAtom } from "../../features/tokens/primitiveReferenceState";
import { CardVisual } from "../CardVisual";
import { Picker } from "../fields/Picker";
import { ValuePreview } from "../value-preview/ValuePreview";

const previewStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 16,
});
const titleStyles = style({ font: "title", margin: 0 });
const ladderStyles = style({
  display: "flex",
  flexWrap: "wrap",
  gap: 12,
  margin: 0,
  padding: 0,
  listStyleType: "none",
  font: "detail",
  color: "neutral-subdued",
});
const tableStyles = style({ borderCollapse: "collapse", font: "detail" });
const headerCellStyles = style({
  font: "detail",
  fontWeight: "bold",
  textAlign: "start",
  paddingBottom: 8,
  paddingEnd: 12,
});
const cellStyles = style({ paddingBottom: 12, paddingEnd: 12 });
const cellLabelStyles = style({
  display: "block",
  marginTop: 4,
  color: "neutral-subdued",
});
const emptyStyles = style({ font: "body", color: "neutral-subdued" });

/**
 * A large preview of what the draft rule does. The "Preview with" choice is
 * view-only and is never saved with the rule.
 */
export function RulePreview({ rule }: { rule: Rule }) {
  const [choice, setChoice] = useState<string | null>(null);
  const library = useAtomValue(rulesAtom);
  const references = useAtomValue(primitiveReferencesAtom);
  const scaleTypes = useAtomValue(scaleTypesAtom);
  const snapshot = useAtomValue(authoringSnapshotAtom);
  const taxonomy = useAtomValue(taxonomyDocumentAtom);
  const sources = useMemo(
    () => conditionSources(taxonomy, snapshot.modeSets),
    [taxonomy, snapshot.modeSets],
  );
  // The saved copy of this rule is replaced by the draft, so the preview follows edits.
  const rules = useMemo(
    () => [...library.filter((item) => item.id !== rule.id), rule],
    [library, rule],
  );
  const options = isTshirtRule(rule)
    ? generatorPreviewOptions(rule, references)
    : rule.type === "conditional"
      ? conditionalPreviewOptions(snapshot.colorSystem)
      : [];
  const selected = options.some((option) => option.id === choice)
    ? choice
    : (options[0]?.id ?? null);

  let body;
  if (isTshirtRule(rule)) {
    const visual = generatorCardVisual(
      rule,
      references,
      { rules, scaleTypes },
      selected,
    );
    body = (
      <>
        <CardVisual
          visual={visual}
          style={{ minHeight: 160 }}
          fallback={
            <p className={emptyStyles}>No foundation values to preview yet.</p>
          }
        />
        {visual.status === "ready" && (
          <ol className={ladderStyles} aria-label="Generated sizes">
            {visual.items.map((item) => (
              <li key={item.id}>{item.label}</li>
            ))}
          </ol>
        )}
      </>
    );
  } else if (rule.type === "conditional") {
    const matrix = conditionalPreviewMatrix(
      rule,
      {
        color: snapshot.colorSystem,
        modeSets: snapshot.modeSets,
        sources,
        rules,
      },
      selected,
    );
    body =
      matrix.status === "ready" ? (
        <table className={tableStyles} aria-label="Rule results">
          <thead>
            <tr>
              <th className={headerCellStyles} scope="col">
                Mode
              </th>
              {matrix.columns.map((column) => (
                <th key={column.id} className={headerCellStyles} scope="col">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <tr key={row.id}>
                <th className={headerCellStyles} scope="row">
                  {row.label}
                </th>
                {row.cells.map((cell) => (
                  <td key={cell.id} className={cellStyles}>
                    <ValuePreview preview={cell.preview} compact />
                    <span className={cellLabelStyles}>{cell.label}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : matrix.status === "unavailable" ? (
        <ValuePreview
          label="Preview"
          preview={{ kind: "unavailable", message: matrix.message }}
        />
      ) : (
        <p className={emptyStyles}>
          This rule does not change colors, so there is nothing to preview.
        </p>
      );
  } else return null;

  return (
    <section
      className={previewStyles}
      aria-label="Preview"
      data-component="RulePreview"
    >
      <h3 className={titleStyles}>Preview</h3>
      {options.length > 1 && (
        <Picker
          label="Preview with"
          labelPosition="top"
          selectedKey={selected}
          onSelectionChange={(key) => setChoice(String(key))}
        >
          {options.map((option) => (
            <PickerItem key={option.id} id={option.id}>
              {option.label}
            </PickerItem>
          ))}
        </Picker>
      )}
      {body}
    </section>
  );
}
