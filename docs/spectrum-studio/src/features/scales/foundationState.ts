// Copyright 2026 Adobe. All rights reserved.
import { atom, type Getter } from "jotai";
import { persistedAtom } from "../../state/persist";
import { rulesAtom } from "../logic/library";
import { scaleTypesAtom } from "../logic/scaleTypeLibrary";
import type { ModeParameterValues } from "../modes/parameterResolution";
import {
  dimensionScaleSlug,
  explainDimensionScale,
  generateDimensionScale,
  isDimensionDocument,
  type DimensionDocument,
  type DimensionScale,
} from "./foundation";
import {
  clampScaleRange,
  isScaleStepNames,
  scaleStepNameFor,
} from "./stepNames";
import {
  taxonomyContributionsEnabledAtom,
  withTaxonomyContributions,
  type RelatedAuthoringUpdates,
} from "../taxonomy/contributions";
import {
  taxonomyDimensionSourceId,
  type TaxonomyDocument,
} from "../taxonomy/model";
import {
  dimensionNameReference,
  reconcileDimensionSourceNames,
  resolveDimensionSourceNames,
  uniqueDimensionClassification,
} from "../taxonomy/naming";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import { governedFoundationContext } from "../taxonomy/foundationGovernance";
import { projectClassification } from "../taxonomy/model";
import { structuresDocumentAtom } from "../structures/documentState";
import { assertStructureReferences } from "../structures/model";
import { dimensionReferenceIds } from "../tokens/primitiveIdentity";
import {
  deferPersistedNumeric,
  numericProposalCaptureActive,
} from "../edit-session/numericProposal";

export type DimensionScalePatch = Partial<
  Pick<
    DimensionScale,
    | "name"
    | "scaleTypeId"
    | "base"
    | "below"
    | "above"
    | "startStep"
    | "stepNames"
    | "parameters"
    | "bindings"
    | "roundingRuleId"
    | "hideFromPublishing"
    | "componentSizeScaling"
  >
>;

export interface DimensionFoundationOptions<Version extends number> {
  /** Persistence key, such as `foundations/spacing`. */
  key: string;
  schemaVersion: Version;
  defaults: DimensionDocument<Version>;
  /** First part of every token name, such as `spacing`. */
  tokenPrefix: string;
  /** Prefix for ids of scales added by the user. */
  customIdPrefix: string;
  /**
   * Reads the active mode parameter values. Passed in by each foundation so
   * this shared module does not import mode state, which loads presets and
   * the dimension foundations themselves.
   */
  modeValues: (get: Getter) => ModeParameterValues;
  /** Upgrades documents saved under an older schema version. */
  migrate?: (
    data: unknown,
    fromVersion: number,
  ) => DimensionDocument<Version> | null;
  related?: (
    get: Getter,
    previous: DimensionDocument<Version>,
    next: DimensionDocument<Version>,
    taxonomy: TaxonomyDocument,
  ) => RelatedAuthoringUpdates | undefined;
}

/** Names must be unique by token slug, since the slug is part of every token name. */
export function isDimensionScaleNameTaken(
  document: DimensionDocument,
  name: string,
  exceptId?: string,
) {
  const slug = dimensionScaleSlug(name);
  return document.scales.some(
    (scale) => scale.id !== exceptId && dimensionScaleSlug(scale.name) === slug,
  );
}

/** State for a foundation made of dimension scales; spacing and size are two instances. */
export function createDimensionFoundationState<Version extends number>(
  options: DimensionFoundationOptions<Version>,
) {
  const { key, schemaVersion, defaults, tokenPrefix, customIdPrefix, migrate } =
    options;
  const scope =
    tokenPrefix === "spacing"
      ? "spacing"
      : tokenPrefix === "size"
        ? "size"
        : tokenPrefix === "radius"
          ? "radius"
          : undefined;
  if (!scope)
    throw new Error(`Unsupported dimension taxonomy scope ${tokenPrefix}.`);

  const storedDocumentAtom = persistedAtom<DimensionDocument<Version>>({
    key,
    schemaVersion,
    initialize: () => structuredClone(defaults),
    validate: (value): value is DimensionDocument<Version> =>
      isDimensionDocument(value, schemaVersion),
    migrate,
  });
  const namedDocumentAtom = withTaxonomyContributions(
    storedDocumentAtom,
    (document) =>
      document.scales.flatMap((scale) =>
        Array.from({ length: scale.below + scale.above + 1 }, (_, index) => ({
          sourceId: taxonomyDimensionSourceId(scope, scale.id),
          field: "scaleIndex",
          value: scaleStepNameFor(
            index - scale.below,
            scale.below,
            scale.stepNames,
          ),
        })),
      ),
    (value): value is DimensionDocument<Version> =>
      isDimensionDocument(value, schemaVersion),
    key,
    {
      resolve: (document, taxonomy) =>
        resolveDimensionSourceNames(document, taxonomy, scope),
      reconcile: (taxonomy, previous, next) =>
        reconcileDimensionSourceNames(taxonomy, previous, next, scope),
      related: options.related,
    },
  );
  const documentAtom = atom(
    (get) => get(namedDocumentAtom),
    (
      get,
      set,
      update:
        | DimensionDocument<Version>
        | ((
            previous: DimensionDocument<Version>,
          ) => DimensionDocument<Version>),
    ) => {
      const next =
        typeof update === "function" ? update(get(namedDocumentAtom)) : update;
      if (numericProposalCaptureActive()) {
        if (!isDimensionDocument(next, schemaVersion))
          throw new Error(`${key}: invalid data cannot be applied.`);
        if (deferPersistedNumeric(key, get(namedDocumentAtom), next)) return;
      }
      if (get(taxonomyContributionsEnabledAtom))
        assertStructureReferences(
          get(structuresDocumentAtom),
          new Map(
            [...dimensionReferenceIds(scope, next)].map((id) => [id, scope]),
          ),
          scope,
        );
      set(namedDocumentAtom, next);
    },
  );

  const rulesFor = (get: Getter, document: DimensionDocument<Version>) =>
    document.pendingRules
      ? [...get(rulesAtom), ...document.pendingRules]
      : get(rulesAtom);

  const generatedAtom = atom((get) => {
    const document = get(documentAtom);
    const rules = rulesFor(get, document);
    const scaleTypes = get(scaleTypesAtom);
    const modeValues = options.modeValues(get);
    const taxonomy = get(taxonomyDocumentAtom);
    return document.scales.map((scale) => ({
      scale,
      values: generateDimensionScale(
        tokenPrefix,
        scale,
        rules,
        scaleTypes,
        modeValues,
      ).map((token) => {
        if (!scale.nameRef)
          throw new Error(`Source ${scale.id} has no registered name.`);
        const context = governedFoundationContext(
          taxonomy,
          scope,
          scale.nameRef,
          taxonomyDimensionSourceId(scope, scale.id),
          token.step,
        );
        const projection = projectClassification(
          taxonomy,
          context.governed!,
          scope,
        );
        if (projection.issues.length)
          throw new Error(projection.issues.join(" "));
        return { ...token, name: projection.name };
      }),
    }));
  });

  /** How each scale's values are made, keyed by scale id, for the View mode pages. */
  const explainedAtom = atom((get) => {
    const document = get(documentAtom);
    const rules = rulesFor(get, document);
    const scaleTypes = get(scaleTypesAtom);
    const modeValues = options.modeValues(get);
    return new Map(
      document.scales.map((scale) => [
        scale.id,
        explainDimensionScale(
          tokenPrefix,
          scale,
          rules,
          scaleTypes,
          modeValues,
        ),
      ]),
    );
  });

  function nextScaleName(document: DimensionDocument) {
    let index = document.scales.length + 1;
    while (isDimensionScaleNameTaken(document, `Scale ${index}`)) index++;
    return `Scale ${index}`;
  }

  const addScaleAtom = atom(null, (get, set) => {
    const document = get(documentAtom);
    const unique = uniqueDimensionClassification(
      get(taxonomyDocumentAtom),
      document,
      scope,
    );
    const { stepNames, ...seed } = structuredClone(defaults.scales[0]);
    void stepNames;
    const scale: DimensionScale = {
      ...seed,
      id: `${customIdPrefix}-${crypto.randomUUID()}`,
      name: nextScaleName(document),
      nameRef: dimensionNameReference(
        unique.taxonomy,
        unique.classification,
        scope,
      ),
    };
    if (unique.taxonomy !== get(taxonomyDocumentAtom))
      set(taxonomyDocumentAtom, unique.taxonomy);
    set(documentAtom, { ...document, scales: [scale, ...document.scales] });
    return scale.id;
  });

  const updateScaleAtom = atom(
    null,
    (get, set, { id, patch }: { id: string; patch: DimensionScalePatch }) => {
      const document = get(documentAtom);
      if (
        patch.name !== undefined &&
        (!patch.name.trim() ||
          isDimensionScaleNameTaken(document, patch.name, id))
      )
        return false;
      const current = document.scales.find((scale) => scale.id === id);
      if (!current) return false;
      const clean: DimensionScalePatch = { ...patch };
      if (clean.name !== undefined) clean.name = clean.name.trim();
      if (clean.below !== undefined || clean.above !== undefined) {
        const range = clampScaleRange(
          clean.below ?? current.below,
          clean.above ?? current.above,
        );
        if (clean.below !== undefined) clean.below = range.below;
        if (clean.above !== undefined) clean.above = range.above;
      }
      // Parameters, bindings and the base override belong to one formula, so a new formula starts from its own values.
      const changesType =
        clean.scaleTypeId !== undefined &&
        clean.scaleTypeId !== current.scaleTypeId;
      const merged = { ...current, ...clean };
      if (merged.stepNames && !Object.keys(merged.stepNames).length)
        clean.stepNames = undefined;
      else if (
        merged.stepNames &&
        !isScaleStepNames(merged.stepNames, merged.below, merged.above)
      ) {
        // A count change that no longer fits the custom numbers falls back to automatic numbers; invalid custom numbers themselves are refused.
        if ("stepNames" in patch) return false;
        clean.stepNames = undefined;
      }
      set(documentAtom, {
        ...document,
        scales: document.scales.map((scale) => {
          if (scale.id !== id) return scale;
          const next = { ...scale, ...clean };
          if (clean.bindings && Object.keys(clean.bindings).length === 0)
            delete next.bindings;
          if (next.stepNames === undefined) delete next.stepNames;
          if (!changesType) return next;
          const { bindings, base, ...rest } = next;
          void bindings;
          void base;
          return {
            ...rest,
            ...(clean.base !== undefined && { base: clean.base }),
            parameters: clean.parameters ?? {},
          };
        }),
      });
      return true;
    },
  );

  const removeScaleAtom = atom(null, (get, set, id: string) => {
    const document = get(documentAtom);
    if (document.scales.length <= 1) return;
    set(documentAtom, {
      ...document,
      scales: document.scales.filter((scale) => scale.id !== id),
    });
  });

  const restoreScaleAtom = atom(
    null,
    (get, set, { scale, index }: { scale: DimensionScale; index: number }) => {
      const document = get(documentAtom);
      if (document.scales.some((candidate) => candidate.id === scale.id))
        return;
      const scales = [...document.scales];
      scales.splice(Math.min(index, scales.length), 0, scale);
      set(documentAtom, { ...document, scales });
    },
  );

  return {
    documentAtom,
    generatedAtom,
    explainedAtom,
    addScaleAtom,
    updateScaleAtom,
    removeScaleAtom,
    restoreScaleAtom,
  };
}

export type DimensionFoundationState = ReturnType<
  typeof createDimensionFoundationState
>;
