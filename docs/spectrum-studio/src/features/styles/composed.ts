// Copyright 2026 Adobe. All rights reserved.
import Color from "colorjs.io";
import { contrastRatio, luminance } from "../color-system/colorMath";
import type { VariantProperty } from "../option-groups/model";
import type { TaxonomyDocument } from "../taxonomy/model";
import { termLabel } from "../taxonomy/termPresentation";
import type {
  ComposedStyle,
  StyleKind,
  StylePart,
  StylePublication,
  StylesDocument,
} from "./model";

/** Selected entry id for each option group, by group id. */
export type ComposedSelection = { readonly [groupId: string]: string };

export const DEFAULT_LINK_KEY = "default";

export function composedLinkKey(entryIds: readonly string[]) {
  return entryIds.length ? [...entryIds].sort().join("|") : DEFAULT_LINK_KEY;
}

/** Every option combination, default entries first, in group order. */
export function composedCombinations(
  style: Pick<ComposedStyle, "options">,
): ComposedSelection[] {
  return style.options.reduce<ComposedSelection[]>(
    (rows, group) => {
      const entries = [
        ...group.options.filter((entry) => entry.id === group.defaultOptionId),
        ...group.options.filter((entry) => entry.id !== group.defaultOptionId),
      ];
      return rows.flatMap((row) =>
        entries.map((entry) => ({ ...row, [group.id]: entry.id })),
      );
    },
    [{}],
  );
}

/** Only non-default entries take part in a link key. */
function chosenEntries(style: ComposedStyle, selection: ComposedSelection) {
  return style.options.flatMap((group) => {
    const id = selection[group.id] ?? group.defaultOptionId;
    return id === group.defaultOptionId ? [] : [id];
  });
}

export function composedSelectionKey(
  style: ComposedStyle,
  selection: ComposedSelection,
) {
  return composedLinkKey(chosenEntries(style, selection));
}

/**
 * The link a part uses for one combination: the exact combination first,
 * then each single chosen entry in group order, then the default link.
 */
export function resolvePartLink(
  style: ComposedStyle,
  part: StylePart,
  selection: ComposedSelection,
): { target: string; key: string } | undefined {
  const chosen = chosenEntries(style, selection);
  const keys = [
    composedLinkKey(chosen),
    ...(chosen.length > 1 ? chosen : []),
    DEFAULT_LINK_KEY,
  ];
  for (const key of keys)
    if (part.links[key]) return { target: part.links[key], key };
  return undefined;
}

export function resolveStyleLinks(
  style: ComposedStyle,
  selection: ComposedSelection,
): { [partId: string]: string | undefined } {
  return Object.fromEntries(
    style.parts.map((part) => [
      part.id,
      resolvePartLink(style, part, selection)?.target,
    ]),
  );
}

/** Style items link by publication, so the row follows the current mode. */
export function linkedTokenRow(
  target: string,
  publications: readonly StylePublication[],
  modeKey: string,
): string {
  const publication = publications.find((entry) => entry.id === target);
  if (!publication) return target;
  return (
    publication.rows[modeKey] ?? Object.values(publication.rows)[0] ?? target
  );
}

/** Diagnostics only; Studio never refuses to load a combined Style. */
export function composedStyleIssues(
  style: ComposedStyle,
  isKnownTarget: (target: string) => boolean,
  isStyleItem: (target: string) => boolean = () => true,
): string[] {
  const issues: string[] = [];
  for (const part of style.parts) {
    for (const target of new Set(Object.values(part.links)))
      if (!isKnownTarget(target))
        issues.push(`${partLabel(part.kind)}: a linked token is unavailable.`);
      else if (!isStyleItem(target))
        issues.push(
          `${partLabel(part.kind)}: links a foundation token. Pick an Attribute or Element Style instead.`,
        );
    if (
      composedCombinations(style).some(
        (selection) => !resolvePartLink(style, part, selection),
      )
    )
      issues.push(`${partLabel(part.kind)}: some options have no link.`);
  }
  return issues;
}

export const PART_LABELS: Record<StyleKind, string> = {
  text: "Text",
  icon: "Icon",
  background: "Background",
  border: "Border",
  shadow: "Shadow",
  color: "Other color",
};
export const partLabel = (kind: StyleKind) => PART_LABELS[kind];

export function createComposedStyle(label: string): ComposedStyle {
  if (!label.trim()) throw new Error("Give the Style a name.");
  return {
    id: crypto.randomUUID(),
    label: label.trim(),
    options: [],
    parts: [{ id: crypto.randomUUID(), kind: "background", links: {} }],
  };
}

export function addComposedPart(
  style: ComposedStyle,
  kind: StyleKind,
): ComposedStyle {
  if (style.parts.some((part) => part.kind === kind))
    throw new Error(`This Style already has a ${partLabel(kind)} part.`);
  return {
    ...style,
    parts: [...style.parts, { id: crypto.randomUUID(), kind, links: {} }],
  };
}

export function removeComposedPart(
  style: ComposedStyle,
  partId: string,
): ComposedStyle {
  if (style.parts.length <= 1)
    throw new Error("A Style needs at least one part.");
  return { ...style, parts: style.parts.filter((part) => part.id !== partId) };
}

/** Sets or clears one link; an empty target removes it. */
export function setComposedLink(
  style: ComposedStyle,
  partId: string,
  key: string,
  target: string | null,
): ComposedStyle {
  return {
    ...style,
    parts: style.parts.map((part) => {
      if (part.id !== partId) return part;
      const links = { ...part.links };
      if (target) links[key] = target;
      else delete links[key];
      return { ...part, links };
    }),
  };
}

/** An option group taken from a Registry category, one entry per chosen term. */
export function addComposedOptionGroup(
  style: ComposedStyle,
  taxonomy: TaxonomyDocument,
  categoryId: string,
  termIds: readonly string[],
): ComposedStyle {
  const category = taxonomy.categories.find((item) => item.id === categoryId);
  if (!category || !category.scopes.includes("styles"))
    throw new Error("Choose a Registry category available to Styles.");
  if (style.options.some((group) => group.categoryId === categoryId))
    throw new Error(`This Style already has ${category.name} options.`);
  const terms = termIds.map((id) => {
    const term = taxonomy.terms.find(
      (item) => item.id === id && item.categoryId === categoryId,
    );
    if (!term) throw new Error("A chosen Registry term is unavailable.");
    return term;
  });
  const options = [
    { id: crypto.randomUUID(), name: "Default", classification: {} },
    ...terms.map((term) => ({
      id: crypto.randomUUID(),
      name: termLabel(term.value),
      classification: { [categoryId]: term.id },
    })),
  ];
  const group: VariantProperty = {
    id: crypto.randomUUID(),
    kind: "variant",
    name: category.name,
    categoryId,
    classification: {},
    defaultOptionId: options[0].id,
    options,
  };
  return { ...style, options: [...style.options, group] };
}

/** Removes a group and every link that names one of its entries. */
export function removeComposedOptionGroup(
  style: ComposedStyle,
  groupId: string,
): ComposedStyle {
  const group = style.options.find((item) => item.id === groupId);
  if (!group) return style;
  const removed = new Set(group.options.map((entry) => entry.id));
  return {
    ...style,
    options: style.options.filter((item) => item.id !== groupId),
    parts: style.parts.map((part) => ({
      ...part,
      links: Object.fromEntries(
        Object.entries(part.links).filter(([key]) =>
          key.split("|").every((id) => !removed.has(id)),
        ),
      ),
    })),
  };
}

/** The token fields a combined Style reads. Component tokens fit this shape. */
export interface LinkableToken {
  id: string;
  name: string;
  displayValue: string;
  value?: unknown;
  ownerId: string;
  kind: "primitive" | "semantic";
  outputError?: unknown;
}
export interface ComposedLinkChoice {
  /** A publication id for Style items, so the link does not depend on mode. */
  id: string;
  name: string;
  displayValue: string;
  allowed: boolean;
}

/**
 * What a part can link to in the current mode: Style item tokens, offered by
 * publication, and allowed only for the part's kind. Foundation tokens are not
 * offered, so each color keeps one owner in its Attribute or Element Style.
 */
export function composedLinkChoices(
  tokens: readonly LinkableToken[],
  document: Pick<StylesDocument, "recipes" | "publications">,
  modeKey: string,
  kind: StyleKind,
): ComposedLinkChoice[] {
  const kinds = new Map(
    document.recipes.map((recipe) => [recipe.id, recipe.kind]),
  );
  const publicationOfRow = new Map<string, StylePublication>();
  for (const publication of document.publications)
    for (const row of Object.values(publication.rows))
      publicationOfRow.set(row, publication);
  const choices: ComposedLinkChoice[] = [];
  for (const token of tokens) {
    const publication = publicationOfRow.get(token.id);
    if (!publication) continue;
    if (linkedTokenRow(publication.id, [publication], modeKey) !== token.id)
      continue;
    choices.push({
      id: publication.id,
      name: token.name,
      displayValue: token.displayValue,
      allowed: !token.outputError && kinds.get(publication.recipeId) === kind,
    });
  }
  return choices;
}

/** The token a link reaches in the current mode, or undefined when it is unavailable. */
export function linkedToken<Token extends LinkableToken>(
  target: string | undefined,
  tokens: readonly Token[],
  publications: readonly StylePublication[],
  modeKey: string,
): Token | undefined {
  if (!target) return undefined;
  const row = linkedTokenRow(target, publications, modeKey);
  return tokens.find((token) => token.id === row);
}

/** WCAG minimum for a part read against its background. */
export function contrastMinimum(kind: StyleKind) {
  return kind === "text" ? 4.5 : kind === "icon" ? 3 : undefined;
}

export function composedStylesOf(document: StylesDocument) {
  return document.composedStyles ?? [];
}

/** WCAG contrast between two opaque CSS colors, or undefined when it cannot be read. */
export function linkedContrast(
  foreground: unknown,
  background: unknown,
): number | undefined {
  try {
    if (typeof foreground !== "string" || typeof background !== "string")
      return undefined;
    const read = (value: string) => {
      const color = new Color(value);
      if ((color.alpha ?? 1) < 1) throw new Error("Translucent color.");
      const [red, green, blue] = color.to("srgb-linear").coords;
      return luminance([red ?? 0, green ?? 0, blue ?? 0]);
    };
    return contrastRatio(read(foreground), read(background));
  } catch {
    return undefined;
  }
}
