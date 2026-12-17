// Copyright 2026 Adobe. All rights reserved.
// Whole combined Styles on a component (style-model proposal, section 8).
// A link picks one entry per Style option group (fixed, or following a
// component property); each Style part then paints the layers of its kind.
// The result is the base value of those fields: authored differences still
// win (resolve.ts), so a Style never hides an explicit change.
import {
  composedStylesOf,
  linkedToken,
  partLabel,
  resolveStyleLinks,
  type ComposedSelection,
  type LinkableToken,
} from "../styles/composed";
import type {
  ComposedStyle,
  StyleKind,
  StylePart,
  StylePublication,
  StylesDocument,
} from "../styles/model";
import { layerEntries } from "./composition";
import type {
  ComponentEditorData,
  ComponentStyleLink,
  Selection,
  StyleSetting,
} from "./editorModel";
import type { JsonValue } from "./model";
import { recipeField } from "./recipeProjection";
import { fieldKey } from "./resolve";

export interface StyleLinkContext {
  styles: readonly ComposedStyle[];
  publications: readonly StylePublication[];
  tokens: readonly LinkableToken[];
  modeKey: string;
}

/** A field value a Style supplies, and where it comes from. */
export interface StyleBaseValue {
  value: JsonValue;
  tokenId: string;
  styleName: string;
}

/** The recipe prop each Style part kind paints. Others are not applied yet. */
const PART_FIELD: Partial<Record<StyleKind, string>> = {
  background: recipeField("fill"),
  border: recipeField("stroke"),
  text: recipeField("color"),
  icon: recipeField("color"),
};

export function styleFieldFor(kind: StyleKind) {
  return PART_FIELD[kind];
}

/** The Style entry each option group uses for this component selection. */
export function styleSelectionFor(
  link: ComponentStyleLink,
  style: ComposedStyle,
  selection: Selection,
): ComposedSelection {
  return Object.fromEntries(
    style.options.map((group) => {
      const setting = link.settings[group.id];
      let value: unknown;
      if (setting?.mode === "fix") value = setting.value;
      else if (setting?.mode === "follow") {
        const source = selection[setting.propertyId];
        value = source === undefined ? undefined : setting.map[String(source)];
      }
      const known = group.options.some((entry) => entry.id === value);
      return [group.id, known ? (value as string) : group.defaultOptionId];
    }),
  );
}

/** Layers a part paints by default: the root container, or layers of its kind. */
export function defaultPaintedLayers(
  editor: Pick<ComponentEditorData, "layers">,
  kind: StyleKind,
): string[] {
  const entries = layerEntries(editor.layers);
  if (kind === "background" || kind === "border" || kind === "shadow")
    return entries.length ? [entries[0].path] : [];
  if (kind === "text")
    return entries
      .filter(({ layer }) => layer.kind === "text")
      .map(({ path }) => path);
  if (kind === "icon")
    return entries
      .filter(
        ({ layer }) => layer.kind === "workflowIcon" || layer.kind === "uiIcon",
      )
      .map(({ path }) => path);
  return [];
}

export function paintedLayers(
  editor: Pick<ComponentEditorData, "layers">,
  link: ComponentStyleLink,
  part: StylePart,
): string[] {
  return link.paints?.[part.id] ?? defaultPaintedLayers(editor, part.kind);
}

export interface StyleBase {
  fields: Map<string, StyleBaseValue>;
  issues: string[];
}

/**
 * Base field values from every Style link for one component selection.
 * Later links win over earlier ones for the same field.
 */
export function styleBase(
  editor: ComponentEditorData,
  selection: Selection,
  context: StyleLinkContext,
): StyleBase {
  const fields = new Map<string, StyleBaseValue>();
  const issues: string[] = [];
  const layerPaths = new Set(
    layerEntries(editor.layers).map(({ path }) => path),
  );
  for (const link of editor.styles ?? []) {
    const style = context.styles.find((item) => item.id === link.styleId);
    if (!style) {
      issues.push("A linked Style no longer exists.");
      continue;
    }
    const targets = resolveStyleLinks(
      style,
      styleSelectionFor(link, style, selection),
    );
    for (const part of style.parts) {
      const field = styleFieldFor(part.kind);
      if (!field) {
        issues.push(
          `${style.label}: the ${partLabel(part.kind)} part is not applied to components yet.`,
        );
        continue;
      }
      const layers = paintedLayers(editor, link, part);
      const missing = layers.filter((path) => !layerPaths.has(path));
      if (missing.length)
        issues.push(
          `${style.label}: the ${partLabel(part.kind)} part points at a removed layer.`,
        );
      const painted = layers.filter((path) => layerPaths.has(path));
      if (!painted.length) {
        issues.push(
          `${style.label}: no layer takes the ${partLabel(part.kind)} part.`,
        );
        continue;
      }
      const target = targets[part.id];
      if (!target) continue;
      const token = linkedToken(
        target,
        context.tokens,
        context.publications,
        context.modeKey,
      );
      if (!token || token.value === undefined) {
        issues.push(
          `${style.label}: the ${partLabel(part.kind)} part links to a token that is unavailable.`,
        );
        continue;
      }
      for (const path of painted) {
        const key = fieldKey(path, field);
        if (fields.has(key) && fields.get(key)!.styleName !== style.label)
          issues.push(
            `${style.label} and ${fields.get(key)!.styleName} both paint the same field; ${style.label} is used.`,
          );
        fields.set(key, {
          value: { value: token.value as JsonValue },
          tokenId: token.id,
          styleName: style.label,
        });
      }
    }
  }
  return { fields, issues };
}

/** The Style context from a Styles document and the shared token list. */
export function styleLinkContext(
  document: StylesDocument,
  tokens: readonly LinkableToken[],
  modeKey: string,
): StyleLinkContext {
  return {
    styles: composedStylesOf(document),
    publications: document.publications,
    tokens,
    modeKey,
  };
}

export function addStyleLink(
  editor: ComponentEditorData,
  styleId: string,
  id: string,
): ComponentEditorData {
  return {
    ...editor,
    styles: [...(editor.styles ?? []), { id, styleId, settings: {} }],
  };
}

export function removeStyleLink(
  editor: ComponentEditorData,
  linkId: string,
): ComponentEditorData {
  const styles = (editor.styles ?? []).filter((link) => link.id !== linkId);
  const { styles: _old, ...rest } = editor;
  void _old;
  return styles.length ? { ...editor, styles } : rest;
}

/** Sets or clears (undefined = Style default) how a link picks one option group. */
export function setStyleLinkSetting(
  editor: ComponentEditorData,
  linkId: string,
  groupId: string,
  setting: StyleSetting | undefined,
): ComponentEditorData {
  return {
    ...editor,
    styles: (editor.styles ?? []).map((link) => {
      if (link.id !== linkId) return link;
      const { [groupId]: _old, ...settings } = link.settings;
      void _old;
      return {
        ...link,
        settings: setting ? { ...settings, [groupId]: setting } : settings,
      };
    }),
  };
}
