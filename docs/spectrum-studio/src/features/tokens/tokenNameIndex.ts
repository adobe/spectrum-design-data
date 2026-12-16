// Copyright 2026 Adobe. All rights reserved.

/**
 * Indexes tokens by the name a generator gave them, so a foundation page can find
 * the token behind a value it shows. Generated names win over renamed ones because
 * foundation pages show the generated name, and primitives win name clashes.
 */
export function tokenNameIndex<
  Token extends { name: string; generatedName?: string; tier?: string },
>(tokens: readonly Token[]): Map<string, Token> {
  const index = new Map<string, Token>();
  const add = (name: string | undefined, token: Token) => {
    if (!name) return;
    const current = index.get(name);
    if (
      !current ||
      (current.tier !== "primitive" && token.tier === "primitive")
    )
      index.set(name, token);
  };
  for (const token of tokens) add(token.generatedName, token);
  for (const token of tokens)
    if (!index.has(token.name)) add(token.name, token);
  return index;
}
