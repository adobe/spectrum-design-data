// Copyright 2026 Adobe. All rights reserved.
export function normalizeTermValue<T extends string | number>(
  value: T,
): T extends string ? string : number;
export function normalizeTermValue(value: string | number): string | number {
  return typeof value === "string" ? value.trim().toLowerCase() : value;
}

export function termLabel(value: string | number): string {
  if (typeof value === "number") return String(value);
  const text = String(value).trim().replace(/-/g, " ").toLowerCase();
  return text.replace(/\p{L}/u, (letter) => letter.toUpperCase());
}

/** A system name as words ("illustrator-orange" becomes "illustrator orange"); casing is left to CSS. */
export function termWords(value: string): string {
  return value.trim().replace(/[-_\s]+/g, " ");
}

/**
 * Splits a name to read before a plural noun: "workflow" and "workflow-icon" both give
 * "workflow" + "icons". A name that is only the noun has no separate noun.
 */
export function nounPhrase(
  name: string,
  noun: string,
): { name: string; noun?: string } {
  const stem = noun.replace(/s$/, "");
  const prefix = name.trim().replace(new RegExp(`[-_\\s]+${stem}s?$`, "i"), "");
  return new RegExp(`^${stem}s?$`, "i").test(prefix)
    ? { name: prefix }
    : { name: prefix, noun };
}

/** `nounPhrase` as plain words, such as "workflow icons". */
export function nounPhraseWords(name: string, noun: string): string {
  const phrase = nounPhrase(name, noun);
  return phrase.noun
    ? `${termWords(phrase.name)} ${phrase.noun}`
    : termWords(phrase.name);
}

export function isUnchangedTermInput(
  input: string,
  value: string | number,
): boolean {
  const normalized = normalizeTermValue(input);
  return (
    normalized === normalizeTermValue(value) ||
    normalized === normalizeTermValue(termLabel(value))
  );
}
