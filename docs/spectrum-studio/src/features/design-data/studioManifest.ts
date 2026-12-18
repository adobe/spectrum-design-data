// Copyright 2026 Adobe. All rights reserved.
import { concreteColor } from "../color-system/data-vis/colors";
import type { ModeSet } from "../modes/model";
import type { TaxonomyCategory } from "../taxonomy/model";
import type { TokenTier } from "../tokens/tier";
import { tokenUuid } from "../tokens/model";
import { canonicalJson } from "./canonicalJson";
import {
  normalizedOpacity,
  type AppOnlyTokenValue,
  type ColorOpacityConcept,
} from "./colorOpacityAssessment";

/**
 * Builds Studio's platform manifest (`platforms/studio/manifest.json`).
 * The manifest is the source of truth for every value Studio holds that
 * differs from design-data, whether a formula generated it or a person typed
 * it. Each entry's reason says which. Near-misses are exported too and listed
 * in the report so reviewers can see them. It covers color and opacity:
 * value overrides on design-data's tokens (by uuid), new tokens for values
 * only Studio has (written to `extensions/tokens/`), and new mode sets
 * (written to `extensions/mode-sets/`). Components and relationships stay
 * out: Studio's are app-authored examples, not divergence to propose.
 */

/** Studio concept ID -> why Studio deliberately differs from design-data. */
export interface IntentionalDivergence {
  schemaVersion: 1;
  concepts: Record<string, { reason: string }>;
}

/** Reverse-DNS key for Studio's labels in a record's `$extensions`. */
export const STUDIO_EXTENSION_KEY = "com.adobe.spectrum-studio";

/**
 * Studio's label on an override: where the value came from, the formula
 * family that made it and, for a hand edit, the value the formula gives.
 * design-data never reads it.
 */
export interface StudioOverrideExtension {
  source: Provenance;
  recipe: string;
  generatedValue?: string | number;
}

export interface ManifestOverride {
  target: string;
  value: string | number;
  reason: string;
  basis: { value: unknown } | { $ref: string };
  $extensions?: { [STUDIO_EXTENSION_KEY]: StudioOverrideExtension };
}

/** A token design-data does not have, for `extensions/tokens/`. */
export interface ManifestToken {
  name: Record<string, string | number | string[]>;
  $schema?: string;
  value?: string | number;
  $ref?: string;
  uuid: string;
  conceptId?: string;
  reason: string;
  $extensions?: {
    [STUDIO_EXTENSION_KEY]: { source: Provenance; recipe: string };
  };
}

/** A mode set design-data does not have, for `extensions/mode-sets/`. */
export interface ManifestModeSet {
  $schema: string;
  specVersion: "1.0.0-draft";
  name: string;
  uuid: string;
  modes: { name: string; uuid: string }[];
  default: string;
  description: string;
  reason: string;
}

/** A name field design-data does not have, for `extensions/fields/`. */
export interface ManifestField {
  $schema: string;
  specVersion: "1.0.0-draft";
  name: string;
  uuid: string;
  description: string;
  kind: "semantic";
  registry: null;
  validation: "none";
  serialization: { position: number };
  scope: null;
  required: false;
  valueType: "string" | "integer" | "array";
  excludeFromLegacyKey?: true;
  allowedTokenTiers?: TokenTier[];
  impliesTokenTier: "none";
  reason: string;
}

/** Records written as files in the manifest's sibling `extensions/` folder. */
export interface StudioManifestExtensions {
  tokens: ManifestToken[];
  modeSets: ManifestModeSet[];
  fields: ManifestField[];
}

/** Studio data that may become new records rather than overrides. */
export interface StudioManifestAdditions {
  /** Studio-only token rows with their resolved value per mode. */
  newTokens?: readonly AppOnlyTokenValue[];
  /** Every token uuid design-data already uses. */
  foundationUuids?: ReadonlySet<string>;
  /** Every token `conceptId` design-data already uses. */
  foundationConceptIds?: ReadonlySet<string>;
  /** design-data's `$schema` for each token `property`. */
  schemaByProperty?: ReadonlyMap<string, string>;
  modeSets?: readonly Pick<
    ModeSet,
    "id" | "key" | "name" | "description" | "defaultModeId" | "modes"
  >[];
  /** design-data's mode sets by name. */
  foundationModeSets?: ReadonlyMap<
    string,
    { modes: readonly string[]; default: string }
  >;
  /** design-data's name fields: name -> serialization position. */
  foundationFields?: ReadonlyMap<string, number>;
  /** Studio's naming categories, in Studio's name order. */
  categories?: readonly Pick<
    TaxonomyCategory,
    "id" | "key" | "name" | "description" | "allowedTokenTiers"
  >[];
}

const TOKEN_TYPE_SCHEMA =
  "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/";
const MODE_SET_SCHEMA =
  "https://opensource.adobe.com/spectrum-design-data/schemas/v0/mode-set.schema.json";

export interface StudioManifest {
  specVersion: "1.0.0-draft";
  platform: "studio";
  foundationVersion: string;
  platformVersion: string;
  overrides: ManifestOverride[];
}

export type WithheldReason =
  | "not-linked"
  | "unassessable"
  /** Studio gives one design-data token different values in different modes. */
  | "mode-split"
  /** Two Studio-only rows would add the same token name. */
  | "duplicate-name"
  /** A Studio-only alias whose target design-data and the export both lack. */
  | "alias-target-missing"
  /** A mode set design-data has, which Studio declares differently. */
  | "mode-set-differs";

export interface WithheldRow {
  conceptId?: string;
  label: string;
  context: Record<string, string>;
  reason: WithheldReason;
  verdict: string;
}

export type OverrideSource = "generated" | "manual" | "intentional";

/**
 * Where a Studio value comes from: a formula as generated, a person's edit
 * on top of a formula value, or a person's value with no formula behind it.
 */
export type Provenance = "formula" | "manual-override" | "manual";

export function classifyProvenance(
  hasFormula: boolean,
  handEdited: boolean,
): Provenance {
  if (!hasFormula) return "manual";
  return handEdited ? "manual-override" : "formula";
}

export interface StudioManifestReport {
  manifest: StudioManifest;
  extensions: StudioManifestExtensions;
  /** Differing rows that cannot be written as an override yet. */
  withheld: WithheldRow[];
  /** Exported overrides by where the value came from. */
  exported: Record<OverrideSource, number>;
  /** Every Studio color and opacity row (exported or not) by provenance. */
  provenance: Record<Provenance, number>;
  /** Exported overrides within design-data's tolerance (target IDs). */
  nearMisses: string[];
  /** Intentional concepts that matched no exportable row. */
  unusedIntentional: string[];
}

export const STUDIO_PLATFORM_VERSION = "Spectrum Studio export";

const handEdited = (row: ColorOpacityConcept["rows"][number]) =>
  row.app?.overrides?.generatedValue !== undefined;

const channel = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255);

/** Writes a color the way design-data does: `rgb(r, g, b)` or `rgba(r, g, b, a)`. */
export function designDataColor(value: string): string {
  const color = concreteColor(value).to("srgb");
  const [r, g, b] = color.coords.map((coord) => channel(Number(coord)));
  const alpha = Math.round(Number(color.alpha) * 1000) / 1000;
  return alpha >= 1
    ? `rgb(${r}, ${g}, ${b})`
    : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function exportValue(
  type: ColorOpacityConcept["type"],
  value: unknown,
  basis: unknown,
): string | number | undefined {
  if (type === "color")
    return typeof value === "string" ? designDataColor(value) : undefined;
  if (type === "opacity") return designDataOpacity(value);
  if (typeof value === "number") return value;
  if (typeof value === "string" && typeof basis === "number") {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }
  return typeof value === "string" ? value : undefined;
}

/**
 * Writes an opacity the way design-data does: a string such as "0.4".
 * Studio computes with numbers; `normalizedOpacity` is the matching reader.
 */
export function designDataOpacity(value: unknown): string | undefined {
  const number = normalizedOpacity(value);
  return number === undefined ? undefined : String(number);
}

const sameValue = (
  type: ColorOpacityConcept["type"],
  value: string | number,
  basis: unknown,
) => {
  if (type === "opacity") return value === designDataOpacity(basis);
  if (type !== "color" || typeof basis !== "string") return value === basis;
  try {
    return value === designDataColor(basis);
  } catch {
    return false;
  }
};

export function buildStudioManifest(
  concepts: readonly ColorOpacityConcept[],
  intentional: IntentionalDivergence,
  foundationVersion: string,
  additions: StudioManifestAdditions = {},
): StudioManifestReport {
  const candidates: {
    entry: ManifestOverride;
    source: OverrideSource;
    nearMiss: boolean;
    hold: (reason: WithheldReason) => void;
  }[] = [];
  const withheld: WithheldRow[] = [];
  const used = new Set<string>();
  const provenance: Record<Provenance, number> = {
    formula: 0,
    "manual-override": 0,
    manual: 0,
  };
  // Values of rows that already match design-data, by target. They still
  // count when deciding whether one token would need different values.
  const matching = new Map<string, Set<string | number>>();
  for (const concept of concepts)
    for (const row of concept.rows) {
      // Color and opacity rows all come from Studio's color formulas.
      if (row.app) provenance[classifyProvenance(true, handEdited(row))] += 1;
      if (row.verdict === "pass") {
        const target = row.app && row.reference.identity;
        if (target) {
          const basis =
            row.reference.reference === undefined
              ? row.reference.value
              : row.referenceValue;
          try {
            const value = exportValue(concept.type, row.appValue, basis);
            if (value !== undefined)
              matching.set(
                target,
                (matching.get(target) ?? new Set()).add(value),
              );
          } catch {
            // An unreadable passing value cannot split a token.
          }
        }
        continue;
      }
      const conceptId = row.app?.conceptId;
      const edited = handEdited(row);
      const intent = conceptId ? intentional.concepts[conceptId] : undefined;
      const hold = (reason: WithheldReason) =>
        withheld.push({
          ...(conceptId ? { conceptId } : {}),
          label: concept.label,
          context: row.context,
          reason,
          verdict: row.verdict,
        });
      if (!row.app) continue;
      if (conceptId && intent) used.add(conceptId);
      // Rows paired by name override design-data's token even when Studio
      // keeps its own ID for it.
      const target = row.reference.identity;
      if (!target) {
        hold("not-linked");
        continue;
      }
      const alias = row.reference.reference;
      const basis =
        alias === undefined ? row.reference.value : row.referenceValue;
      let value: string | number | undefined;
      try {
        value = exportValue(concept.type, row.appValue, basis);
      } catch {
        value = undefined;
      }
      if (value === undefined) {
        hold("unassessable");
        continue;
      }
      if (sameValue(concept.type, value, basis)) continue;
      const source: OverrideSource = edited
        ? "manual"
        : intent
          ? "intentional"
          : "generated";
      let generatedValue: string | number | undefined;
      if (edited)
        try {
          generatedValue = exportValue(
            concept.type,
            row.app.overrides?.generatedValue,
            basis,
          );
        } catch {
          generatedValue = undefined;
        }
      const label: StudioOverrideExtension = {
        // Color and opacity rows all come from Studio's color formulas.
        source: classifyProvenance(true, edited),
        recipe: concept.family ?? concept.label,
        ...(generatedValue !== undefined ? { generatedValue } : {}),
      };
      const reason =
        source === "manual"
          ? `Edited by hand in Spectrum Studio (${concept.label}).`
          : source === "intentional"
            ? intent!.reason
            : `Generated by a Spectrum Studio formula (${concept.family ?? concept.label}).`;
      candidates.push({
        entry: {
          target,
          value,
          reason:
            alias === undefined
              ? reason
              : `${reason} Studio gives a value where design-data has an alias.`,
          basis: alias === undefined ? { value: basis } : { $ref: alias },
          $extensions: { [STUDIO_EXTENSION_KEY]: label },
        },
        source,
        nearMiss: row.verdict === "acceptable",
        hold,
      });
    }
  // One design-data token takes one value. Studio rows that give it
  // different values in different modes are held back together.
  const byTarget = new Map<string, typeof candidates>();
  for (const candidate of candidates)
    byTarget.set(candidate.entry.target, [
      ...(byTarget.get(candidate.entry.target) ?? []),
      candidate,
    ]);
  const overrides: ManifestOverride[] = [];
  const nearMisses: string[] = [];
  const exported: Record<OverrideSource, number> = {
    generated: 0,
    manual: 0,
    intentional: 0,
  };
  for (const [target, group] of byTarget) {
    const values = new Set<string | number>(
      group.map((item) => item.entry.value),
    );
    for (const value of matching.get(target) ?? []) values.add(value);
    if (values.size > 1) {
      for (const item of group) item.hold("mode-split");
      continue;
    }
    const chosen =
      group.find((item) => item.source === "manual") ??
      group.find((item) => item.source === "intentional") ??
      group[0];
    overrides.push(chosen.entry);
    exported[chosen.source] += 1;
    if (group.every((item) => item.nearMiss)) nearMisses.push(target);
  }
  const tokens = newTokens(
    additions,
    intentional,
    used,
    withheld,
    linkedIds(concepts),
  );
  const modeSets = newModeSets(additions, withheld);
  const fields = newFields(additions, tokens);
  normalizeIntegerNames(tokens, fields);
  const byText = (a: string, b: string) => a.localeCompare(b, "en");
  return {
    manifest: {
      specVersion: "1.0.0-draft",
      platform: "studio",
      foundationVersion,
      platformVersion: STUDIO_PLATFORM_VERSION,
      overrides: overrides.sort((a, b) => byText(a.target, b.target)),
    },
    extensions: { tokens, modeSets, fields },
    withheld: withheld.sort(
      (a, b) =>
        byText(a.label, b.label) ||
        byText(JSON.stringify(a.context), JSON.stringify(b.context)) ||
        byText(a.reason, b.reason),
    ),
    exported,
    provenance,
    nearMisses: nearMisses.sort(byText),
    unusedIntentional: Object.keys(intentional.concepts)
      .filter((id) => !used.has(id))
      .sort(byText),
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A Studio-only value written the way design-data writes that type. */
export function newTokenValue(
  item: Pick<AppOnlyTokenValue, "type" | "value" | "record">,
): string | number | undefined {
  const { type, value } = item;
  if (type === "color")
    return typeof value === "string" ? designDataColor(value) : undefined;
  if (type === "opacity") return designDataOpacity(value);
  if (typeof value === "number")
    return item.record.unit ? `${value}${item.record.unit}` : value;
  return typeof value === "string" ? value : undefined;
}

type NameValue = string | number | string[];

/** Studio row and concept IDs mapped to the design-data IDs they pair with. */
function linkedIds(concepts: readonly ColorOpacityConcept[]) {
  const linked = new Map<string, string>();
  for (const concept of concepts)
    for (const row of concept.rows) {
      const { app, reference } = row;
      if (!app) continue;
      if (app.identity && reference.identity)
        linked.set(app.identity, reference.identity);
      if (app.conceptId && reference.conceptId)
        linked.set(app.conceptId, reference.conceptId);
    }
  return linked;
}

/** A row's own name: its structured name plus the modes it declares. */
function ownName(record: AppOnlyTokenValue["record"]) {
  const name: Record<string, NameValue> = {};
  for (const [key, value] of [
    ...Object.entries(record.structuredName ?? {}),
    ...Object.entries(record.context ?? {}),
  ])
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      (Array.isArray(value) &&
        value.length &&
        value.every((entry) => typeof entry === "string"))
    )
      name[key] = value as NameValue;
  return name;
}

function newTokens(
  additions: StudioManifestAdditions,
  intentional: IntentionalDivergence,
  used: Set<string>,
  withheld: WithheldRow[],
  linked: ReadonlyMap<string, string>,
): ManifestToken[] {
  const foundation = additions.foundationUuids ?? new Set<string>();
  const foundationConcepts = additions.foundationConceptIds ?? new Set();
  const hold = (item: AppOnlyTokenValue, reason: WithheldReason) =>
    withheld.push({
      ...(item.record.conceptId ? { conceptId: item.record.conceptId } : {}),
      label: item.record.name,
      context: item.context,
      reason,
      verdict: "studio-only",
    });
  // One token per Studio row, in the row's own modes. The assessment
  // resolves a row in every mode it reaches through aliases; those are
  // derived values, not separate records.
  // Every Studio-only token the manifest can hold is exported. A concept
  // listed in the intentional-divergence file supplies its own reason.
  const rows = new Map<string, AppOnlyTokenValue[]>();
  for (const item of additions.newTokens ?? []) {
    const { id } = item.record;
    rows.set(id, [...(rows.get(id) ?? []), item]);
  }
  const records = [...rows.values()].map((items) => items[0].record);
  // Studio's own ID is kept when it is a uuid design-data does not use, so
  // Studio aliases to it still resolve. Otherwise a stable one is derived.
  const exportedUuid = (record: AppOnlyTokenValue["record"]) =>
    record.identity &&
    UUID_PATTERN.test(record.identity) &&
    !foundation.has(record.identity)
      ? record.identity
      : tokenUuid(`studio-manifest:${record.identity ?? record.id}`);
  const newIdentities = new Map(
    records.flatMap((record) =>
      record.identity ? [[record.identity, exportedUuid(record)] as const] : [],
    ),
  );
  const newConcepts = new Set(
    records.flatMap((record) => (record.conceptId ? [record.conceptId] : [])),
  );
  const named = [...rows.values()].flatMap((items) => {
    const item = items[0];
    const { record } = item;
    const name = ownName(record);
    if (!("property" in name)) {
      hold(item, "unassessable");
      return [];
    }
    let content: { value: string | number } | { $ref: string } | undefined;
    if (record.reference) {
      const ref = record.reference;
      const target =
        foundation.has(ref) || foundationConcepts.has(ref)
          ? ref
          : (linked.get(ref) ??
            newIdentities.get(ref) ??
            (newConcepts.has(ref) ? ref : undefined));
      if (!target) {
        hold(item, "alias-target-missing");
        return [];
      }
      content = { $ref: target };
    } else {
      const values = new Set<string | number | undefined>(
        items.map((entry) => {
          try {
            return entry.issue ? undefined : newTokenValue(entry);
          } catch {
            return undefined;
          }
        }),
      );
      const [value] = values;
      if (values.size !== 1 || value === undefined) {
        hold(item, values.size > 1 ? "mode-split" : "unassessable");
        return [];
      }
      content = { value };
    }
    return [{ item, content, name, key: canonicalJson(name) }];
  });
  const sameName = new Map<string, typeof named>();
  for (const entry of named)
    sameName.set(entry.key, [...(sameName.get(entry.key) ?? []), entry]);
  const kept = [...sameName.values()].flatMap((group) => {
    if (new Set(group.map((entry) => canonicalJson(entry.content))).size === 1)
      return [group[0]];
    for (const entry of group) hold(entry.item, "duplicate-name");
    return [];
  });
  // Hold aliases whose new target was itself held back, until none remain.
  const exportedRefs = new Set([...newIdentities.values(), ...newConcepts]);
  let remaining = kept;
  for (;;) {
    const present = new Set(
      remaining.flatMap(({ item }) => [
        exportedUuid(item.record),
        ...(item.record.conceptId ? [item.record.conceptId] : []),
      ]),
    );
    const dangling = remaining.filter(
      ({ content }) =>
        "$ref" in content &&
        exportedRefs.has(content.$ref) &&
        !present.has(content.$ref),
    );
    if (!dangling.length) break;
    for (const entry of dangling) hold(entry.item, "alias-target-missing");
    remaining = remaining.filter((entry) => !dangling.includes(entry));
  }
  const tokens = remaining
    .map(({ item, content, name }) => {
      const { record } = item;
      const uuid = exportedUuid(record);
      const schema =
        "$ref" in content
          ? `${TOKEN_TYPE_SCHEMA}alias.json`
          : (additions.schemaByProperty?.get(String(name.property)) ??
            (record.schema?.startsWith(TOKEN_TYPE_SCHEMA)
              ? record.schema
              : item.type === "color" || item.type === "opacity"
                ? `${TOKEN_TYPE_SCHEMA}${item.type}.json`
                : undefined));
      const source = classifyProvenance(
        record.classification === "generated",
        record.overrides?.generatedValue !== undefined,
      );
      const intent = record.conceptId
        ? intentional.concepts[record.conceptId]
        : undefined;
      if (intent) used.add(record.conceptId!);
      const recipe = String(name.property);
      // A Studio mode of a token design-data has joins that token's concept.
      const conceptId = record.conceptId
        ? (linked.get(record.conceptId) ?? record.conceptId)
        : undefined;
      const token: ManifestToken = {
        name,
        ...(schema ? { $schema: schema } : {}),
        ...content,
        uuid,
        ...(conceptId ? { conceptId } : {}),
        reason:
          intent?.reason ??
          (source === "formula"
            ? `Generated by a Spectrum Studio formula (${recipe}). design-data has no matching token.`
            : `Authored in Spectrum Studio. design-data has no matching token.`),
        $extensions: { [STUDIO_EXTENSION_KEY]: { source, recipe } },
      };
      return token;
    })
    .sort((a, b) => a.uuid.localeCompare(b.uuid, "en"));
  return tokens;
}

function newModeSets(
  additions: StudioManifestAdditions,
  withheld: WithheldRow[],
): ManifestModeSet[] {
  const foundation = additions.foundationModeSets ?? new Map();
  return (additions.modeSets ?? [])
    .flatMap((set) => {
      const modes = set.modes.map((mode) => mode.key);
      const defaultMode = set.modes.find(
        (mode) => mode.id === set.defaultModeId,
      )?.key;
      const existing = foundation.get(set.key);
      if (existing) {
        // Changing design-data's own mode sets needs mode-set ops, which
        // Studio does not write yet; a difference is listed instead.
        if (
          canonicalJson([...existing.modes].sort()) !==
            canonicalJson([...modes].sort()) ||
          existing.default !== defaultMode
        )
          withheld.push({
            label: set.key,
            context: {},
            reason: "mode-set-differs",
            verdict: "differs",
          });
        return [];
      }
      if (!defaultMode || !modes.length) return [];
      const modeSet: ManifestModeSet = {
        $schema: MODE_SET_SCHEMA,
        specVersion: "1.0.0-draft",
        name: set.key,
        uuid: tokenUuid(`studio-mode-set:${set.id}`),
        modes: set.modes.map((mode) => ({
          name: mode.key,
          uuid: tokenUuid(`studio-mode:${mode.id}`),
        })),
        default: defaultMode,
        description: set.description.trim() || set.name,
        reason: `Spectrum Studio authors the ${set.name} mode set; design-data has none.`,
      };
      return [modeSet];
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

const FIELD_SCHEMA =
  "https://opensource.adobe.com/spectrum-design-data/schemas/v0/field.schema.json";

/**
 * Declares each Studio naming category that new tokens use in their names
 * and design-data has no field for. Positions take the first free slots, in
 * Studio's category order, so they never collide with a foundation field.
 */
function newFields(
  additions: StudioManifestAdditions,
  tokens: readonly ManifestToken[],
): ManifestField[] {
  const foundation = additions.foundationFields ?? new Map<string, number>();
  const used = new Set(tokens.flatMap((token) => Object.keys(token.name)));
  const taken = new Set(foundation.values());
  let position = 0;
  const nextPosition = () => {
    while (taken.has(position)) position += 1;
    taken.add(position);
    return position;
  };
  return (additions.categories ?? []).flatMap((category) => {
    if (foundation.has(category.key) || !used.has(category.key)) return [];
    const valueType = fieldValueType(tokens, category.key);
    const field: ManifestField = {
      $schema: FIELD_SCHEMA,
      specVersion: "1.0.0-draft",
      name: category.key,
      uuid: category.id,
      description: category.description.trim() || category.name,
      kind: "semantic",
      registry: null,
      validation: "none",
      serialization: { position: nextPosition() },
      scope: null,
      required: false,
      valueType,
      ...(valueType === "string"
        ? {}
        : { excludeFromLegacyKey: true as const }),
      ...(category.allowedTokenTiers?.length
        ? { allowedTokenTiers: [...category.allowedTokenTiers] }
        : {}),
      impliesTokenTier: "none",
      reason: `Spectrum Studio names tokens with its ${category.name} category; design-data has no matching field.`,
    };
    return [field];
  });
}

/**
 * The value type tokens actually write for a name key. Whole-number text
 * ("1") counts as an integer and is written as a number.
 */
function fieldValueType(
  tokens: readonly ManifestToken[],
  key: string,
): ManifestField["valueType"] {
  const values = tokens
    .map((token) => (token.name as Record<string, unknown>)[key])
    .filter((value) => value !== undefined);
  if (values.length && values.every(Array.isArray)) return "array";
  if (values.length && values.every(isIntegerLike)) return "integer";
  return "string";
}

const isIntegerLike = (value: unknown) =>
  Number.isInteger(value) ||
  (typeof value === "string" && /^-?\d+$/.test(value));

/** Writes integer field values as numbers, whatever form the row stored. */
function normalizeIntegerNames(
  tokens: readonly ManifestToken[],
  fields: readonly ManifestField[],
): void {
  const integers = fields
    .filter((field) => field.valueType === "integer")
    .map((field) => field.name);
  for (const token of tokens) {
    const name = token.name as Record<string, unknown>;
    for (const key of integers) {
      if (typeof name[key] === "string") name[key] = Number(name[key]);
    }
  }
}

const kebab = (value: string) =>
  value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** Paths under `extensions/` and the file text of every new record. */
export function extensionFiles(
  extensions: StudioManifestExtensions,
): Record<string, string> {
  const files: Record<string, string> = {};
  if (extensions.tokens.length)
    files["tokens/studio.tokens.json"] =
      `${JSON.stringify(extensions.tokens, null, 2)}\n`;
  for (const set of extensions.modeSets)
    files[`mode-sets/${kebab(set.name)}.json`] =
      `${JSON.stringify(set, null, 2)}\n`;
  for (const field of extensions.fields)
    files[`fields/${kebab(field.name)}.json`] =
      `${JSON.stringify(field, null, 2)}\n`;
  return files;
}

export function parseIntentionalDivergence(
  value: unknown,
): IntentionalDivergence {
  const record = value as Partial<IntentionalDivergence> | null;
  if (
    !record ||
    record.schemaVersion !== 1 ||
    typeof record.concepts !== "object" ||
    record.concepts === null
  )
    throw new Error(
      "Intentional divergence must be { schemaVersion: 1, concepts: {} }.",
    );
  for (const [id, entry] of Object.entries(record.concepts))
    if (typeof entry?.reason !== "string" || !entry.reason.trim())
      throw new Error(`Intentional divergence ${id} needs a reason.`);
  return record as IntentionalDivergence;
}

/** Stable JSON text, so exporting twice gives identical bytes. */
export function manifestText(manifest: StudioManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * Reads `design-data validate-manifest --format json` output. Errors make the
 * manifest invalid; warnings and notes are reported but do not fail it.
 */
export function readManifestValidation(output: string): {
  valid: boolean;
  errors: string[];
  warnings: string[];
  infos: string[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    return {
      valid: false,
      errors: [`Unreadable validate-manifest output: ${output.trim()}`],
      warnings: [],
      infos: [],
    };
  }
  const record =
    parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  const strings = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  const valid = record.valid === true;
  return {
    valid,
    errors:
      typeof record.error === "string"
        ? record.error.split("\n").filter(Boolean)
        : valid
          ? []
          : ["validate-manifest reported the manifest as invalid."],
    warnings: [
      ...(typeof record.warning === "string" ? [record.warning] : []),
      ...strings(record.warnings),
    ],
    infos: strings(record.infos),
  };
}
