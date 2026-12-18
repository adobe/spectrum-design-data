// Copyright 2026 Adobe. All rights reserved.
import {
  projectClassification,
  type Classification,
  type TaxonomyCategory,
  type TaxonomyDocument,
  type TaxonomyScope,
  type TaxonomyTerm,
  type TokenValueKind,
} from "../taxonomy/model";
import type { BrowserTokenEdit, BrowserTokenEdits } from "./browserEditTypes";
import { categoryAllowsTier, type TokenTier } from "./tier";

export type NewTokenTier = TokenTier;
export type NewTokenType = NonNullable<
  NonNullable<BrowserTokenEdit["authoring"]>["manual"]
>["type"];
/** Token types a new token can have; the Property term's scopes choose one. */
export const NEW_TOKEN_TYPES: readonly NewTokenType[] = [
  "colors",
  "spacing",
  "size",
  "radius",
  "opacity",
  "typography",
  "elevation",
];
/** Number-valued categories that order tokens in different ways. */
const ORDINAL_CATEGORY_KEYS = ["number", "scaleIndex"];

export interface NewTokenAnswers {
  tier?: NewTokenTier;
  /** Property term id. It decides the token type and value kind. */
  property?: string;
  /** The ordering category chosen when more than one applies. */
  ordinal?: string;
  /** Category id to term id. Skipped categories are absent. */
  terms: Record<string, string>;
  /** Mode sets the token varies by. Missing keeps the type's usual mode sets. */
  modeSetIds?: string[];
}

export interface NewTokenQuestion {
  category: TaxonomyCategory;
  terms: TaxonomyTerm[];
}

export type NewTokenStep =
  | { kind: "tier" }
  | { kind: "property"; terms: TaxonomyTerm[] }
  | { kind: "ordinal"; categories: TaxonomyCategory[] }
  | ({ kind: "category" } & NewTokenQuestion)
  | { kind: "modes" }
  | { kind: "review" };

const isActive = (item: { lifecycle?: unknown }) => !item.lifecycle;

export const newTokenTermType = (
  term: Pick<TaxonomyTerm, "scopes">,
): NewTokenType | undefined =>
  NEW_TOKEN_TYPES.find((type) => term.scopes?.includes(type));

const propertyCategory = (taxonomy: TaxonomyDocument) =>
  taxonomy.categories.find((category) => category.key === "property");

/** Property terms with a token type. Terms without one are not offered. */
export function newTokenProperties(
  taxonomy: TaxonomyDocument,
  tier?: NewTokenTier,
): TaxonomyTerm[] {
  const property = propertyCategory(taxonomy);
  if (!property || (tier && !categoryAllowsTier(property, tier))) return [];
  return taxonomy.terms.filter(
    (term) =>
      term.categoryId === property.id &&
      isActive(term) &&
      !!newTokenTermType(term),
  );
}

const propertyTerm = (taxonomy: TaxonomyDocument, answers: NewTokenAnswers) =>
  answers.property
    ? newTokenProperties(taxonomy, answers.tier).find(
        (term) => term.id === answers.property,
      )
    : undefined;

/** The token type of the chosen Property term. */
export function newTokenType(
  taxonomy: TaxonomyDocument,
  answers: NewTokenAnswers,
): NewTokenType | undefined {
  const term = propertyTerm(taxonomy, answers);
  return term && newTokenTermType(term);
}

/** The kind of value the chosen Property term takes. */
export function newTokenValueKind(
  taxonomy: TaxonomyDocument,
  answers: NewTokenAnswers,
): TokenValueKind | undefined {
  return propertyTerm(taxonomy, answers)?.valueKind;
}

/**
 * Categories asked for this tier and type, in the taxonomy's name order.
 * Property is asked first, on its own step, so it is not included.
 */
export function newTokenQuestions(
  taxonomy: TaxonomyDocument,
  tier: NewTokenTier,
  type: NewTokenType,
): NewTokenQuestion[] {
  const scope: TaxonomyScope = type;
  const property = propertyCategory(taxonomy);
  return taxonomy.order.flatMap((id) => {
    const category = taxonomy.categories.find((item) => item.id === id);
    if (
      !category ||
      category.id === property?.id ||
      !isActive(category) ||
      !category.scopes.includes(scope) ||
      !categoryAllowsTier(category, tier)
    )
      return [];
    const terms = taxonomy.terms.filter(
      (term) =>
        term.categoryId === id &&
        isActive(term) &&
        (!term.scopes || term.scopes.includes(scope)),
    );
    return terms.length ? [{ category, terms }] : [];
  });
}

/** When several ordering categories apply, only the chosen one is asked. */
function activeQuestions(taxonomy: TaxonomyDocument, answers: NewTokenAnswers) {
  const type = newTokenType(taxonomy, answers);
  const all =
    answers.tier && type ? newTokenQuestions(taxonomy, answers.tier, type) : [];
  const ordinals = all
    .filter((question) => ORDINAL_CATEGORY_KEYS.includes(question.category.key))
    .map((question) => question.category);
  if (ordinals.length < 2) return { all, questions: all, ordinals: [] };
  return {
    all,
    questions: all.filter(
      (question) =>
        !ordinals.includes(question.category) ||
        question.category.id === answers.ordinal,
    ),
    ordinals,
  };
}

export function newTokenSteps(
  taxonomy: TaxonomyDocument,
  answers: NewTokenAnswers,
): NewTokenStep[] {
  const steps: NewTokenStep[] = [
    { kind: "tier" },
    { kind: "property", terms: newTokenProperties(taxonomy, answers.tier) },
  ];
  if (answers.tier && newTokenType(taxonomy, answers)) {
    const { all, questions, ordinals } = activeQuestions(taxonomy, answers);
    const ordinalAt = all.findIndex((question) =>
      ordinals.includes(question.category),
    );
    for (const [index, question] of all.entries()) {
      if (index === ordinalAt)
        steps.push({ kind: "ordinal", categories: ordinals });
      if (questions.includes(question))
        steps.push({ kind: "category", ...question });
    }
    steps.push({ kind: "modes" });
  }
  steps.push({ kind: "review" });
  return steps;
}

export function newTokenClassification(
  taxonomy: TaxonomyDocument,
  answers: NewTokenAnswers,
): Classification {
  const property = propertyCategory(taxonomy);
  const term = propertyTerm(taxonomy, answers);
  if (!answers.tier || !property || !term) return {};
  const asked = new Map(
    activeQuestions(taxonomy, answers).questions.map((question) => [
      question.category.id,
      question.terms,
    ]),
  );
  return {
    [property.id]: term.id,
    ...Object.fromEntries(
      Object.entries(answers.terms).filter(([id, termId]) =>
        asked.get(id)?.some((item) => item.id === termId),
      ),
    ),
  };
}

export interface NewTokenPreview {
  name: string;
  issues: string[];
  duplicate?: { id: string; name: string };
}

export function newTokenPreview(
  taxonomy: TaxonomyDocument,
  answers: NewTokenAnswers,
  existing: readonly { id: string; name: string }[],
): NewTokenPreview {
  const type = newTokenType(taxonomy, answers);
  if (!answers.tier || !type)
    return { name: "", issues: ["Choose a token tier and property."] };
  const classification = newTokenClassification(taxonomy, answers);
  const { all } = activeQuestions(taxonomy, answers);
  if (all.length && Object.keys(classification).length < 2)
    return { name: "", issues: ["Answer at least one question."] };
  const projection = projectClassification(
    taxonomy,
    classification,
    type,
    answers.tier,
  );
  const duplicate = projection.name
    ? existing.find((token) => token.name === projection.name)
    : undefined;
  return {
    name: projection.name,
    issues: projection.issues,
    ...(duplicate
      ? { duplicate: { id: duplicate.id, name: duplicate.name } }
      : {}),
  };
}

/** Adds an untargeted draft token; values are set afterwards in the Token Dialog. */
export function createNewTokenEdit(
  taxonomy: TaxonomyDocument,
  answers: NewTokenAnswers,
  edits: BrowserTokenEdits,
  existing: readonly { id: string; name: string }[],
  id: string = crypto.randomUUID(),
): BrowserTokenEdits {
  const preview = newTokenPreview(taxonomy, answers, existing);
  if (preview.duplicate)
    throw new Error(`${preview.duplicate.name} already exists.`);
  if (preview.issues.length) throw new Error(preview.issues.join(" "));
  if (edits[id] || existing.some((token) => token.id === id))
    throw new Error("This token identity already exists.");
  const type = newTokenType(taxonomy, answers)!;
  return {
    ...edits,
    [id]: {
      values: {},
      authoring: {
        assignments: {},
        classification: newTokenClassification(taxonomy, answers),
        manual: {
          tier: answers.tier!,
          type,
          unit:
            newTokenValueKind(taxonomy, answers) === "dimension" ? "px" : "",
          groupId: `manual-${type}`,
          ...(answers.modeSetIds && {
            modeSetIds: [...new Set(answers.modeSetIds)],
          }),
        },
      },
    },
  };
}
