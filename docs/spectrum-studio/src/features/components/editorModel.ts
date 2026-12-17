// Copyright 2026 Adobe. All rights reserved.
// Stored shape of the component editor (docs/component-model.md, section 4).
// Behavior lives in composition.ts, settings.ts, constraints.ts,
// differences.ts and resolve.ts; this file only holds types and the check
// for stored data, so those modules can share it without import cycles.
import { taxonomyIdPattern } from "../taxonomy/model";
import {
  isOptionPropertyShape,
  type OptionProperty,
} from "../option-groups/model";
import {
  isStructureElement,
  type StructureElement,
} from "../structures/elements";
import { isJsonValue, type JsonValue } from "./model";

/** A boolean property stores `true` or `false`; a variant stores an option id. */
export type OptionValue = string | boolean;
/** One choice for each property, keyed by property id. */
export type Selection = Record<string, OptionValue>;

/** How a component handles one option of a structure it uses. */ // D6
export type StructureSetting =
  | {
      mode: "include";
      optionIds?: string[];
      /** Local display name; the structure's term identity is unchanged. */
      name?: string;
    }
  | { mode: "fix"; value: OptionValue }
  | {
      mode: "follow";
      propertyId: string;
      /** Component value (as text) to structure value. */
      map: { [componentValue: string]: OptionValue };
    };

export interface StructureLayer {
  id: string;
  kind: "structureReference";
  structureId: string;
  name?: string;
  /** Keyed by structure property id. A missing key uses the structure default. */
  settings: { [propertyId: string]: StructureSetting };
  /**
   * Component part id for each Structure element the component names, keyed
   * by child ids from the Structure root joined by "/". Unnamed elements are
   * not drawn; an unnamed nested Structure passes its named parts up.
   */
  parts?: { [elementKey: string]: string };
}
/** A wrapper that lays out its children, such as the number field's field. */
export interface LayoutLayer {
  id: string;
  kind: "layout";
  name: string;
  direction: "horizontal" | "vertical";
  children: ComponentLayer[];
}
// D12, E9: layers carry no Boolean binding; visibility is a difference.
export type ComponentLayer = StructureElement | StructureLayer | LayoutLayer;

export type DifferenceTarget =
  | { kind: "all" }
  | { kind: "option"; propertyId: string; value: OptionValue }
  | { kind: "exception"; exceptionId: string };

/** One authored change to one field of one layer. */
export interface Difference {
  id: string;
  target: DifferenceTarget;
  /** Layer ids from the root, joined like `/a/b`; a Structure element adds its key. */
  layer: string;
  /**
   * `visible` (value `true` or `false`) to show or hide the layer or
   * Structure element, `slot:<slot>`, `size:<slot>`, `order`, or
   * `prop:<name>` for a design-data recipe prop (value is the entry without
   * `when` and `priority`).
   */
  field: string;
  value: JsonValue;
  priority?: number;
}

/** A named combination that needs its own design. */ // D2, D25
export interface ComponentException {
  id: string;
  name: string;
  reason: string;
  when: Selection;
}

/** Matches the design-data `constraints` entry, keyed by property ids. */ // E8
export interface NotAllowedRule {
  id: string;
  when: Selection;
  require: { [propertyId: string]: OptionValue[] };
  severity: "error" | "advisory";
  description?: string;
}

/** How a component picks one option group of a combined Style. */
export type StyleSetting = Exclude<StructureSetting, { mode: "include" }>;

/**
 * A whole combined Style the component uses (style-model proposal, section 8).
 * Its parts paint layers by kind; authored differences still win.
 */
export interface ComponentStyleLink {
  id: string;
  /** A combined Style id. */
  styleId: string;
  /** Keyed by Style option group id. A missing key uses the group default. */
  settings: { [groupId: string]: StyleSetting };
  /** Layer paths a Style part paints, when its kind matches several layers. */
  paints?: { [partId: string]: string[] };
}

export interface ComponentEditorData {
  layers: ComponentLayer[];
  /** The component's own properties. Included structure properties are derived. */
  properties: OptionProperty[];
  differences: Difference[];
  exceptions: ComponentException[];
  notAllowed: NotAllowedRule[];
  /** Combined Styles; absent in data saved before they existed. */
  styles?: ComponentStyleLink[];
}

export const EMPTY_COMPONENT_EDITOR: ComponentEditorData = {
  layers: [],
  properties: [],
  differences: [],
  exceptions: [],
  notAllowed: [],
};

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).every((key) => keys.includes(key));
const text = (value: unknown) => typeof value === "string" && value.length > 0;
const id = (value: unknown) =>
  typeof value === "string" && taxonomyIdPattern.test(value);
const optionValue = (value: unknown): value is OptionValue =>
  typeof value === "boolean" || text(value);
const selection = (value: unknown): value is Selection =>
  object(value) && Object.values(value).every(optionValue);

function isSetting(value: unknown): value is StructureSetting {
  if (!object(value)) return false;
  if (value.mode === "include")
    return (
      exact(value, ["mode", "optionIds", "name"]) &&
      (value.name === undefined || text(value.name)) &&
      (value.optionIds === undefined ||
        (Array.isArray(value.optionIds) && value.optionIds.every(text)))
    );
  if (value.mode === "fix")
    return exact(value, ["mode", "value"]) && optionValue(value.value);
  return (
    value.mode === "follow" &&
    exact(value, ["mode", "propertyId", "map"]) &&
    text(value.propertyId) &&
    object(value.map) &&
    Object.values(value.map).every(optionValue)
  );
}

export function isComponentLayer(value: unknown): value is ComponentLayer {
  if (!object(value)) return false;
  if (value.kind === "structureReference")
    return (
      exact(value, [
        "id",
        "kind",
        "structureId",
        "name",
        "settings",
        "parts",
      ]) &&
      id(value.id) &&
      id(value.structureId) &&
      (value.name === undefined || text(value.name)) &&
      object(value.settings) &&
      Object.values(value.settings).every(isSetting) &&
      (value.parts === undefined ||
        (object(value.parts) &&
          Object.entries(value.parts).every(
            ([key, part]) => key.split("/").every(id) && id(part),
          )))
    );
  if (value.kind === "layout")
    return (
      exact(value, ["id", "kind", "name", "direction", "children"]) &&
      id(value.id) &&
      text(value.name) &&
      (value.direction === "horizontal" || value.direction === "vertical") &&
      Array.isArray(value.children) &&
      value.children.every(isComponentLayer)
    );
  return isStructureElement(value);
}

function isTarget(value: unknown): value is DifferenceTarget {
  if (!object(value)) return false;
  if (value.kind === "all") return exact(value, ["kind"]);
  if (value.kind === "option")
    return (
      exact(value, ["kind", "propertyId", "value"]) &&
      text(value.propertyId) &&
      optionValue(value.value)
    );
  return (
    value.kind === "exception" &&
    exact(value, ["kind", "exceptionId"]) &&
    text(value.exceptionId)
  );
}

const isDifference = (value: unknown): value is Difference =>
  object(value) &&
  exact(value, ["id", "target", "layer", "field", "value", "priority"]) &&
  id(value.id) &&
  isTarget(value.target) &&
  typeof value.layer === "string" &&
  value.layer.startsWith("/") &&
  text(value.field) &&
  isJsonValue(value.value) &&
  (value.priority === undefined ||
    (typeof value.priority === "number" && Number.isInteger(value.priority)));

const isException = (value: unknown): value is ComponentException =>
  object(value) &&
  exact(value, ["id", "name", "reason", "when"]) &&
  id(value.id) &&
  typeof value.name === "string" &&
  typeof value.reason === "string" &&
  selection(value.when);

const isNotAllowed = (value: unknown): value is NotAllowedRule =>
  object(value) &&
  exact(value, ["id", "when", "require", "severity", "description"]) &&
  id(value.id) &&
  selection(value.when) &&
  object(value.require) &&
  Object.values(value.require).every(
    (allowed) => Array.isArray(allowed) && allowed.every(optionValue),
  ) &&
  (value.severity === "error" || value.severity === "advisory") &&
  (value.description === undefined || typeof value.description === "string");

const isStyleLink = (value: unknown): value is ComponentStyleLink =>
  object(value) &&
  exact(value, ["id", "styleId", "settings", "paints"]) &&
  id(value.id) &&
  id(value.styleId) &&
  object(value.settings) &&
  Object.values(value.settings).every(
    (setting) => isSetting(setting) && setting.mode !== "include",
  ) &&
  (value.paints === undefined ||
    (object(value.paints) &&
      Object.values(value.paints).every(
        (paths) =>
          Array.isArray(paths) &&
          paths.every(
            (path) => typeof path === "string" && path.startsWith("/"),
          ),
      )));

/** Checks stored shape only. Meaning problems are reported as issues, not rejected. */
export function isComponentEditorData(
  value: unknown,
): value is ComponentEditorData {
  return (
    object(value) &&
    exact(value, [
      "layers",
      "properties",
      "differences",
      "exceptions",
      "notAllowed",
      "styles",
    ]) &&
    (value.styles === undefined ||
      (Array.isArray(value.styles) && value.styles.every(isStyleLink))) &&
    Array.isArray(value.layers) &&
    value.layers.every(isComponentLayer) &&
    Array.isArray(value.properties) &&
    value.properties.every(isOptionPropertyShape) &&
    Array.isArray(value.differences) &&
    value.differences.every(isDifference) &&
    Array.isArray(value.exceptions) &&
    value.exceptions.every(isException) &&
    Array.isArray(value.notAllowed) &&
    value.notAllowed.every(isNotAllowed)
  );
}
