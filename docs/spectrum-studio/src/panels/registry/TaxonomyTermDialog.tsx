// Copyright 2026 Adobe. All rights reserved.
import { useState } from "react";
import {
  Button,
  Checkbox,
  CheckboxGroup,
  Content,
  Dialog,
  Footer,
  Heading,
  Link,
  PickerItem,
  TextArea,
  TextField,
} from "@react-spectrum/s2";
import { LoadingIndicator } from "../../components/LoadingIndicator";
import { Picker } from "../../components/fields/Picker";
import {
  isTokenValueKind,
  TAXONOMY_TOKEN_TYPE_LABELS,
  TAXONOMY_TOKEN_TYPES,
  TOKEN_VALUE_KIND_LABELS,
  TOKEN_VALUE_KINDS,
  withTaxonomyTokenTypes,
  type TaxonomyCategory,
  type TaxonomyDocument,
  type TaxonomyTerm,
} from "../../features/taxonomy/model";
import type { ReferencedTaxonomySource } from "../../features/taxonomy/referenceValidation";
import type { RegistryReference } from "../../features/taxonomy/registryReferences";
import { termLabel } from "../../features/taxonomy/termPresentation";
import { useTaxonomyValidation } from "../../features/taxonomy/useTaxonomyValidation";
import { DeprecatedBadge } from "../../components/DeprecatedBadge";
import { RegistryError } from "./RegistryFields";
import {
  registryActions,
  registryField,
  registryMuted,
  registrySurface,
  registryTableBody,
  registryTableMedium,
} from "./registryStyles";

/** Read-only term facts for View mode; the edit-only fields stay hidden. */
function TermSummary({
  document,
  category,
  term,
}: {
  document: TaxonomyDocument;
  category: TaxonomyCategory;
  term: TaxonomyTerm;
}) {
  const replacement = document.terms.find(
    (item) => item.id === term.lifecycle?.replacedBy,
  );
  return (
    <section className={registrySurface} aria-label="Term summary">
      <p className={registryMuted}>{category.name}</p>
      {term.lifecycle && (
        <p>
          <DeprecatedBadge lifecycle={term.lifecycle} />
          {replacement && ` Use ${termLabel(replacement.value)} instead.`}
        </p>
      )}
      {term.description.trim() && <p>{term.description}</p>}
    </section>
  );
}

/** Which token types a term applies to, and for Property terms the kind of value it takes. */
function TermRuleFields({
  category,
  term,
  onChange,
}: {
  category: TaxonomyCategory;
  term: TaxonomyTerm;
  onChange: (term: TaxonomyTerm) => void;
}) {
  const types = TAXONOMY_TOKEN_TYPES.filter((type) =>
    category.scopes.includes(type),
  );
  const scopes = term.scopes ?? category.scopes;
  return (
    <>
      {types.length > 1 && (
        <CheckboxGroup
          label="Applies to token types"
          description="Leave all checked to follow the category."
          orientation="horizontal"
          value={types.filter((type) => scopes.includes(type))}
          onChange={(ids) => {
            const next = withTaxonomyTokenTypes(scopes, ids);
            const { scopes: _previous, ...rest } = term;
            const followsCategory =
              next.length === category.scopes.length &&
              next.every((scope) => category.scopes.includes(scope));
            onChange(followsCategory ? rest : { ...rest, scopes: next });
          }}
        >
          {types.map((type) => (
            <Checkbox key={type} value={type}>
              {TAXONOMY_TOKEN_TYPE_LABELS[type]}
            </Checkbox>
          ))}
        </CheckboxGroup>
      )}
      {category.key === "property" && (
        <Picker
          label="Value kind"
          labelPosition="top"
          description="The kind of value tokens with this property take."
          selectedKey={term.valueKind ?? NO_VALUE_KIND}
          styles={registryField}
          onSelectionChange={(key) => {
            const { valueKind: _previous, ...rest } = term;
            onChange(
              isTokenValueKind(key) ? { ...rest, valueKind: key } : rest,
            );
          }}
        >
          <PickerItem id={NO_VALUE_KIND} textValue="Not set">
            Not set
          </PickerItem>
          {TOKEN_VALUE_KINDS.map((kind) => (
            <PickerItem
              key={kind}
              id={kind}
              textValue={TOKEN_VALUE_KIND_LABELS[kind]}
            >
              {TOKEN_VALUE_KIND_LABELS[kind]}
            </PickerItem>
          ))}
        </Picker>
      )}
    </>
  );
}
const NO_VALUE_KIND = "none";

export function TaxonomyTermDialog({
  document,
  category,
  term,
  source,
  references,
  editable,
  onSave,
  onDelete,
  onClose,
  onNavigate,
}: {
  document: TaxonomyDocument;
  category: TaxonomyCategory;
  term: TaxonomyTerm;
  source: ReferencedTaxonomySource;
  references: readonly RegistryReference[] | null;
  editable: boolean;
  onSave: (term: TaxonomyTerm) => void;
  onDelete: () => void;
  onClose: () => void;
  onNavigate?: (reference: RegistryReference) => void;
}) {
  const [draft, setDraft] = useState(term);
  const [text, setText] = useState(String(term.value));
  const [error, setError] = useState("");
  const validation = useTaxonomyValidation(source);
  function change(field: "value" | "description", value: string) {
    const next =
      field === "value"
        ? {
            ...draft,
            value:
              category.valueType === "number"
                ? value.trim()
                  ? Number(value)
                  : NaN
                : value.trim(),
          }
        : { ...draft, description: value };
    if (field === "value") setText(value);
    setDraft(next);
    setError("");
    validation.request(term.id, field, value, {
      ...document,
      terms: document.terms.map((item) => (item.id === term.id ? next : item)),
    });
  }
  return (
    <Dialog size="L" isDismissible>
      <Heading slot="title">{termLabel(term.value)}</Heading>
      <Content>
        <div className="registryTermDialog">
          {editable ? (
            <section className={registrySurface} aria-label="Term metadata">
              <TextField
                label="Term"
                value={text}
                isRequired
                styles={registryField}
                onChange={(value) => change("value", value)}
                isInvalid={!!validation.error(term.id, "value", text)}
                errorMessage={
                  validation.error(term.id, "value", text) ?? undefined
                }
              />
              <TextArea
                label="Description"
                value={draft.description}
                styles={registryField}
                onChange={(value) => change("description", value)}
              />
              <Checkbox
                isSelected={
                  category.includeInProjections &&
                  draft.includeInProjections !== false
                }
                isDisabled={!category.includeInProjections}
                onChange={(includeInProjections) =>
                  setDraft({ ...draft, includeInProjections })
                }
              >
                Include in names and hierarchy
              </Checkbox>
              <TermRuleFields
                category={category}
                term={draft}
                onChange={setDraft}
              />
              <RegistryError message={error || validation.failure} />
              {validation.failure && (
                <Button variant="secondary" onPress={validation.retry}>
                  Retry
                </Button>
              )}
              {validation.showPending && (
                <LoadingIndicator size="M" aria-label="Checking term" />
              )}
            </section>
          ) : (
            <TermSummary document={document} category={category} term={term} />
          )}
          <section className={registrySurface} aria-label="Term references">
            <h3>
              References
              {references && ` (${references.length.toLocaleString()})`}
            </h3>
            {!references && (
              <RegistryError message="Reference information is unavailable." />
            )}
            {references && (
              <div className="registryTableScroll">
                <table
                  className={`registryTable ${registryTableMedium}`}
                  aria-label="References"
                >
                  <thead>
                    <tr>
                      <th scope="col">Reference</th>
                      <th scope="col">Page</th>
                    </tr>
                  </thead>
                  <tbody className={registryTableBody}>
                    {!references.length && (
                      <tr>
                        <td colSpan={2}>No references.</td>
                      </tr>
                    )}
                    {[...references]
                      .sort(
                        (a, b) =>
                          Number(a.group !== "Token uses") -
                          Number(b.group !== "Token uses"),
                      )
                      .map((row) => (
                        <tr key={row.id}>
                          <th scope="row">
                            <Link
                              href={row.href}
                              onPress={() => {
                                onNavigate?.(row);
                                onClose();
                              }}
                            >
                              {row.label}
                            </Link>
                          </th>
                          <td>{row.owner}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </Content>
      <Footer>
        <div className={`registryDialogFooter ${registryActions}`}>
          {editable && (
            <Button variant="negative" onPress={onDelete}>
              Delete term
            </Button>
          )}
          <div className={registryActions}>
            <Button variant="secondary" onPress={onClose}>
              {editable ? "Cancel" : "Close"}
            </Button>
            {editable && (
              <Button
                variant="accent"
                onPress={() => {
                  try {
                    if (!text.trim()) throw new Error("Enter a term.");
                    if (
                      typeof draft.value === "number" &&
                      !Number.isFinite(draft.value)
                    )
                      throw new Error("Enter a finite number.");
                    onSave(draft);
                    onClose();
                  } catch (failure) {
                    setError(
                      failure instanceof Error
                        ? failure.message
                        : String(failure),
                    );
                  }
                }}
              >
                Save
              </Button>
            )}
          </div>
        </div>
      </Footer>
    </Dialog>
  );
}
