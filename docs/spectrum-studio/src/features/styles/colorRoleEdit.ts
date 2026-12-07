// Copyright 2026 Adobe. All rights reserved.
import { taxonomyValueKey, type TaxonomyDocument } from "../taxonomy/model";
import { renameTaxonomyTerm } from "../taxonomy/lifecycle";
import { termLabel } from "../taxonomy/termPresentation";

/**
 * Applies an inline Color roles edit to the role's Registry term: its name and
 * description. The term keeps its ID, so every reference follows the new name.
 * Returns the same document when nothing changed.
 */
export function editColorRoleTerm(
  document: TaxonomyDocument,
  termId: string,
  draft: { name: string; description: string },
): TaxonomyDocument {
  const term = document.terms.find((item) => item.id === termId);
  if (!term) throw new Error("This role is no longer in the Registry.");
  const name = draft.name.trim();
  if (!name) throw new Error("Enter a name.");
  const taken = document.terms.find(
    (item) =>
      item.id !== termId &&
      item.categoryId === term.categoryId &&
      taxonomyValueKey(item.value) === taxonomyValueKey(name),
  );
  if (taken)
    throw new Error(
      `Another role is already called ${termLabel(taken.value)}.`,
    );
  let next =
    String(term.value) === name
      ? document
      : renameTaxonomyTerm(document, termId, name);
  const description = draft.description.trim();
  if ((term.description ?? "") !== description)
    next = {
      ...next,
      terms: next.terms.map((item) =>
        item.id === termId ? { ...item, description } : item,
      ),
    };
  return next;
}
