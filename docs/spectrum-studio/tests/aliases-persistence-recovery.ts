// Copyright 2026 Adobe. All rights reserved.
// Second half of tests/aliases-persistence.ts, split so each file fits the 180 s check limit.
import { decodeAuthoringStorage } from "../src/features/edit-session/authoringStorageCodec";
import assert from "node:assert/strict";
import { createStore } from "jotai";

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}
const localStorage = new MemoryStorage();
const events = new EventTarget();
Object.defineProperty(globalThis, "window", {
  value: {
    localStorage,
    sessionStorage: new MemoryStorage(),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  },
  configurable: true,
});
const { initializeAuthoringPersistence } =
  await import("../src/features/edit-session/persistence");
const {
  enterEditModeAtom,
  saveEditAtom,
  authoringSnapshotAtom,
  resetAllAuthoringAtom,
} = await import("../src/features/edit-session/state");
const { aliasesAtom, deleteAliasAtom } =
  await import("../src/features/tokens/aliasState");
const { taxonomyDocumentAtom } = await import("../src/features/taxonomy/state");
const { AUTHORING_STORAGE_KEY } =
  await import("../src/features/edit-session/storage");
const { flushPersistedState, persistenceIssuesAtom } =
  await import("../src/state/persist");

const first = createStore();
let dispose = initializeAuthoringPersistence(first);
first.set(enterEditModeAtom);
const taxonomy = first.get(taxonomyDocumentAtom);
const ref = first.get(authoringSnapshotAtom).typography.metricNames[
  "font-size"
];
first.set(taxonomyDocumentAtom, {
  ...taxonomy,
  terms: taxonomy.terms.map((term) =>
    term.id === ref.termId ? { ...term, value: "Article" } : term,
  ),
});
flushPersistedState();
first.set(saveEditAtom);
const alias = first
  .get(aliasesAtom)
  .tokens.find((token) => token.name === "text-size-100")!;
assert(alias);
first.set(deleteAliasAtom, alias.id);
first.set(saveEditAtom);
dispose();

const confirmed = createStore();
dispose = initializeAuthoringPersistence(confirmed);
assert(
  !confirmed.get(aliasesAtom).tokens.some((token) => token.id === alias.id),
);
confirmed.set(saveEditAtom);
assert(
  !confirmed.get(aliasesAtom).tokens.some((token) => token.id === alias.id),
);
const corrupt = JSON.parse(
  decodeAuthoringStorage(localStorage.getItem(AUTHORING_STORAGE_KEY)!),
);
corrupt.saved.aliases.tokens[0].$ref = crypto.randomUUID();
const corruptedBytes = JSON.stringify(corrupt);
dispose();
localStorage.data.set(AUTHORING_STORAGE_KEY, corruptedBytes);
const invalid = createStore();
dispose = initializeAuthoringPersistence(invalid);
assert(
  invalid
    .get(persistenceIssuesAtom)
    .some((issue) => issue.includes("unavailable canonical target")),
);
assert.equal(localStorage.getItem(AUTHORING_STORAGE_KEY), corruptedBytes);
assert.throws(() => invalid.set(saveEditAtom), /Reset all/);
invalid.set(resetAllAuthoringAtom);
assert.deepEqual(invalid.get(aliasesAtom).tokens, []);
dispose();
Reflect.deleteProperty(globalThis, "window");
console.log(
  "Alias saved deletion, confirmed reload and corrupt-target recovery passed.",
);
