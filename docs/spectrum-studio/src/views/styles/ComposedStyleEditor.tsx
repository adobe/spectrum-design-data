// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Button,
  Checkbox,
  CheckboxGroup,
  Picker,
  PickerItem,
  Text,
  TextField,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Delete from "@react-spectrum/s2/icons/Delete";
import { useAtomValue, useStore } from "jotai";
import { useMemo, useState } from "react";
import { PAGE_BODY_CLASS, PageHeader } from "../../components/PageHeader";
import { TokenComboBox } from "../../components/fields/TokenComboBox";
import { useNotify } from "../../components/notifications/notificationContext";
import { componentTokensAtom } from "../../features/components/state";
import {
  addComposedOptionGroup,
  addComposedPart,
  composedCombinations,
  composedLinkChoices,
  composedSelectionKey,
  composedStyleIssues,
  composedStylesOf,
  contrastMinimum,
  createComposedStyle,
  linkedContrast,
  linkedToken,
  partLabel,
  PART_LABELS,
  removeComposedOptionGroup,
  removeComposedPart,
  resolvePartLink,
  setComposedLink,
  type ComposedSelection,
} from "../../features/styles/composed";
import {
  STYLE_KINDS,
  type ComposedStyle,
  type StyleKind,
  type StylesDocument,
} from "../../features/styles/model";
import type { ComponentToken } from "../../features/components/references";
import type { TaxonomyDocument } from "../../features/taxonomy/model";
import {
  removeComposedStyleAtom,
  restoreComposedStyleAtom,
  saveComposedStyleAtom,
  stylesDocumentAtom,
} from "../../features/styles/state";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { termLabel } from "../../features/taxonomy/termPresentation";
import { browserModeContextAtom } from "../../features/tokens/browserState";
import { editModeAtom } from "../../state/view/editMode";

const sectionStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 12,
  padding: 16,
  backgroundColor: "layer-1",
  borderRadius: "xl",
  minWidth: 0,
});
const rowStyles = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "end",
  gap: 12,
});
const headingStyles = style({ font: "title-sm", margin: 0 });
const noteStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});
const gridStyles = style({ width: "full", borderCollapse: "collapse" });
const cellStyles = style({
  padding: 8,
  textAlign: "start",
  verticalAlign: "top",
  minWidth: 160,
});

/**
 * Styles made of parts. Each part links to tokens that Color roles, Elements
 * and Attributes already make, so a combined Style adds no tokens.
 */
export function ComposedStyleEditor({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  const document = useAtomValue(stylesDocumentAtom),
    taxonomy = useAtomValue(taxonomyDocumentAtom),
    tokens = useAtomValue(componentTokensAtom),
    mode = useAtomValue(browserModeContextAtom),
    editing = useAtomValue(editModeAtom),
    store = useStore(),
    notify = useNotify();
  const styles = composedStylesOf(document);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const current = styles.find((item) => item.id === selectedId) ?? styles[0];
  const save = (change: () => ComposedStyle) =>
    notify.edit(() => {
      store.set(saveComposedStyleAtom, change());
      return true;
    });
  return (
    <div className={`colorRolesPage ${PAGE_BODY_CLASS}`}>
      <PageHeader title={title} description={description} />
      <div className={rowStyles}>
        {styles.length > 0 && (
          <Picker
            label="Style"
            selectedKey={current?.id ?? null}
            onSelectionChange={(key) => setSelectedId(String(key))}
          >
            {styles.map((item) => (
              <PickerItem key={item.id} id={item.id}>
                {item.label}
              </PickerItem>
            ))}
          </Picker>
        )}
        {editing && (
          <form
            className={rowStyles}
            onSubmit={(event) => {
              event.preventDefault();
              const added = notify.added("style", () => {
                const created = createComposedStyle(newName);
                store.set(saveComposedStyleAtom, created);
                return created;
              });
              if (added) {
                setSelectedId(added.id);
                setNewName("");
              }
            }}
          >
            <TextField
              label="New Style"
              value={newName}
              onChange={setNewName}
            />
            <Button
              type="submit"
              variant="secondary"
              isDisabled={!newName.trim()}
            >
              Add Style
            </Button>
          </form>
        )}
      </div>
      {current ? (
        <StyleBody
          key={current.id}
          style={current}
          editing={editing}
          save={save}
          onDelete={() =>
            notify.remove({
              kind: "style",
              noun: current.label,
              run: (target) => target.set(removeComposedStyleAtom, current.id),
              undo: (removed) => {
                if (removed) store.set(restoreComposedStyleAtom, removed);
              },
            })
          }
          taxonomy={taxonomy}
          tokens={tokens}
          document={document}
          modeKey={mode.key}
        />
      ) : (
        <Text>
          No Styles yet. A Style combines parts, such as a background and its
          text, and links each part to tokens you already have.
        </Text>
      )}
    </div>
  );
}

function StyleBody({
  style: current,
  editing,
  save,
  onDelete,
  taxonomy,
  tokens,
  document,
  modeKey,
}: {
  style: ComposedStyle;
  editing: boolean;
  save: (change: () => ComposedStyle) => boolean | undefined;
  onDelete: () => void;
  taxonomy: TaxonomyDocument;
  tokens: readonly ComponentToken[];
  document: StylesDocument;
  modeKey: string;
}) {
  const [label, setLabel] = useState(current.label);
  const [description, setDescription] = useState(current.description ?? "");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [termIds, setTermIds] = useState<string[]>([]);
  const [partKind, setPartKind] = useState<StyleKind | null>(null);
  const categories = taxonomy.categories.filter(
    (category) =>
      category.scopes.includes("styles") &&
      !current.options.some((group) => group.categoryId === category.id),
  );
  const categoryTerms = taxonomy.terms.filter(
    (term) => term.categoryId === categoryId,
  );
  const unusedKinds = STYLE_KINDS.filter(
    (kind) => !current.parts.some((part) => part.kind === kind),
  );
  const rows = composedCombinations(current);
  const background = current.parts.find((part) => part.kind === "background");
  const choices = useMemo(
    () =>
      new Map(
        current.parts.map((part) => [
          part.id,
          composedLinkChoices(tokens, document, modeKey, part.kind),
        ]),
      ),
    [current.parts, tokens, document, modeKey],
  );
  const known = new Set([
    ...tokens.map((token) => token.id),
    ...document.publications.map((publication) => publication.id),
  ]);
  const issues = composedStyleIssues(current, (target) => known.has(target));
  const valueOf = (target: string | undefined) =>
    linkedToken(target, tokens, document.publications, modeKey)?.value;
  const rowLabel = (selection: ComposedSelection) =>
    current.options
      .map(
        (group) =>
          group.options.find((entry) => entry.id === selection[group.id])
            ?.name ?? "Default",
      )
      .join(", ") || "Default";
  return (
    <>
      <section className={sectionStyles} aria-label="About this Style">
        <div className={rowStyles}>
          <TextField
            label="Name"
            value={label}
            isReadOnly={!editing}
            isRequired
            onChange={setLabel}
            onBlur={() => {
              if (label.trim() && label.trim() !== current.label)
                save(() => ({ ...current, label: label.trim() }));
              else setLabel(current.label);
            }}
          />
          <TextField
            label="Description"
            value={description}
            isReadOnly={!editing}
            onChange={setDescription}
            onBlur={() => {
              const next = description.trim();
              if (next === (current.description ?? "")) return;
              const { description: _old, ...rest } = current;
              save(() => (next ? { ...rest, description: next } : rest));
            }}
          />
          {editing && (
            <ActionButton
              aria-label={`Delete ${current.label}`}
              onPress={onDelete}
            >
              <Delete />
              <Text>Delete Style</Text>
            </ActionButton>
          )}
        </div>
        <p className={noteStyles}>
          This Style makes no tokens. Components that use it get these links in
          their component token data.
        </p>
      </section>

      <section className={sectionStyles} aria-label="Parts">
        <h2 className={headingStyles}>Parts</h2>
        <div className={rowStyles}>
          {current.parts.map((part) => (
            <span key={part.id} className={rowStyles}>
              <Text>{partLabel(part.kind)}</Text>
              {editing && current.parts.length > 1 && (
                <ActionButton
                  isQuiet
                  aria-label={`Remove ${partLabel(part.kind)} part`}
                  onPress={() =>
                    save(() => removeComposedPart(current, part.id))
                  }
                >
                  <Delete />
                </ActionButton>
              )}
            </span>
          ))}
        </div>
        {editing && unusedKinds.length > 0 && (
          <div className={rowStyles}>
            <Picker
              label="Add a part"
              selectedKey={partKind}
              onSelectionChange={(key) => setPartKind(key as StyleKind)}
            >
              {unusedKinds.map((kind) => (
                <PickerItem key={kind} id={kind}>
                  {PART_LABELS[kind]}
                </PickerItem>
              ))}
            </Picker>
            <Button
              variant="secondary"
              isDisabled={!partKind}
              onPress={() => {
                if (!partKind) return;
                if (save(() => addComposedPart(current, partKind)))
                  setPartKind(null);
              }}
            >
              Add part
            </Button>
          </div>
        )}
      </section>

      <section className={sectionStyles} aria-label="Options">
        <h2 className={headingStyles}>Options</h2>
        {current.options.length === 0 && (
          <p className={noteStyles}>No options. Every part uses one link.</p>
        )}
        {current.options.map((group) => (
          <div key={group.id} className={rowStyles}>
            <Text>
              {group.name}:{" "}
              {group.options.map((entry) => entry.name).join(", ")}
            </Text>
            {editing && (
              <ActionButton
                isQuiet
                aria-label={`Remove ${group.name} options`}
                onPress={() =>
                  save(() => removeComposedOptionGroup(current, group.id))
                }
              >
                <Delete />
              </ActionButton>
            )}
          </div>
        ))}
        {editing && categories.length > 0 && (
          <div className={rowStyles}>
            <Picker
              label="Registry category"
              selectedKey={categoryId}
              onSelectionChange={(key) => {
                setCategoryId(String(key));
                setTermIds([]);
              }}
            >
              {categories.map((category) => (
                <PickerItem key={category.id} id={category.id}>
                  {category.name}
                </PickerItem>
              ))}
            </Picker>
            {categoryId && (
              <CheckboxGroup
                label="Terms"
                orientation="horizontal"
                value={termIds}
                onChange={setTermIds}
              >
                {categoryTerms.map((term) => (
                  <Checkbox key={term.id} value={term.id}>
                    {termLabel(term.value)}
                  </Checkbox>
                ))}
              </CheckboxGroup>
            )}
            <Button
              variant="secondary"
              isDisabled={!categoryId || termIds.length === 0}
              onPress={() => {
                if (!categoryId) return;
                if (
                  save(() =>
                    addComposedOptionGroup(
                      current,
                      taxonomy,
                      categoryId,
                      termIds,
                    ),
                  )
                ) {
                  setCategoryId(null);
                  setTermIds([]);
                }
              }}
            >
              Add options
            </Button>
          </div>
        )}
      </section>

      <section className={sectionStyles} aria-label="Links">
        <h2 className={headingStyles}>Links</h2>
        <p className={noteStyles}>
          Pick the token each part uses for each option. A blank cell uses the
          Default row. Contrast is checked against the background in the current
          mode.
        </p>
        <table className={gridStyles}>
          <thead>
            <tr>
              <th className={cellStyles}>Option</th>
              {current.parts.map((part) => (
                <th key={part.id} className={cellStyles}>
                  {partLabel(part.kind)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((selection) => {
              const key = composedSelectionKey(current, selection);
              const backgroundValue =
                background &&
                valueOf(
                  resolvePartLink(current, background, selection)?.target,
                );
              return (
                <tr key={key}>
                  <th className={cellStyles} scope="row">
                    {rowLabel(selection)}
                  </th>
                  {current.parts.map((part) => {
                    const resolved = resolvePartLink(current, part, selection);
                    const minimum = contrastMinimum(part.kind);
                    const ratio =
                      minimum && backgroundValue !== undefined
                        ? linkedContrast(
                            valueOf(resolved?.target),
                            backgroundValue,
                          )
                        : undefined;
                    const partChoices = choices.get(part.id) ?? [];
                    return (
                      <td key={part.id} className={cellStyles}>
                        <TokenComboBox
                          ariaLabel={`${partLabel(part.kind)}, ${rowLabel(selection)}`}
                          size="S"
                          isDisabled={!editing}
                          placeholder={
                            resolved && resolved.key !== key
                              ? `Uses ${resolved.key === "default" ? "Default" : "a single option"}`
                              : undefined
                          }
                          selectedKey={part.links[key] ?? null}
                          options={partChoices.map((choice) => ({
                            id: choice.id,
                            kind: "token",
                            name: choice.name,
                            matchValue: choice.displayValue,
                            displayValue: choice.displayValue,
                          }))}
                          isOptionAllowed={(option) =>
                            !!partChoices.find(
                              (choice) => choice.id === option.id,
                            )?.allowed
                          }
                          onChange={(target) =>
                            save(() =>
                              setComposedLink(current, part.id, key, target),
                            )
                          }
                        />
                        {ratio !== undefined && minimum && (
                          <p className={noteStyles}>
                            {`Contrast ${ratio.toFixed(2)}:1, ${
                              ratio >= minimum ? "passes" : "fails"
                            } ${minimum}:1`}
                          </p>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {issues.map((issue) => (
          <p key={issue} className={noteStyles}>
            {issue}
          </p>
        ))}
      </section>
    </>
  );
}
