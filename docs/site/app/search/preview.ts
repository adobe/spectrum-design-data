// Copyright 2026 Adobe. All rights reserved.
// Pure helpers for in-modal SearchDialog previews: doc classification, glossary term lookup,
// and matching live components and tokens.
import type { SiteLocation } from "../location.ts";
import type {
  ComponentInfo,
  TokenEntry,
  TokenTerm,
  TokenTerms,
} from "../types.ts";
import type { SearchDoc } from "./rank.ts";

export type SearchDetailKind = "term" | "guideline" | "option" | "package";

export function searchDetailKind(
  doc: Pick<SearchDoc, "kind" | "packagePath">,
): SearchDetailKind | null {
  if (doc.kind === "term") return "term";
  if (doc.kind === "guideline") return "guideline";
  if (doc.kind === "option") return "option";
  if (doc.packagePath) return "package";
  return null;
}

export function isInModalSearchDoc(
  doc: Pick<SearchDoc, "kind" | "packagePath">,
): boolean {
  return searchDetailKind(doc) !== null;
}

export function optionKeyFromTitle(title: string): string {
  const index = title.lastIndexOf(" › ");
  return index >= 0 ? title.slice(index + 3) : title;
}

export function termSlugForDoc(doc: Pick<SearchDoc, "title" | "to">): string {
  if (doc.to.scene === "component" && doc.to.query)
    return doc.to.query.trim().toLowerCase();
  return doc.title.trim().toLowerCase().replace(/\s+/g, "-");
}

function registryStemFromKeys(keys: string | undefined): string | undefined {
  const parts = (keys ?? "").trim().split(/\s+/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : undefined;
}

function humanizeSlug(slug: string): string {
  const words = slug.replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

// Matches a glossary search doc to its token-terms.json entry when available.
// Guards against cross-registry name collisions (e.g. "body" in anatomy-terms vs structures).
export function lookupTokenTerm(
  doc: Pick<SearchDoc, "title" | "keys" | "to">,
  terms: TokenTerms | null | undefined,
): TokenTerm | null {
  if (!terms) return null;
  const slug = termSlugForDoc(doc);
  const titleSlug = doc.title.trim().toLowerCase().replace(/\s+/g, "-");
  const candidate =
    terms[slug] ??
    terms[titleSlug] ??
    Object.values(terms).find(
      (entry) => entry.label.toLowerCase() === doc.title.trim().toLowerCase(),
    ) ??
    null;
  if (!candidate) return null;
  const stem = registryStemFromKeys(doc.keys);
  if (stem && candidate.source && candidate.source !== `registry/${stem}.json`)
    return null;
  return candidate;
}

export function termCategoryLabel(
  doc: Pick<SearchDoc, "keys">,
  tokenTerm: TokenTerm | null,
): string | undefined {
  if (tokenTerm) return humanizeSlug(tokenTerm.category);
  const stem = registryStemFromKeys(doc.keys);
  return stem ? humanizeSlug(stem) : undefined;
}

function matchesComponentQuery(
  component: ComponentInfo,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return [
    component.name,
    component.displayName,
    component.category,
    ...component.anatomy.map((part) => part.name),
    ...component.states,
    ...Object.entries(component.options).flatMap(([key, spec]) => [
      key,
      ...(spec.values ?? []).map((v) => v.value),
    ]),
  ].some((word) => String(word).toLowerCase().includes(q));
}

// Same live component matching rules as ComponentsScene, excluding archived components.
export function matchingComponentsForTerm(
  term: string,
  components: readonly ComponentInfo[],
): ComponentInfo[] {
  const q = term.trim().toLowerCase();
  if (!q) return [];
  return components.filter(
    (component) =>
      !component.lifecycle?.deprecatedIn && matchesComponentQuery(component, q),
  );
}

// Live (non-deprecated) tokens whose name contains the normalized term slug.
// Non-private tokens and prefix matches sort ahead of internal and mid-name matches.
export function matchingTokensForTerm(
  term: string,
  tokens: readonly TokenEntry[],
): TokenEntry[] {
  const slug = term.trim().toLowerCase().replace(/\s+/g, "-");
  if (!slug) return [];
  return tokens
    .filter(
      (token) => !token.deprecated && token.name.toLowerCase().includes(slug),
    )
    .sort((a, b) => {
      const priv = Number(Boolean(a.private)) - Number(Boolean(b.private));
      if (priv !== 0) return priv;
      const prefix =
        Number(!a.name.toLowerCase().startsWith(slug)) -
        Number(!b.name.toLowerCase().startsWith(slug));
      if (prefix !== 0) return prefix;
      return a.name.localeCompare(b.name);
    });
}

export function tokenLocationForMatch(
  token: Pick<TokenEntry, "name" | "private">,
): SiteLocation {
  return {
    scene: "tokens",
    token: token.name,
    ...(token.private ? { filter: { includePrivate: true } } : {}),
  };
}
