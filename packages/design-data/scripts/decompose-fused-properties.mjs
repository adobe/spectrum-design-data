// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Decomposes fused `scope.property` names on live relationship records (`component-height-75`,
// `component-edge-to-text-100`) into a real property term plus structure: a size pin, a part,
// a `between`. This is the identity migration of proposal 012 / 018 (level 2 of `design-data
// status`). Rules, in order:
//   edge    a generic `edge` endpoint in `between` becomes axis endpoints (D1b): `start/end` ->
//           start-edge, end-edge; `top/bottom` -> top-edge, bottom-edge. The record is split in
//           two (the first keeps its uuid, the second gets a deterministic v5 uuid).
//   spacing a fused name on a record with `between` becomes `space-between` (D1b).
//   size    a 50/75/100/200/300 (or small/medium/large/extra-large) suffix becomes `options.size` xs/s/m/l/xl when the component
//           declares that size, else it is dropped (50 is always judgement). The referenced
//           token's size must agree.
//   modifier a name modifier (-pill-, -quiet, -visual-only, -compact, -spacious, -editable,
//           -side, horizontal-, vertical-) becomes an option pin only if the component has
//           that option; otherwise the record is refused (judgement).
//   constraint the context keyword picks minimum-/maximum-width/height; else the name base,
//           else the referenced token's property, when it is a registered term.
//   color   `color` without `attribute` gets one, in this order: (1) the recipe props that bind
//           the record (fill/patternFill/trackColor background, stroke/innerStroke border, text
//           or icon color content, shadow; the table of color_util.rs, SPEC-129/130); a record
//           bound by two roles splits, one record per attribute sharing the $ref (the first keeps
//           its uuid, the others get a v5 uuid); (2) the context words (background, border,
//           shadow, overlay; else text/label/icon/title is content; "background and border"
//           splits); (3) a text or icon recipe part is content. No signal and conflicting
//           context are reported, never guessed. `background-color`, `border-color` and `content-color` records
//           become `color` plus that attribute. An attributed record that disagrees with its
//           recipe is reported (color role), not written.
//   tie     records that would share one identity and differ only by $ref get `options.size`
//           from the referenced token's size word, when the component declares that size and
//           every record of the group has a different token size (never for script tokens, type
//           styles, or desktop/mobile pairs). Only groups with a record decomposed in this run or with a
//           `between` are pinned, so a run does not rewrite unrelated records.
// Skipped: deprecated records, `legacyKey` records (unless --legacy-key), recipes.
// Anything the rules cannot settle is reported as judgement and never written.
//
// Collisions: the engine's identity (property, attribute, part, between, ordinal, canonical options)
//   must not gain a key that carries two contexts. --report prints the count now and projected per
//   family; --write refuses a family that would gain one (a key or context set not present now,
//   "collision: judgement"): align the contexts, options or parts by hand first. --check prints the
//   collision report to stderr and exits 1.
// Usage: node scripts/decompose-fused-properties.mjs [--report|--write|--check]
//          [--family a,b] [--totals] [--legacy-key] [--hold-color-split] [--split] [<design-data dir>]
// Recipe selectors that still name `content-color`, `background-color` or `border-color` bind
// only a record of that property. One role other than the name's wins (reported as "recipe
// changed"); two roles are "multi-role": reported with a proposed split, never written
// (--split plans it with --report; --split --write is refused: no render-neutral write is proven).
// The plan is advisory: recipe `when` conditions are ignored (as in color_util.rs, SPEC-129/130), so
// it over-approximates where a part's roles apply under different conditions.
// --report (default) prints the old -> new table and totals; --write applies the mechanical
// changes; --check exits 1 if any mechanical change is pending. Run prettier on written files.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { uuidV5 } from "./backfill-relationship-uuid.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));

const SIZE = {
  50: "xs",
  75: "s",
  100: "m",
  200: "l",
  300: "xl",
  small: "s",
  medium: "m",
  large: "l",
  "extra-large": "xl",
};
const COLOR_ATTRIBUTE = {
  "background-color": "background",
  "border-color": "border",
  "content-color": "content",
};
const MODIFIERS = [
  { re: /(^|-)pill(-|$)/, option: "shape", value: "pill" },
  { re: /(^|-)quiet(-|$)/, option: "isQuiet", value: true },
  { re: /(^|-)visual-only(-|$)/, option: "isIconOnly", value: true },
  { re: /(^|-)compact(-|$)/, option: "density", value: "compact" },
  { re: /(^|-)spacious(-|$)/, option: "density", value: "spacious" },
  { re: /(^|-)editable(-|$)/, option: "isEditable", value: true },
  { re: /(^|-)side(-|$)/, option: "labelPosition", value: "side" },
  { re: /^horizontal(-|$)/, option: "orientation", value: "horizontal" },
  { re: /^vertical(-|$)/, option: "orientation", value: "vertical" },
];
const AXES = {
  "start/end": ["start-edge", "end-edge"],
  "top/bottom": ["top-edge", "bottom-edge"],
};
/** The axis of a generic `edge`: the context words, else the token's padding property. */
function edgeAxis(label, token) {
  if (/\b(start|end)\b/.test(label)) return AXES["start/end"];
  if (/\b(top|bottom)\b/.test(label)) return AXES["top/bottom"];
  const p = token?.name?.property;
  if (p === "padding-horizontal") return AXES["start/end"];
  if (p === "padding-vertical") return AXES["top/bottom"];
  return null;
}
const SPACING = /(^|-)(to|padding|spacing|gap|space|between)(-|$)/;

/**
 * The attribute a recipe prop of a part of `kind` paints. Same table as `expected_attribute` in
 * sdk/core/src/validate/rules/color_util.rs (SPEC-129/130): the codemod and the rules must agree.
 */
export function expectedAttribute(kind, prop) {
  if (prop === "shadow") return "shadow";
  if (prop === "stroke" || prop === "innerStroke") return "border";
  if (
    ["text", "icon", "progress"].includes(kind) &&
    ["color", "fill"].includes(prop)
  )
    return "content";
  if (["fill", "patternFill", "trackColor"].includes(prop)) return "background";
  return null;
}

const walkObjects = (v, f) => {
  if (Array.isArray(v)) v.forEach((x) => walkObjects(x, f));
  else if (v && typeof v === "object") {
    f(v);
    Object.values(v).forEach((x) => walkObjects(x, f));
  }
};

/** Every recipe `color` binding of a visual: { selector, attribute } (color_util.rs `recipe_roles`). */
export function recipeBindings(visual) {
  const out = [];
  for (const part of Object.values(visual?.parts ?? {}))
    for (const [prop, value] of Object.entries(part.props ?? {})) {
      const attribute = expectedAttribute(part.kind ?? "", prop);
      if (!attribute) continue;
      walkObjects(value, (node) => {
        const sel = node.relationship;
        if (
          sel &&
          typeof sel === "object" &&
          (sel.property === "color" || sel.property in COLOR_ATTRIBUTE)
        )
          out.push({ selector: sel, attribute });
      });
    }
  return out;
}

/** `selector_identity_matches` (scope.rs) for a `color` record, templated selectors skipped. */
function selectorMatches(sel, rec) {
  if (Object.values(sel).some((v) => typeof v === "string" && v.includes("{")))
    return false;
  const stroke =
    rec.scope.attribute === "border" &&
    ["inner", "outer"].includes(rec.scope.options?.position)
      ? rec.scope.options.position
      : null;
  if (stroke && stroke !== (sel.position ?? "outer")) return false;
  if (typeof sel.context === "string")
    return (rec.context ?? "").trim() === sel.context.trim();
  return ["attribute", "part", "between", "ordinal"].every((k) => {
    if (!(k in sel)) return true;
    const have = rec.scope[k];
    if (sel[k] === null) return k === "attribute" && have == null;
    return canon(sel[k]) === canon(have);
  });
}

/**
 * By-record decisions for color records no signal settles (Garth, A28): uuid -> attribute.
 * Applied only when the recipe, the context, the part kind and the token object all give nothing.
 */
export const ATTRIBUTE_OVERRIDES = {
  // focus indicator and focus ring paint a border
  "e38c1061-5aa3-5e0c-91e8-df66a3c093ea": "border", // breadcrumbs
  "2ed4b6e8-8e22-525f-bbff-ea80ad54c2e3": "border", // card
  "e44c5221-5e22-5781-8e9e-bb3d5543b968": "border", // menu
  "960a9f76-8161-5546-bdab-3fbe9e3f0216": "border", // slider
  "2b1970e8-0892-5824-8069-ea370a89c242": "border", // tag-field
  "219de6a0-491a-548e-857d-7d9207ba1a8c": "border", // table cell
  // text values and the picker prefix are content
  "779d8e79-3b0c-5d16-aa8d-066addeb9628": "content", // card title
  "c7c628e0-2a3a-5ae5-9f12-954e80fbb04e": "content", // card description
  "f61d1e21-e874-57f5-859b-2f5235a29bb4": "content", // picker prefix
  "2b5cdd83-a147-5552-bd8c-fdc03f110f0a": "content", // picker prefix
  "90acf7f5-0651-57fa-bf36-c14610a34946": "content", // picker prefix
};

const ATTRIBUTE_ORDER = [
  "background",
  "border",
  "content",
  "shadow",
  "overlay",
];

/**
 * The attributes the recipe props that bind `record` need, in a fixed order. A selector that still
 * names a legacy property (`content-color`) binds only a record of that property (`from`).
 */
export function recipeRoles(record, ctx, from = "color") {
  const roles = new Set(
    (ctx.recipes?.get(record.scope?.component) ?? [])
      .filter(
        (b) =>
          (b.selector.property === "color" || b.selector.property === from) &&
          selectorMatches(b.selector, record),
      )
      .map((b) => b.attribute),
  );
  return ATTRIBUTE_ORDER.filter((a) => roles.has(a));
}

/** The attribute the record's context words name; "background and border" is both. */
function contextAttributes(label) {
  if (/background (and|&|\/) border/.test(label))
    return ["background", "border"];
  const found = ["background", "border", "shadow", "overlay"].filter((a) =>
    new RegExp(`\\b${a}\\b`).test(label),
  );
  if (!found.length && /\b(text|label|icon|title)\b/.test(label))
    found.push("content");
  return found;
}

/** The property of a record whose `$ref` is a typography composite (SPEC-105). */
const TYPE_STYLE = "type-style";
const isTypographyComposite = (t) =>
  Boolean(t?.["$schema"]?.endsWith("token-types/typography.json"));

/** Script-specific (CJK) tokens are never pinned by size: they would outrank their unpinned latin siblings. */
const isScriptToken = (t) =>
  Boolean(t?.name?.script || t?.name?.legacyKey?.startsWith("cjk-"));

const canon = (v) =>
  v && typeof v === "object"
    ? Array.isArray(v)
      ? `[${v.map(canon).join(",")}]`
      : `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`)
          .join(",")}}`
    : JSON.stringify(v);

/** The `status.rs` structure test: `-to-`, a trailing number, or a part name as a whole segment. */
export function hasStructure(property, parts = []) {
  const padded = `-${property}-`;
  return (
    padded.includes("-to-") ||
    /^\d+$/.test(property.split("-").pop()) ||
    parts.some((p) => padded.includes(`-${p}-`))
  );
}

/** Same convention as backfill-relationship-uuid.mjs: the n-th occurrence of an identity. */
function newUuid(record, ctx) {
  const identity = `${ctx.file}|${canon(record.scope)}|${record.$ref ?? canon(record.value)}|${record.context ?? ""}`;
  let n = 0;
  let id;
  while (ctx.used.has((id = uuidV5(`${identity}|${n}`)))) n++;
  ctx.used.add(id);
  return id;
}

export const isLive = (r) => !r.lifecycle?.deprecatedIn;

function optionHas(component, option, value) {
  const o = component.options?.[option];
  if (!o) return false;
  if (o.type === "boolean") return typeof value === "boolean";
  return (o.values ?? []).some((v) => (v.value ?? v) === value);
}

/**
 * Plans one record. `ctx`: { component, tokens (uuid -> token), terms:Set, attributes:Set,
 * legacyKey:boolean }. Returns { status, rule, notes, next: [record...] }, where status is
 * ok | mechanical | judgement | held | skipped, and `next` replaces the record when mechanical.
 */
export function plan(record, ctx) {
  const scope = record.scope ?? {};
  const property = scope.property ?? "";
  const parts = (ctx.component.anatomy ?? []).map((p) => p.name);
  const out = (status, rule, notes = [], next = null) => ({
    status,
    rule,
    notes,
    next,
  });
  const judgement = (rule, ...notes) => out("judgement", rule, notes);

  const colorAttribute = COLOR_ATTRIBUTE[property];
  if (colorAttribute) {
    if (record.legacyKey && !ctx.legacyKey) return out("skipped", "legacyKey");
    if (!ctx.attributes.has(colorAttribute))
      return judgement(
        "color attribute",
        `${colorAttribute} is not an attribute`,
      );
    if (scope.attribute && scope.attribute !== colorAttribute)
      return judgement(
        "color role",
        `${property} implies ${colorAttribute}, the record says attribute ${scope.attribute}`,
      );
    const renamed = { ...record, scope: { ...scope, property: "color" } };
    const roles = recipeRoles(renamed, ctx, property);
    const labelWords = contextAttributes(
      `${record.context ?? ""} ${(record.contextRole ?? []).join(" ")}`.toLowerCase(),
    );
    const notes = [];
    if (roles.length > 1 && !ctx.split)
      return judgement(
        "multi-role",
        `${property}: the recipe binds it as ${roles.join(" and ")}; proposed split (--split): ${roles.map((a) => `${a} (new record sharing the $ref)`).join(", ")}`,
      );
    if (roles.length === 1) {
      if (labelWords.length && !labelWords.includes(roles[0]))
        return roles[0] === colorAttribute
          ? judgement(
              "color cross-check",
              `the recipe says ${roles[0]}, the context says ${labelWords.join("/")}`,
            )
          : judgement(
              "color role",
              `${property} implies ${colorAttribute}, the recipe says ${roles[0]}, the context says ${labelWords.join("/")}`,
            );
      if (roles[0] !== colorAttribute)
        notes.push(
          `recipe changed attribute: ${colorAttribute} -> ${roles[0]}`,
        );
    } else if (!roles.length) {
      if (!ctx.recipes?.has(scope.component)) notes.push("no recipe");
      if (labelWords.length && !labelWords.includes(colorAttribute))
        return judgement(
          "color cross-check",
          `${property} implies ${colorAttribute}, the context says ${labelWords.join("/")} (no recipe binding)`,
        );
    }
    if (roles.length > 1 && ctx.holdColorSplit)
      return judgement(
        "color split",
        "held (--hold-color-split): splitting an ambiguous group raises the same-pin-set baseline",
      );
    const next = (roles.length ? roles : [colorAttribute]).map(
      (attribute, i) => {
        const copy = {
          ...structuredClone(record),
          scope: { ...scope, property: "color", attribute },
        };
        if (i) copy.uuid = newUuid(copy, ctx);
        return copy;
      },
    );
    return out(
      "mechanical",
      next.length > 1 ? "color split" : "color attribute",
      [
        `${property} -> color + attribute ${next.map((n) => n.scope.attribute).join(" + ")}`,
        ...notes,
      ],
      next,
    );
  }

  if (
    property === "color" &&
    scope.attribute &&
    !(record.legacyKey && !ctx.legacyKey)
  ) {
    const roles = recipeRoles(record, ctx);
    if (roles.length && !(roles.length === 1 && roles[0] === scope.attribute))
      return judgement(
        "color role",
        `attribute ${scope.attribute}, the recipe props that bind it need ${roles.join(" and ")}`,
      );
  }

  if (
    isTypographyComposite(ctx.tokens.get(record.$ref)) &&
    property !== TYPE_STYLE &&
    record.value === undefined &&
    !(record.legacyKey && !ctx.legacyKey)
  ) {
    return out(
      "mechanical",
      "type-style",
      [
        `${property || "(none)"} -> ${TYPE_STYLE}: the $ref is a typography composite`,
      ],
      [{ ...record, scope: { ...scope, property: TYPE_STYLE } }],
    );
  }

  const color = property === "color" && !scope.attribute;
  const genericEdge =
    scope.between?.from === "edge" || scope.between?.to === "edge";
  const fused = hasStructure(property, parts);
  if (!color && !fused && !genericEdge) {
    return out("ok", "", ctx.terms.has(property) ? [] : ["non-term property"]);
  }
  if (record.legacyKey && !ctx.legacyKey) return out("skipped", "legacyKey");
  if (record.value !== undefined && record.$ref === undefined)
    return out("skipped", "own value");

  const label =
    `${record.context ?? ""} ${(record.contextRole ?? []).join(" ")}`.toLowerCase();

  if (color) {
    const fromRecipe = recipeRoles(record, ctx);
    const noRecipe = !ctx.recipes?.has(scope.component);
    const fromContext = contextAttributes(label);
    const kind = ctx.partKinds?.get(scope.component)?.[scope.part];
    const fromPart = ["text", "icon"].includes(kind) ? ["content"] : [];
    const object = ctx.tokens.get(record.$ref)?.name?.object;
    const fromOverride = ATTRIBUTE_OVERRIDES[record.uuid]
      ? [ATTRIBUTE_OVERRIDES[record.uuid]]
      : [];
    const fromObject = ATTRIBUTE_ORDER.includes(object) ? [object] : [];
    const [source, attributes] = fromRecipe.length
      ? ["recipe", fromRecipe]
      : fromContext.length
        ? ["context", fromContext]
        : fromPart.length
          ? ["part", fromPart]
          : fromOverride.length
            ? ["override", fromOverride]
            : fromObject.length
              ? ["token object", fromObject]
              : [null, []];
    if (!source)
      return judgement(
        "color no signal",
        "no recipe binding, no background/border/shadow in the context, the part is not text or icon, and the token object is not an attribute" +
          (object ? ` (object ${object})` : ""),
      );
    if (
      source !== "recipe" &&
      fromRecipe.length === 0 &&
      attributes.length > 1 &&
      !/background (and|&|\/) border/.test(label)
    )
      return judgement(
        "color ambiguous",
        `context names ${attributes.join(" and ")}`,
      );
    if (
      source === "context" &&
      fromPart.length &&
      !attributes.includes(fromPart[0])
    )
      return judgement(
        "color ambiguous",
        `context says ${attributes.join("/")}, the part is ${kind}`,
      );
    if (attributes.some((a) => !ctx.attributes.has(a)))
      return judgement(
        "color split",
        `${attributes.join("/")} is not an attribute`,
      );
    if (attributes.length > 1 && ctx.holdColorSplit)
      return judgement(
        "color split",
        "held (--hold-color-split): splitting an ambiguous group raises the same-pin-set baseline",
      );
    const [first, ...more] = attributes;
    const next = [{ ...record, scope: { ...scope, attribute: first } }];
    for (const attribute of more) {
      const copy = {
        ...structuredClone(record),
        scope: { ...scope, attribute },
      };
      copy.uuid = newUuid(copy, ctx);
      next.push(copy);
    }
    return out(
      "mechanical",
      more.length ? "color split" : "color attribute",
      [`from ${source}`, ...(noRecipe ? ["no recipe"] : [])],
      next,
    );
  }

  const next = structuredClone(record);
  const s = next.scope;
  const notes = [];
  let rule = [];
  let base = property;
  let twinBetween = null;

  const sizeMatch = base.match(
    /^(.*?)-(50|75|100|200|300|small|medium|large|extra-large)$/,
  );
  let size = null;
  if (sizeMatch) {
    base = sizeMatch[1];
    size = SIZE[sizeMatch[2]];
    const token = ctx.tokens.get(record.$ref);
    if (isScriptToken(token)) {
      return judgement(
        "script token",
        `${token.name.legacyKey ?? token.name.property}: a script-specific token is never pinned by size (it would outrank its unpinned latin siblings)`,
      );
    }
    const tokenSize = token?.name?.size;
    if (tokenSize && tokenSize !== size) {
      return judgement(
        "size",
        `suffix ${sizeMatch[2]} is ${size}, token size is ${tokenSize}`,
      );
    }
    if (!optionHas(ctx.component, "size", size)) {
      if (sizeMatch[2] === "50") {
        return judgement(
          "size",
          `-50 (${size}) and the component has no ${size}; proposed: drop the suffix (no pin)`,
        );
      }
      notes.push(`size ${size} not declared: suffix dropped`);
      size = null;
    }
    if (size) {
      if (s.options?.size !== undefined && s.options.size !== size) {
        return judgement("size", `already pins size ${s.options.size}`);
      }
      s.options = { ...s.options, size };
      rule.push("size");
    } else rule.push("size dropped");
  }

  for (const m of MODIFIERS) {
    if (!m.re.test(base)) continue;
    if (!optionHas(ctx.component, m.option, m.value)) {
      return judgement(
        "modifier",
        `${m.option}=${m.value} is not an option of ${ctx.component.name}`,
      );
    }
    if (
      s.options?.[m.option] !== undefined &&
      s.options[m.option] !== m.value
    ) {
      return judgement(
        "modifier",
        `already pins ${m.option}=${s.options[m.option]}`,
      );
    }
    s.options = { ...s.options, [m.option]: m.value };
    rule.push("modifier");
  }

  if (genericEdge) {
    const axis = edgeAxis(label, ctx.tokens.get(record.$ref));
    if (!axis)
      return judgement(
        "edge",
        "no start/end or top/bottom in the context, and the token is not padding-horizontal/vertical",
      );
    const [first, second] = axis;
    const other =
      scope.between.from === "edge" ? scope.between.to : scope.between.from;
    if (!other || other === "edge")
      return judgement("edge", "both endpoints are edge");
    s.between = { from: first, to: other };
    twinBetween = { from: other, to: second };
    rule.push("edge split");
  }

  if (fused) {
    let newProperty;
    if (s.between) {
      if (!SPACING.test(base))
        return judgement(
          "spacing",
          `${property} has between but is not a spacing name`,
        );
      newProperty = "space-between";
      rule.push("spacing");
    } else if (/(^|-)to-/.test(base) || /-to-/.test(base)) {
      return judgement(
        "between",
        `${property}: X-to-Y without between; endpoints to be resolved by hand`,
      );
    } else {
      const kw =
        /\bmin(imum)?[ -](width|height)\b/.exec(label) ??
        /\bmax(imum)?[ -](width|height)\b/.exec(label);
      const stripped = base.replace(/^component-/, "");
      const tokenProperty = ctx.tokens.get(record.$ref)?.name?.property;
      if (kw) {
        newProperty = `${kw[0].startsWith("min") ? "minimum" : "maximum"}-${kw[kw.length - 1]}`;
        rule.push("constraint");
      } else if (ctx.terms.has(stripped)) {
        newProperty = stripped;
        rule.push("name base");
      } else if (tokenProperty && ctx.terms.has(tokenProperty)) {
        newProperty = tokenProperty;
        rule.push("token property");
      } else
        return judgement(
          "property",
          `${property}: base is not a registered term`,
        );
    }
    if (!ctx.terms.has(newProperty))
      return judgement("property", `${newProperty} is not a registered term`);
    const roles = (record.contextRole ?? []).filter((r) => !parts.includes(r));
    const agree = (r) =>
      r === newProperty ||
      (newProperty === "space-between" &&
        ["spacing", "padding", "gap", "icon"].includes(r)) ||
      newProperty.endsWith(r) ||
      (newProperty === "size" && r === "icon");
    if (roles.length && !roles.some(agree)) {
      return judgement(
        "role",
        `contextRole ${roles.join("/")} disagrees with ${newProperty}`,
      );
    }
    s.property = newProperty;
    if (!s.part) {
      const role = (record.contextRole ?? []).find((r) => parts.includes(r));
      if (!role) return judgement("part", `${property}: no part`);
      s.part = role;
      rule.push("part");
    }
  }
  const result = [next];
  if (twinBetween) {
    const twin = structuredClone(next);
    twin.scope.between = twinBetween;
    twin.uuid = newUuid(twin, ctx);
    result.push(twin);
  }
  return out("mechanical", rule.join(" + "), notes, result);
}

export function loadContext(dir) {
  const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
  const list = (d) =>
    readdirSync(join(dir, d))
      .filter((f) => f.endsWith(".json"))
      .sort();
  const components = new Map(
    list("components").map((f) => [
      f.slice(0, -5),
      readJson(join(dir, "components", f)),
    ]),
  );
  const tokens = new Map();
  for (const f of list("tokens"))
    for (const t of readJson(join(dir, "tokens", f))) tokens.set(t.uuid, t);
  const ids = (f) =>
    new Set(readJson(join(dir, "registry", f)).values.map((v) => v.id));
  const recipes = new Map();
  const partKinds = new Map();
  for (const f of existsSync(join(dir, "visuals")) ? list("visuals") : []) {
    const v = readJson(join(dir, "visuals", f));
    recipes.set(v.component, recipeBindings(v));
    partKinds.set(
      v.component,
      Object.fromEntries(
        Object.entries(v.parts ?? {}).map(([n, p]) => [n, p.kind]),
      ),
    );
  }
  return {
    components,
    recipes,
    partKinds,
    tokens,
    terms: ids("property-terms.json"),
    attributes: ids("attributes.json"),
    files: list("relationships"),
  };
}

const sizeOf = (r, ctx) => {
  const token = ctx.tokens.get(r.$ref);
  const size = token?.name?.size;
  return !isScriptToken(token) && optionHas(ctx.component, "size", size)
    ? size
    : null;
};

/** Pins options.size from the token on records that would otherwise share one identity. */
function pinTies(records, results, ctx) {
  const groups = new Map();
  results.forEach((res, i) => {
    if (res.status !== "ok" && res.status !== "mechanical") return;
    for (const r of res.next ?? [records[i]]) {
      const sc = r.scope;
      if (
        r.value !== undefined ||
        sc.options?.size !== undefined ||
        sc.property === TYPE_STYLE
      )
        continue;
      const k = canon({ ...sc, component: undefined });
      groups.set(k, [
        ...(groups.get(k) ?? []),
        { i, r, changed: res.status === "mechanical" },
      ]);
    }
  });
  for (const members of groups.values()) {
    const sizes = members.map(({ r }) => sizeOf(r, ctx));
    // One record per size: desktop/mobile pairs are told apart by the token's scale already.
    if (
      members.length < 2 ||
      sizes.some((z) => !z) ||
      new Set(sizes).size < members.length ||
      !members.some(({ r, changed }) => changed || r.scope.between)
    )
      continue;
    members.forEach(({ i, r }, j) => {
      const res = results[i];
      if (res.status === "ok") {
        res.next = [structuredClone(records[i])];
        res.status = "mechanical";
        res.rule = "size from token";
        res.notes = [];
        r = res.next[0];
      } else if (!res.rule.includes("size from token")) {
        res.rule += " + size from token";
      }
      r.scope.options = { ...r.scope.options, size: sizes[j] };
    });
  }
}

/** Plans a whole file; marks records that become exact duplicates of another live record. */
export function planFile(
  records,
  name,
  base,
  legacyKey = false,
  holdColorSplit = false,
  split = false,
) {
  const component = base.components.get(name) ?? { name };
  const used = new Set(records.map((r) => r.uuid));
  const ctx = {
    ...base,
    component,
    file: `${name}.json`,
    legacyKey,
    holdColorSplit,
    split,
    used,
  };
  const results = records.map((r) =>
    isLive(r)
      ? plan(r, ctx)
      : { status: "deprecated", rule: "", notes: [], next: null },
  );
  pinTies(records, results, ctx);
  const after = new Map();
  results.forEach((res, i) => {
    for (const r of res.next ?? (isLive(records[i]) ? [records[i]] : [])) {
      const k = `${canon(r.scope)}|${r.context ?? ""}|${r.$ref ?? canon(r.value)}`;
      after.set(k, [...(after.get(k) ?? []), i]);
    }
  });
  for (const idx of after.values()) {
    if (idx.length < 2) continue;
    for (const i of new Set(idx.slice(1))) {
      if (results[i].status === "mechanical")
        results[i].notes.push(
          "duplicate after decomposition: run dedupe-relationship-records.mjs",
        );
    }
  }
  return results;
}

/** `canon` with arrays read as sets (order and repeats ignored), as canonical_options in status.rs. */
export const canonUnordered = (v) =>
  v && typeof v === "object"
    ? Array.isArray(v)
      ? `[${[...new Set(v.map(canonUnordered))].sort().join(",")}]`
      : `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canonUnordered(v[k])}`)
          .join(",")}}`
    : JSON.stringify(v);

/**
 * The one place that defines the identity `design-data status` counts collisions on (status.rs):
 * property, attribute, part, between, ordinal and `options` (canonical_options: keys sorted,
 * arrays as sets, `from` and `to` left out). `between` falls back to `options.from/to`.
 */
export function identityKey(scope) {
  const s = scope ?? {};
  const o = s.options;
  const between =
    s.between ??
    (o?.from !== undefined || o?.to !== undefined
      ? `${canon(o.from ?? null)}->${canon(o.to ?? null)}`
      : null);
  return canon([
    s.property ?? "",
    s.attribute ?? null,
    s.part ?? null,
    between,
    s.ordinal ?? null,
    canonUnordered(
      Object.fromEntries(
        Object.entries(o ?? {}).filter(([k]) => k !== "from" && k !== "to"),
      ),
    ),
  ]);
}

/**
 * Collisions over live records with a `$ref`: an identity key that carries more than one distinct
 * `context`. Returns [{ key, contexts, uuids }].
 */
export function identityCollisions(records) {
  const groups = new Map();
  for (const r of records) {
    if (!isLive(r) || r.$ref === undefined) continue;
    const k = identityKey(r.scope);
    const g = groups.get(k) ?? { key: k, contexts: new Set(), uuids: [] };
    g.contexts.add(r.context ?? null);
    g.uuids.push(r.uuid);
    groups.set(k, g);
  }
  return [...groups.values()]
    .filter((g) => g.contexts.size > 1)
    .map((g) => ({ ...g, contexts: [...g.contexts] }));
}

const collisionSig = (g) => `${g.key}|${canon([...g.contexts].sort())}`;

/** Projected collisions that are not already present: a different key or context set, not a count. */
export function newCollisions(now, projected) {
  const seen = new Set(now.map(collisionSig));
  return projected.filter((g) => !seen.has(collisionSig(g)));
}

/** The records a plan leaves in the file: replacements for mechanical rows, the rest untouched. */
export const plannedRecords = (rows) =>
  rows.flatMap((r) => (r.status === "mechanical" ? r.next : [r.record]));

export function totals(rows) {
  const t = {};
  for (const r of rows) {
    const k =
      r.status === "mechanical"
        ? "mechanical"
        : r.status === "judgement"
          ? "judgement"
          : r.status === "held"
            ? "held (1454)"
            : r.status === "skipped"
              ? `skipped (${r.rule})`
              : null;
    if (k) t[k] = (t[k] ?? 0) + 1;
    if (r.status === "mechanical")
      for (const rule of r.rule.split(" + "))
        t[`  rule: ${rule}`] = (t[`  rule: ${rule}`] ?? 0) + 1;
    if (r.status === "judgement")
      t[`  judgement: ${r.rule}`] = (t[`  judgement: ${r.rule}`] ?? 0) + 1;
    if (r.notes.some((n) => n === "non-term property"))
      t["non-term property (not changed)"] =
        (t["non-term property (not changed)"] ?? 0) + 1;
    if (r.notes.some((n) => n.startsWith("duplicate")))
      t["duplicate after decomposition"] =
        (t["duplicate after decomposition"] ?? 0) + 1;
  }
  return t;
}

/** Per family: how many color records get which attribute; then the split, ambiguous and no-signal lists. */
function printColorReport(rows) {
  const color = rows.filter(
    (r) => r.rule.startsWith("color") || r.rule === "multi-role",
  );
  if (!color.length) return;
  const byFamily = new Map();
  for (const r of color.filter((r) => r.status === "mechanical"))
    for (const n of r.next) {
      const c = byFamily.get(r.name) ?? {};
      c[n.scope.attribute] = (c[n.scope.attribute] ?? 0) + 1;
      byFamily.set(r.name, c);
    }
  console.log("\nColor attribute by family:");
  for (const [name, c] of [...byFamily].sort())
    console.log(
      `  ${name}: ${Object.entries(c)
        .map(([a, n]) => `${a} ${n}`)
        .join(", ")}`,
    );
  const list = (title, rule) => {
    const rs = color.filter((r) => r.rule === rule);
    console.log(`\n${title}: ${rs.length}`);
    for (const r of rs)
      console.log(
        `  ${r.name} ${r.record.uuid?.slice(0, 8)} part ${r.record.scope.part ?? "-"} "${r.record.context ?? ""}"${r.notes.length ? ` (${r.notes.join("; ")})` : ""}`,
      );
  };
  const splits = color.filter((r) => r.rule === "color split" && r.next);
  console.log(`\nMulti-role records to split: ${splits.length}`);
  for (const r of splits)
    console.log(
      `  ${r.name} ${r.record.uuid?.slice(0, 8)} part ${r.record.scope.part ?? "-"} -> ${r.next.map((n) => n.scope.attribute).join(" + ")} (${r.notes.join("; ")})`,
    );
  const withNote = (p) =>
    color.filter((r) => r.status === "mechanical" && r.notes.some(p));
  console.log(
    `\nRecords whose attribute the recipe changed: ${withNote((n) => n.startsWith("recipe changed")).length}`,
  );
  console.log(
    `Color records of components without a recipe (inferred from the context): ${withNote((n) => n === "no recipe").length}`,
  );
  list(
    "Multi-role (recipe binds two roles; not written, --split plans it)",
    "multi-role",
  );
  list("Context disagrees (not written)", "color cross-check");
  list("Ambiguous", "color ambiguous");
  list("No signal", "color no signal");
  list("Attribute disagrees with the recipe (not written)", "color role");
}

/** Projected colliding identities per family, and the groups of those that would be new. */
function printCollisionReport(collisions, log = console.log) {
  log("\nColliding identities (now -> projected):");
  for (const c of collisions)
    log(
      `  ${c.name}: ${c.now} -> ${c.projected.length}${c.introduced ? " (collision: judgement, --write refuses this family)" : ""}`,
    );
  for (const c of collisions.filter((x) => x.introduced))
    for (const g of c.added)
      log(
        `  ${c.name} ${g.key} contexts ${JSON.stringify(g.contexts)} records ${g.uuids.map((u) => u?.slice(0, 8)).join(" ")}`,
      );
}

function main() {
  const args = process.argv.slice(2);
  const flag = (f) => args.includes(f);
  const family = args.includes("--family")
    ? args[args.indexOf("--family") + 1].split(",")
    : null;
  const dir = resolve(
    args.filter(
      (a, i) => !a.startsWith("--") && args[i - 1] !== "--family",
    )[0] ?? join(here, ".."),
  );
  const write = flag("--write");
  if (write && flag("--split")) {
    console.error(
      "--split is a plan only: no render-neutral write is proven for multi-role records (see the header); use --report --split",
    );
    process.exit(2);
  }
  const check = flag("--check");
  const base = loadContext(dir);
  const all = [];
  let pending = 0;
  const collisions = [];
  for (const f of base.files) {
    const name = f.slice(0, -5);
    if (family && !family.includes(name)) continue;
    const path = join(dir, "relationships", f);
    const records = JSON.parse(readFileSync(path, "utf8"));
    const results = planFile(
      records,
      name,
      base,
      flag("--legacy-key"),
      flag("--hold-color-split"),
      flag("--split"),
    );
    const rows = results.map((res, i) => ({
      name,
      record: records[i],
      ...res,
    }));
    all.push(...rows);
    pending += rows.filter((r) => r.status === "mechanical").length;
    const now = identityCollisions(records);
    const projected = identityCollisions(plannedRecords(rows));
    const added = newCollisions(now, projected);
    const introduced = added.length > 0;
    collisions.push({ name, now: now.length, projected, added, introduced });
    if (introduced && write && rows.some((r) => r.status === "mechanical")) {
      console.error(
        `refused ${name}: ${added.length} new colliding identities (${now.length} now, ${projected.length} projected); the records differ by context`,
      );
      pending -= rows.filter((r) => r.status === "mechanical").length;
      process.exitCode = 1;
    } else if (write && rows.some((r) => r.status === "mechanical")) {
      const next = plannedRecords(rows);
      writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
    }
  }
  if (!flag("--totals") && !check) {
    console.log(
      "| family | uuid | old | new | rule |\n| --- | --- | --- | --- | --- |",
    );
    for (const r of all.filter(
      (x) =>
        ["mechanical", "judgement", "held", "skipped"].includes(x.status) &&
        x.rule,
    )) {
      const sc = r.record.scope;
      const old = `${sc.property}${sc.between ? ` {${sc.between.from},${sc.between.to}}` : ""}${sc.attribute ? ` [${sc.attribute}]` : ""}`;
      const nw = (r.next ?? [])
        .map(
          (n) =>
            `${n.scope.property}${n.scope.between ? ` {${n.scope.between.from},${n.scope.between.to}}` : ""}${n.scope.attribute ? ` [${n.scope.attribute}]` : ""}${n.scope.options ? ` ${JSON.stringify(n.scope.options)}` : ""}`,
        )
        .join(" + ");
      console.log(
        `| ${r.name} | ${r.record.uuid?.slice(0, 8)} | ${old} | ${r.status === "mechanical" ? nw : `**${r.status}**`} | ${r.rule}${r.notes.length ? ` (${r.notes.join("; ")})` : ""} |`,
      );
    }
  }
  console.log(
    `\nTotals${family ? ` (${family.join(", ")})` : " (all families)"}:`,
  );
  for (const [k, v] of Object.entries(totals(all)).sort())
    console.log(`  ${k}: ${v}`);
  if (!check) printColorReport(all);
  if (!check) printCollisionReport(collisions);
  else {
    const bad = all.filter((r) => r.rule === "color role");
    if (bad.length)
      console.error(
        `${bad.length} color records disagree with their recipe:\n${bad.map((r) => `  ${r.name} ${r.record.uuid?.slice(0, 8)} ${r.notes.join("; ")}`).join("\n")}`,
      );
  }
  console.log(
    write ? `wrote ${pending} records` : `${pending} records to change`,
  );
  if (check && collisions.some((c) => c.introduced))
    printCollisionReport(
      collisions.filter((c) => c.introduced),
      console.error,
    );
  if (check && (pending || collisions.some((c) => c.introduced)))
    process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
