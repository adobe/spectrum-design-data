// Copyright 2026 Adobe. All rights reserved.
// Pure ranking for global search. Every doc carries the location it opens.
import { tokenOpenLocation } from "../overlays/helpers.ts";
import type { SiteLocation } from "../location.ts";
import type { TokenEntry } from "../types.ts";
import {
  colorsEqual,
  parseColor,
  parseColorQuery,
} from "../utils/colorMath.ts";
import {
  compactModeLabel,
  normalizeQuery,
  termMatches,
} from "../utils/tokens.ts";

export type DocKind =
  | "component"
  | "part"
  | "option"
  | "context"
  | "token"
  | "term"
  | "guideline"
  | "page";

export interface SearchDoc {
  kind: DocKind;
  title: string;
  detail?: string;
  keys?: string;
  value?: { label: string; swatch?: string };
  deprecated?: boolean;
  packagePath?: string;
  to: SiteLocation;
}

export interface IndexedDoc extends SearchDoc {
  name: string;
  text: string;
  token?: TokenEntry;
}

const KIND_WEIGHT: Record<DocKind, number> = {
  component: 6,
  token: 5,
  part: 4,
  page: 3,
  context: 3,
  option: 2,
  term: 2,
  guideline: 1,
};

export function indexDocs(
  docs: SearchDoc[],
  tokens: TokenEntry[],
): IndexedDoc[] {
  const fromData = docs.map((doc) => ({
    ...doc,
    name: doc.title.toLowerCase(),
    text: [doc.title, doc.detail, doc.keys]
      .filter(Boolean)
      .join(" ")
      .toLowerCase(),
  }));
  const fromTokens = tokens.map<IndexedDoc>((token) => {
    const mode = token.modes.light ?? token.modes.desktop ?? token.modes.any;
    return {
      kind: "token",
      title: token.name,
      detail: `${token.tier} · ${token.kind}${token.deprecated ? " · deprecated" : ""}`,
      value: mode
        ? {
            label: compactModeLabel(mode, "hex"),
            swatch: mode.hex ? mode.value : undefined,
          }
        : undefined,
      deprecated: Boolean(token.deprecated),
      to: tokenOpenLocation(token),
      name: token.name,
      text: token.name,
      token,
    };
  });
  return [...fromData, ...fromTokens];
}

// A token that holds the value itself (no alias steps) outranks the aliases that point at it.
function holdsValue(token: TokenEntry, terms: string[]) {
  const modeValues = Object.values(token.modes);
  return modeValues.some((m) => {
    if (m.chain.length > 0) return false;
    const modeColor =
      token.kind === "color"
        ? (parseColor(m.value) ?? parseColor(m.hex))
        : null;
    return terms.some((term) => {
      const qColor = parseColorQuery(term);
      if (qColor && modeColor) return colorsEqual(modeColor, qColor);
      return (
        m.value.toLowerCase() === term ||
        m.value === `${term.replace(/px$/, "")}px`
      );
    });
  });
}

export function rank(query: string, docs: IndexedDoc[], limit = Infinity) {
  const terms = normalizeQuery(query);
  if (terms.length === 0) return [];
  const whole = terms.join(" ");
  const scored: { doc: IndexedDoc; score: number }[] = [];
  for (const doc of docs) {
    const matches = doc.token
      ? terms.every((term) => termMatches(doc.token!, term))
      : terms.every((term) => doc.text.includes(term));
    if (!matches) continue;
    let score = 40;
    if (doc.name === whole) score = 100;
    else if (doc.name.startsWith(whole)) score = 80;
    else if (
      doc.name.split(/[\s›:,()-]+/).some((word) => word.startsWith(terms[0]))
    )
      score = 60;
    if (doc.token && holdsValue(doc.token, terms)) score += 12;
    score += KIND_WEIGHT[doc.kind];
    if (doc.deprecated) score -= 15;
    score -= doc.name.length * 0.02;
    scored.push({ doc, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.doc);
}

// Bounded edit distance <= 1 check (insertion, deletion, substitution, or adjacent transposition).
function withinEditOne(a: string, b: string): boolean {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (la === lb) {
    let diffs = 0;
    for (let i = 0; i < la; i++) {
      if (a[i] === b[i]) continue;
      if (diffs === 0 && i + 1 < la && a[i] === b[i + 1] && a[i + 1] === b[i]) {
        diffs++;
        i++;
        continue;
      }
      diffs++;
      if (diffs > 1) return false;
    }
    return diffs === 1;
  }
  const short = la < lb ? a : b;
  const long = la < lb ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) {
      i++;
      j++;
    } else {
      if (skipped) return false;
      skipped = true;
      j++;
    }
  }
  return true;
}

// Lightweight typo fallback used only when exact substring ranking returns zero hits.
export function rankFuzzy(
  query: string,
  docs: IndexedDoc[],
  limit = 8,
): IndexedDoc[] {
  const terms = normalizeQuery(query);
  if (terms.length !== 1 || terms[0].length < 4) return [];
  const needle = terms[0];
  const scored: { doc: IndexedDoc; score: number }[] = [];
  for (const doc of docs) {
    const words = doc.name.split(/[\s›:,().-]+/).filter((w) => w.length >= 3);
    const exactish = withinEditOne(doc.name, needle);
    const wordHit =
      !exactish && words.some((word) => withinEditOne(word, needle));
    if (!exactish && !wordHit) continue;
    let score = exactish ? 80 : 50;
    score += KIND_WEIGHT[doc.kind];
    if (doc.deprecated) score -= 15;
    score -= doc.name.length * 0.02;
    scored.push({ doc, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.doc);
}

export const GROUP_LABEL: Record<DocKind, string> = {
  component: "Components",
  token: "Tokens",
  part: "Parts",
  option: "Options",
  context: "Relationships",
  term: "Glossary",
  guideline: "Guidelines",
  page: "Pages and setup",
};

// Hits grouped by kind, groups ordered by their best hit.
export function groupHits(hits: IndexedDoc[]) {
  const groups = new Map<DocKind, IndexedDoc[]>();
  for (const hit of hits) {
    let bucket = groups.get(hit.kind);
    if (!bucket) {
      bucket = [];
      groups.set(hit.kind, bucket);
    }
    bucket.push(hit);
  }
  return [...groups.entries()].map(([kind, docs]) => ({
    kind,
    label: GROUP_LABEL[kind],
    docs,
  }));
}
