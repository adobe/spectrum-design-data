// Copyright 2026 Adobe. All rights reserved.
import { atom, type Getter, type Setter } from "jotai";
import { selectAtom } from "jotai/utils";
import { persistedAtom } from "../../state/persist";
import { editModeAtom } from "../../state/view/editMode";
import { authoringSourceSnapshotAtom } from "../edit-session/state";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import {
  registerTerm,
  taxonomyValueKey,
  type TaxonomyDocument,
} from "../taxonomy/model";
import { ORDERED_CATEGORY_IDS } from "../taxonomy/orderedVocabulary";
import { withValidatedAuthoringUpdates } from "../../state/authoringGuards";
import { styleContexts } from "./artifacts";
import { completeAliasSource } from "../tokens/aliasTargets";
import { synchronizeStylePublications } from "./generation";
import {
  buildStyleArtifacts,
  mergeStyleArtifacts,
  type StyleContext,
} from "./generation";
import { registerStyleName, releaseStyleName } from "./vocabulary";
import {
  EMPTY_STYLES,
  isStylesDocument,
  type ComposedStyle,
  type StyleAppearance,
  type StyleColorRole,
  type StyleKind,
  type StyleRecipe,
  type StyleRuleApplication,
  type StylesDocument,
} from "./model";
import {
  applyStyleAppearanceEdit,
  defaultStyleRecipe,
  type StylePropertiesEditor,
} from "./variants";
import { designSystemDefaults } from "../../data/defaults";
import { browserModeContextAtom } from "../tokens/browserState";
import { canonicalTokenModeKey } from "../tokens/browserModel";
import { structureTextStyleIssues } from "./textAppearance";
import type { SpectrumIconName } from "../icons/spectrumIconNames.generated";
import { deferNumericBatch } from "../edit-session/numericProposal";
import { previewOverridesAtom } from "../modes/previewState";

export const stylesDocumentAtom = persistedAtom<StylesDocument>({
  key: "design/styles",
  schemaVersion: 1,
  initialize: () =>
    structuredClone(designSystemDefaults.system.styles ?? EMPTY_STYLES),
  validate: isStylesDocument,
});
const selectedStyleAtom = atom<string | null>(null);
export const styleSampleTextAtom = atom("Ag");
export const styleSampleIconsAtom = atom<Record<string, SpectrumIconName>>({});
export const selectedStyleIdAtom = atom(
  (get) => get(selectedStyleAtom),
  (get, set, id: string | null) => {
    if (get(selectedStyleAtom) !== id) {
      set(selectedStyleAtom, id);
      set(stylePreviewAtom, {
        options: {},
        display: get(stylePreviewAtom).display,
      });
    }
  },
);
export const stylePreviewAtom = atom<{
  options: Record<string, string>;
  activePropertyId?: string | null;
  familyId?: string;
  outputId?: string;
  scaleIndex?: number;
  display: "tokens" | "values";
}>({
  options: {},
  display: "tokens",
});
const styleContextInputAtom = atom((get) => ({
  ...completeAliasSource(get(authoringSourceSnapshotAtom)),
  styles: undefined,
}));
const styleFoundationSourceAtom = selectAtom(
  styleContextInputAtom,
  (source) => source,
  (left, right) =>
    Object.keys(left).every(
      (key) =>
        left[key as keyof typeof left] === right[key as keyof typeof right],
    ),
);
export const styleContextsStateAtom = atom((get) => {
  try {
    return {
      contexts: styleContexts(get(styleFoundationSourceAtom)),
      error: "",
    };
  } catch (failure) {
    return {
      contexts: [],
      error: failure instanceof Error ? failure.message : String(failure),
    };
  }
});
function currentStyleContexts(get: Getter) {
  const state = get(styleContextsStateAtom);
  if (state.error) throw new Error(state.error);
  return state.contexts;
}
const styleDisplayContextsAtom = atom((get) => {
  const source = get(styleFoundationSourceAtom);
  const modeKey = get(browserModeContextAtom).key;
  const defaults = Object.fromEntries(
    source.modeSets
      .filter((axis) => axis.modes.length)
      .map((axis) => [axis.id, axis.defaultModeId]),
  );
  const current = Object.fromEntries(JSON.parse(modeKey) as [string, string][]);
  return styleContexts(
    source,
    canonicalTokenModeKey(defaults) === modeKey
      ? [current]
      : [current, defaults],
    get(previewOverridesAtom),
  );
});
const styleCurrentContextsAtom = atom((get) => {
  const modeKey = get(browserModeContextAtom).key;
  return get(styleDisplayContextsAtom).filter(
    (context) => canonicalTokenModeKey(context.selection) === modeKey,
  );
});
const stylePublicationRowsAtom = selectAtom(
  stylesDocumentAtom,
  (document) => document.publications,
);
const stylePublicationIndexAtom = atom((get) => {
  const index = new Map<string, StylesDocument["publications"]>();
  for (const publication of get(stylePublicationRowsAtom)) {
    const records = index.get(publication.recipeId) ?? [];
    records.push(publication);
    index.set(publication.recipeId, records);
  }
  return index;
});
interface CachedPreview {
  inputs: readonly unknown[];
  artifacts: ReturnType<typeof buildStyleArtifacts>;
}
const previewRepositoryAtom = atom(
  () => new Map<string, Partial<Record<"preview" | "text", CachedPreview>>>(),
);
function scopedStyleArtifacts(
  get: Getter,
  recipes: StyleRecipe[],
  contexts: StyleContext[],
  kind: "preview" | "text",
): ReturnType<typeof buildStyleArtifacts> {
  const source = get(styleFoundationSourceAtom);
  const document = get(stylesDocumentAtom);
  const publications = get(stylePublicationIndexAtom);
  const cache = get(previewRepositoryAtom);
  const currentIds = new Set(document.recipes.map((recipe) => recipe.id));
  for (const id of cache.keys()) if (!currentIds.has(id)) cache.delete(id);
  const results = recipes.map((recipe) => {
    const rows = publications.get(recipe.id);
    // Role publications hold the IDs a Style's role colors alias.
    const roleRows = document.colorRoles.flatMap(
      (role) => publications.get(role.id) ?? [],
    );
    const inputs = [
      recipe,
      rows,
      contexts,
      source.taxonomy,
      source.rules,
      source.modeSets,
      document.colorRoles,
      ...roleRows,
    ];
    const entry = cache.get(recipe.id) ?? {};
    const previous = entry[kind];
    if (
      previous?.inputs.length === inputs.length &&
      previous.inputs.every((value, index) => value === inputs[index])
    )
      return previous.artifacts;
    const artifacts = buildStyleArtifacts(
      {
        ...document,
        recipes: [recipe],
        publications: [...(rows ?? []), ...roleRows],
      },
      source.taxonomy,
      source.rules,
      source.modeSets,
      contexts,
      undefined,
      kind === "preview",
      false,
      false,
    );
    entry[kind] = { inputs, artifacts };
    cache.set(recipe.id, entry);
    return artifacts;
  });
  return mergeStyleArtifacts(results, kind !== "preview");
}
export const stylePreviewContextsStateAtom = atom((get) => {
  try {
    return { contexts: get(styleDisplayContextsAtom), error: "" };
  } catch (failure) {
    return {
      contexts: [],
      error: failure instanceof Error ? failure.message : String(failure),
    };
  }
});
export const styleArtifactsAtom = atom((get) => {
  try {
    const source = get(authoringSourceSnapshotAtom),
      contexts = get(styleContextsStateAtom);
    if (contexts.error) throw new Error(contexts.error);
    if (!source.taxonomy)
      throw new Error("Style output needs an available Registry.");
    return buildStyleArtifacts(
      source.styles ?? EMPTY_STYLES,
      source.taxonomy,
      source.rules ?? [],
      source.modeSets,
      contexts.contexts,
    );
  } catch (failure) {
    return {
      rows: [],
      issues: [
        {
          recipeId: "",
          message: failure instanceof Error ? failure.message : String(failure),
        },
      ],
    };
  }
});
export const textStyleSourceAtom = atom((get) => ({
  document: get(stylesDocumentAtom),
  artifacts: get(styleArtifactsAtom),
  modeKey: get(browserModeContextAtom).key,
}));
export const previewTextStyleSourceAtom = atom((get) => {
  const source = get(authoringSourceSnapshotAtom);
  try {
    if (!source.taxonomy)
      throw new Error("Style preview needs an available Registry.");
    return {
      document: get(stylesDocumentAtom),
      artifacts: scopedStyleArtifacts(
        get,
        source.styles?.recipes ?? [],
        get(styleDisplayContextsAtom),
        "text",
      ),
      modeKey: get(browserModeContextAtom).key,
    };
  } catch (failure) {
    return {
      document: get(stylesDocumentAtom),
      artifacts: {
        rows: [],
        issues: [
          {
            recipeId: "",
            message:
              failure instanceof Error ? failure.message : String(failure),
          },
        ],
      },
      modeKey: get(browserModeContextAtom).key,
    };
  }
});
function previewArtifacts(get: Getter, selectedOnly: boolean) {
  const source = get(authoringSourceSnapshotAtom);
  try {
    const selectedId = selectedOnly ? get(selectedStyleIdAtom) : null;
    return source.taxonomy
      ? scopedStyleArtifacts(
          get,
          (source.styles?.recipes ?? []).filter(
            (recipe) => !selectedOnly || recipe.id === selectedId,
          ),
          get(styleCurrentContextsAtom),
          "preview",
        )
      : {
          rows: [],
          issues: [
            {
              recipeId: "",
              message: "Style preview needs an available Registry.",
            },
          ],
        };
  } catch (failure) {
    return {
      rows: [],
      issues: [
        {
          recipeId: "",
          message: failure instanceof Error ? failure.message : String(failure),
        },
      ],
    };
  }
}
export const stylePreviewArtifactsAtom = atom((get) =>
  previewArtifacts(get, true),
);
export const styleLibraryArtifactsAtom = atom((get) =>
  previewArtifacts(get, false),
);
export const prepareStylePublicationsAtom = atom(null, (get, set) => {
  const source = get(authoringSourceSnapshotAtom),
    document = get(stylesDocumentAtom);
  if (!document.recipes.length) return;
  const next = synchronizeStylePublications(
    document,
    currentStyleContexts(get),
    source.rules ?? [],
  );
  if (next !== document) set(stylesDocumentAtom, next);
});
export const renameStyleAtom = atom(
  null,
  (get, set, input: { id: string; name: string }) => {
    if (!get(editModeAtom))
      throw new Error("Enter Edit mode to rename styles.");
    const document = get(stylesDocumentAtom);
    const recipe = document.recipes.find((item) => item.id === input.id);
    if (!recipe) throw new Error("This style is no longer available.");
    const named = registerStyleName(get(taxonomyDocumentAtom), input.name);
    const next = {
      ...document,
      recipes: document.recipes.map((item) =>
        item.id === input.id ? { ...recipe, name: named.name } : item,
      ),
    };
    const taxonomy =
      named.name.termId === recipe.name.termId
        ? named.taxonomy
        : releaseStyleName(named.taxonomy, recipe.name.termId, {
            ...get(authoringSourceSnapshotAtom),
            taxonomy: undefined,
            styles: next,
          });
    withValidatedAuthoringUpdates(
      get,
      new Map<string, unknown>([
        ["registry/taxonomy", taxonomy],
        ["design/styles", next],
      ]),
      () => {
        // The Registry accepts additions and removals only as separate writes.
        set(taxonomyDocumentAtom, named.taxonomy);
        set(stylesDocumentAtom, next);
        if (taxonomy !== named.taxonomy) set(taxonomyDocumentAtom, taxonomy);
      },
    );
  },
);
function writeStyleRecipe(
  get: Getter,
  set: Setter,
  recipe: StyleRecipe,
  taxonomy: TaxonomyDocument,
  index?: number,
) {
  if (!get(editModeAtom)) throw new Error("Enter Edit mode to change styles.");
  const previous = get(stylesDocumentAtom);
  const recipes = [...previous.recipes];
  const existing = recipes.findIndex((item) => item.id === recipe.id);
  recipes.splice(
    existing >= 0 ? existing : (index ?? recipes.length),
    existing >= 0 ? 1 : 0,
    recipe,
  );
  writeStylesDocument(get, set, { ...previous, recipes }, taxonomy);
}
function writeStylesDocument(
  get: Getter,
  set: Setter,
  candidate: StylesDocument,
  taxonomy: TaxonomyDocument,
) {
  if (!get(editModeAtom)) throw new Error("Enter Edit mode to change styles.");
  if (!isStylesDocument(candidate))
    throw new Error("Enter valid Style settings before applying this edit.");
  const updates = new Map<string, unknown>([["design/styles", candidate]]);
  const taxonomyChanged = taxonomy !== get(taxonomyDocumentAtom);
  if (taxonomyChanged) updates.set("registry/taxonomy", taxonomy);
  if (deferNumericBatch(updates)) return;
  const source = {
    ...get(authoringSourceSnapshotAtom),
    taxonomy,
    styles: candidate,
  };
  const document = synchronizeStylePublications(
    source.styles,
    taxonomy === get(taxonomyDocumentAtom)
      ? currentStyleContexts(get)
      : styleContexts(source),
    source.rules ?? [],
  );
  const issues = structureTextStyleIssues(
    source.structures?.structures ?? [],
    document,
  );
  if (issues.length) throw new Error(issues.join(" "));
  updates.set("design/styles", document);
  withValidatedAuthoringUpdates(get, updates, () => {
    if (taxonomyChanged) set(taxonomyDocumentAtom, taxonomy);
    set(stylesDocumentAtom, document);
  });
}
export const updateStylesDocumentAtom = atom(
  null,
  (get, set, document: StylesDocument) =>
    writeStylesDocument(get, set, document, get(taxonomyDocumentAtom)),
);
export const saveStyleAtom = atom(null, (get, set, recipe: StyleRecipe) => {
  writeStyleRecipe(get, set, recipe, get(taxonomyDocumentAtom));
});
export const editStylePropertiesAtom = atom(
  null,
  (
    get,
    set,
    input: {
      recipeId: string;
      editor: StylePropertiesEditor;
      taxonomy?: TaxonomyDocument;
    },
  ) => {
    const recipe = get(stylesDocumentAtom).recipes.find(
      (entry) => entry.id === input.recipeId,
    );
    if (!recipe) throw new Error("This style is no longer available.");
    writeStyleRecipe(
      get,
      set,
      {
        ...recipe,
        options: input.editor.properties,
        differences: input.editor.differences,
      },
      input.taxonomy ?? get(taxonomyDocumentAtom),
    );
  },
);
function styleRecipe(get: Getter, recipeId: string) {
  const recipe = get(stylesDocumentAtom).recipes.find(
    (entry) => entry.id === recipeId,
  );
  if (!recipe) throw new Error("This style is no longer available.");
  return recipe;
}
/** Sets a style's description; an empty description is removed. */
export const setStyleDescriptionAtom = atom(
  null,
  (get, set, input: { recipeId: string; description: string }) => {
    const recipe = styleRecipe(get, input.recipeId);
    const description = input.description.trim();
    if ((recipe.description ?? "") === description) return;
    const { description: _previous, ...rest } = recipe;
    void _previous;
    writeStyleRecipe(
      get,
      set,
      description ? { ...rest, description } : rest,
      get(taxonomyDocumentAtom),
    );
  },
);
/** Applies an appearance edit to the base or to the option being previewed. */
export const editStyleAppearanceAtom = atom(
  null,
  (
    get,
    set,
    input: {
      recipeId: string;
      preview: Parameters<typeof applyStyleAppearanceEdit>[1];
      difference: Partial<StyleAppearance>;
    },
  ) =>
    writeStyleRecipe(
      get,
      set,
      applyStyleAppearanceEdit(
        styleRecipe(get, input.recipeId),
        input.preview,
        input.difference,
      ),
      get(taxonomyDocumentAtom),
    ),
);
/** Clears an option's appearance differences so it uses the base appearance. */
export const resetStyleOptionAppearanceAtom = atom(
  null,
  (get, set, input: { recipeId: string; optionId: string }) => {
    const recipe = styleRecipe(get, input.recipeId);
    if (!recipe.differences[input.optionId]) return;
    const differences = { ...recipe.differences };
    delete differences[input.optionId];
    writeStyleRecipe(
      get,
      set,
      { ...recipe, differences },
      get(taxonomyDocumentAtom),
    );
  },
);
export const addStyleApplicationAtom = atom(
  null,
  (
    get,
    set,
    input: { recipeId: string; ruleId: string; outputIds?: string[] },
  ) => {
    const recipe = styleRecipe(get, input.recipeId);
    const rule = get(authoringSourceSnapshotAtom).rules?.find(
      (rule) => rule.id === input.ruleId,
    );
    if (!rule) throw new Error("This rule is no longer available.");
    const outputIds = input.outputIds ?? [];
    if (
      outputIds.some(
        (id) =>
          rule.type !== "conditional" ||
          !rule.outputs?.some((output) => output.id === id),
      )
    )
      throw new Error("Choose states that this rule provides.");
    if (recipe.applications.some((entry) => entry.ruleId === input.ruleId))
      return;
    writeStyleRecipe(
      get,
      set,
      {
        ...recipe,
        applications: [
          ...recipe.applications,
          { id: crypto.randomUUID(), ruleId: input.ruleId, outputIds },
        ],
      },
      get(taxonomyDocumentAtom),
    );
  },
);
export const setStyleApplicationOutputsAtom = atom(
  null,
  (
    get,
    set,
    input: { recipeId: string; applicationId: string; outputIds: string[] },
  ) => {
    const recipe = styleRecipe(get, input.recipeId);
    if (!recipe.applications.some((entry) => entry.id === input.applicationId))
      throw new Error("This rule application is no longer available.");
    writeStyleRecipe(
      get,
      set,
      {
        ...recipe,
        applications: recipe.applications.map((entry) =>
          entry.id === input.applicationId
            ? { ...entry, outputIds: input.outputIds }
            : entry,
        ),
      },
      get(taxonomyDocumentAtom),
    );
  },
);
/** Limits a rule application to some chosen colors; `undefined` means all. */
export const setStyleApplicationFamiliesAtom = atom(
  null,
  (
    get,
    set,
    input: {
      recipeId: string;
      applicationId: string;
      familyIds: string[] | undefined;
    },
  ) => {
    const recipe = styleRecipe(get, input.recipeId);
    if (!recipe.applications.some((entry) => entry.id === input.applicationId))
      throw new Error("This rule application is no longer available.");
    if (input.familyIds && !input.familyIds.length)
      throw new Error("Choose at least one color for this rule.");
    writeStyleRecipe(
      get,
      set,
      {
        ...recipe,
        applications: recipe.applications.map((entry) => {
          if (entry.id !== input.applicationId) return entry;
          const next: StyleRuleApplication = {
            id: entry.id,
            ruleId: entry.ruleId,
            outputIds: entry.outputIds,
          };
          if (input.familyIds) next.familyIds = input.familyIds;
          return next;
        }),
      },
      get(taxonomyDocumentAtom),
    );
  },
);
export interface RemovedStyleApplication {
  recipeId: string;
  application: StyleRuleApplication;
  index: number;
}
export const removeStyleApplicationAtom = atom(
  null,
  (
    get,
    set,
    input: { recipeId: string; applicationId: string },
  ): RemovedStyleApplication => {
    const recipe = styleRecipe(get, input.recipeId);
    const index = recipe.applications.findIndex(
      (entry) => entry.id === input.applicationId,
    );
    if (index < 0)
      throw new Error("This rule application is no longer available.");
    writeStyleRecipe(
      get,
      set,
      {
        ...recipe,
        applications: recipe.applications.filter(
          (entry) => entry.id !== input.applicationId,
        ),
      },
      get(taxonomyDocumentAtom),
    );
    return {
      recipeId: recipe.id,
      application: recipe.applications[index],
      index,
    };
  },
);
export const restoreStyleApplicationAtom = atom(
  null,
  (get, set, removed: RemovedStyleApplication) => {
    const recipe = styleRecipe(get, removed.recipeId);
    if (
      recipe.applications.some((entry) => entry.id === removed.application.id)
    )
      throw new Error("This rule application already exists.");
    const applications = [...recipe.applications];
    applications.splice(removed.index, 0, removed.application);
    writeStyleRecipe(
      get,
      set,
      { ...recipe, applications },
      get(taxonomyDocumentAtom),
    );
  },
);
export const createStyleAtom = atom(
  null,
  (
    get,
    set,
    input: { recipe: Omit<StyleRecipe, "id" | "name">; name: string },
  ) => {
    if (!get(editModeAtom)) throw new Error("Enter Edit mode to add a style.");
    const named = registerStyleName(get(taxonomyDocumentAtom), input.name);
    const recipe = {
      ...input.recipe,
      id: crypto.randomUUID(),
      name: named.name,
    };
    writeStyleRecipe(get, set, recipe, named.taxonomy);
    set(selectedStyleIdAtom, recipe.id);
    return recipe;
  },
);
/** Adds a Style of a kind with defaults bound to the current mode's references. */
export const addStyleAtom = atom(
  null,
  (
    get,
    set,
    input: {
      kind: StyleKind;
      name: string;
      /** Registry terms the new Style starts with, such as "text style" for a text element. */
      classification?: StyleRecipe["classification"];
    },
  ) => {
    const state = get(stylePreviewContextsStateAtom);
    if (state.error) throw new Error(state.error);
    const recipe = defaultStyleRecipe(
      input.kind,
      get(styleCurrentContextsAtom)[0]?.references ?? [],
    );
    return set(createStyleAtom, {
      name: input.name,
      recipe: input.classification
        ? {
            ...recipe,
            classification: {
              ...recipe.classification,
              ...input.classification,
            },
          }
        : recipe,
    });
  },
);
export interface RemovedStyle {
  recipe: StyleRecipe;
  index: number;
  example?: StylesDocument["examples"][string];
}
export const removeStyleAtom = atom(
  null,
  (get, set, id: string): RemovedStyle => {
    if (!get(editModeAtom))
      throw new Error("Enter Edit mode to delete a style.");
    const document = get(stylesDocumentAtom);
    const recipe = document.recipes.find((recipe) => recipe.id === id);
    if (!recipe) throw new Error("This style is no longer available.");
    const examples = { ...document.examples };
    const example = examples[id];
    delete examples[id];
    const next = {
      ...document,
      recipes: document.recipes.filter((recipe) => recipe.id !== id),
      examples,
    };
    const issues = structureTextStyleIssues(
      get(authoringSourceSnapshotAtom).structures?.structures ?? [],
      next,
    );
    if (issues.length)
      throw new Error(
        "This Text Style is used by a Structure. Change its Style reference before deleting it.",
      );
    set(stylesDocumentAtom, next);
    if (get(selectedStyleIdAtom) === id) set(selectedStyleIdAtom, null);
    return {
      recipe,
      index: document.recipes.findIndex((recipe) => recipe.id === id),
      ...(example && { example }),
    };
  },
);
export const restoreStyleAtom = atom(
  null,
  (get, set, removed: RemovedStyle) => {
    const { recipe, index, example } = removed;
    const document = get(stylesDocumentAtom);
    if (document.recipes.some((item) => item.id === recipe.id))
      throw new Error("This style already exists.");
    if (!get(editModeAtom))
      throw new Error("Enter Edit mode to change styles.");
    const recipes = [...document.recipes];
    recipes.splice(index, 0, recipe);
    writeStylesDocument(
      get,
      set,
      {
        ...document,
        recipes,
        examples: example
          ? { ...document.examples, [recipe.id]: example }
          : document.examples,
      },
      get(taxonomyDocumentAtom),
    );
  },
);

/** Adds a combined Style or replaces one with the same id, in place. */
export const saveComposedStyleAtom = atom(
  null,
  (get, set, style: ComposedStyle, index?: number) => {
    const document = get(stylesDocumentAtom);
    const list = [...(document.composedStyles ?? [])];
    const existing = list.findIndex((item) => item.id === style.id);
    list.splice(
      existing >= 0 ? existing : (index ?? list.length),
      existing >= 0 ? 1 : 0,
      style,
    );
    writeStylesDocument(
      get,
      set,
      { ...document, composedStyles: list },
      get(taxonomyDocumentAtom),
    );
  },
);
export const removeComposedStyleAtom = atom(
  null,
  (get, set, id: string): { style: ComposedStyle; index: number } => {
    const document = get(stylesDocumentAtom);
    const list = document.composedStyles ?? [];
    const index = list.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("This Style is no longer available.");
    const { composedStyles: _previous, ...rest } = document;
    const remaining = list.filter((item) => item.id !== id);
    // Leaving the field out keeps an emptied list identical to data without one.
    writeStylesDocument(
      get,
      set,
      remaining.length ? { ...rest, composedStyles: remaining } : rest,
      get(taxonomyDocumentAtom),
    );
    return { style: list[index], index };
  },
);
export const restoreComposedStyleAtom = atom(
  null,
  (get, set, removed: { style: ComposedStyle; index: number }) => {
    if (
      get(stylesDocumentAtom).composedStyles?.some(
        (item) => item.id === removed.style.id,
      )
    )
      throw new Error("This Style already exists.");
    set(saveComposedStyleAtom, removed.style, removed.index);
  },
);

function writeColorRoles(
  get: Getter,
  set: Setter,
  colorRoles: StyleColorRole[],
  taxonomy = get(taxonomyDocumentAtom),
) {
  const next = { ...get(stylesDocumentAtom), colorRoles };
  const updates = new Map<string, unknown>([["design/styles", next]]);
  const taxonomyChanged = taxonomy !== get(taxonomyDocumentAtom);
  if (taxonomyChanged) updates.set("registry/taxonomy", taxonomy);
  withValidatedAuthoringUpdates(get, updates, () => {
    if (taxonomyChanged) set(taxonomyDocumentAtom, taxonomy);
    set(stylesDocumentAtom, next);
  });
}
/** Adds a color role from an existing Role term or a newly typed name. */
export const addColorRoleAtom = atom(
  null,
  (
    get,
    set,
    input: { roleTermId?: string; name?: string; scaleId: string },
  ): StyleColorRole => {
    if (!get(editModeAtom))
      throw new Error("Enter Edit mode to add a color role.");
    if (!input.scaleId) throw new Error("Choose a color scale.");
    let taxonomy = get(taxonomyDocumentAtom);
    let roleTermId = input.roleTermId;
    if (!roleTermId) {
      const name = input.name?.trim();
      if (!name) throw new Error("Choose or enter a role.");
      taxonomy = registerTerm(
        taxonomy,
        ORDERED_CATEGORY_IDS.colorRole,
        name,
        () => crypto.randomUUID(),
      );
      roleTermId = taxonomy.terms.find(
        (term) =>
          term.categoryId === ORDERED_CATEGORY_IDS.colorRole &&
          taxonomyValueKey(term.value) === taxonomyValueKey(name),
      )?.id;
    } else if (
      !taxonomy.terms.some(
        (term) =>
          term.id === roleTermId &&
          term.categoryId === ORDERED_CATEGORY_IDS.colorRole,
      )
    )
      throw new Error("Choose an available role.");
    if (!roleTermId) throw new Error("Choose or enter a role.");
    const roles = get(stylesDocumentAtom).colorRoles;
    if (roles.some((role) => role.roleTermId === roleTermId))
      throw new Error("This role already has a color scale.");
    const role = {
      id: crypto.randomUUID(),
      roleTermId,
      scaleId: input.scaleId,
    };
    writeColorRoles(get, set, [...roles, role], taxonomy);
    return role;
  },
);
export const setColorRoleScaleAtom = atom(
  null,
  (get, set, input: { id: string; scaleId: string }) => {
    if (!get(editModeAtom))
      throw new Error("Enter Edit mode to change color roles.");
    if (!input.scaleId) throw new Error("Choose a color scale.");
    const roles = get(stylesDocumentAtom).colorRoles;
    if (!roles.some((role) => role.id === input.id))
      throw new Error("This color role is no longer available.");
    writeColorRoles(
      get,
      set,
      roles.map((role) =>
        role.id === input.id ? { ...role, scaleId: input.scaleId } : role,
      ),
    );
  },
);
export const removeColorRoleAtom = atom(null, (get, set, id: string) => {
  if (!get(editModeAtom))
    throw new Error("Enter Edit mode to delete a color role.");
  const roles = get(stylesDocumentAtom).colorRoles;
  const index = roles.findIndex((role) => role.id === id);
  if (index < 0) throw new Error("This color role is no longer available.");
  writeColorRoles(
    get,
    set,
    roles.filter((role) => role.id !== id),
  );
  return { role: roles[index], index };
});
export const restoreColorRoleAtom = atom(
  null,
  (get, set, removed: { role: StyleColorRole; index: number }) => {
    if (!get(editModeAtom))
      throw new Error("Enter Edit mode to change color roles.");
    const roles = [...get(stylesDocumentAtom).colorRoles];
    if (
      roles.some(
        (role) =>
          role.id === removed.role.id ||
          role.roleTermId === removed.role.roleTermId,
      )
    )
      throw new Error("This color role already exists.");
    roles.splice(Math.min(removed.index, roles.length), 0, removed.role);
    writeColorRoles(get, set, roles);
  },
);
