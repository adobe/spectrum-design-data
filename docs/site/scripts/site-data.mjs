// Copyright 2026 Adobe. All rights reserved.
// Pure builders for token, component, usage, and search indexes.

export const FOUNDATION_TIERS = {
  "color-palette.json": "palette",
  "semantic-color-palette.json": "semantic",
  "color-aliases.json": "alias",
  "layout.json": "layout",
  "typography.json": "typography",
  "icons.json": "icons",
};

const KIND_BY_SCHEMA = {
  "color.json": "color",
  "dimension.json": "dimension",
  "multiplier.json": "number",
  "opacity.json": "number",
  "angle.json": "number",
  "gradient-stop.json": "number",
  "font-size.json": "typography",
  "font-family.json": "typography",
  "font-weight.json": "typography",
  "font-style.json": "typography",
  "text-transform.json": "typography",
  "typography.json": "typography",
  "alignment.json": "typography",
  "drop-shadow.json": "shadow",
};

const CONTEXTS = [
  ["light", "desktop"],
  ["dark", "desktop"],
  ["light", "mobile"],
  ["dark", "mobile"],
];

const ALIAS = /^\{([^}]+)\}$/;

export function tokenJobOf(name, kind) {
  if (kind === "color") return "color";
  if (kind === "typography") return "typography";
  if (kind === "shadow") return "shadow";
  if (kind === "number") {
    if (name.includes("line-height") || name.includes("margin"))
      return "typography";
    if (name.includes("corner-radius")) return "shape";
    if (
      name.includes("width") ||
      name.includes("aspect-ratio") ||
      name.includes("orientation")
    )
      return "space";
    return "opacity";
  }
  if (
    name.includes("corner-radius") ||
    name.includes("border-width") ||
    name.includes("thickness") ||
    name.includes("outline-width") ||
    name.includes("rounding")
  ) {
    return "shape";
  }
  if (name.includes("letter-spacing") || name.includes("line-height"))
    return "typography";
  return "space";
}

export function toHex(value) {
  const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(
    String(value),
  );
  if (!match) return undefined;
  const hex = match
    .slice(1, 4)
    .map((n) => Number(n).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  if (match[4] === undefined || Number(match[4]) === 1) return `#${hex}`;
  return `#${hex}${Math.round(Number(match[4]) * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase()}`;
}

function formatValue(value) {
  if (value && typeof value === "object") {
    return Object.entries(value)
      .map(
        ([key, part]) =>
          `${key} ${typeof part === "object" ? JSON.stringify(part) : part}`,
      )
      .join(", ");
  }
  return String(value);
}

function resolveMaybeAlias(all, raw, colorScheme, scale, axes) {
  if (typeof raw === "string") {
    const match = ALIAS.exec(raw);
    if (match) {
      const target = match[1];
      const res = resolveToken(all, target, colorScheme, scale);
      for (const a of res.axes) axes.add(a);
      return { value: String(res.value), token: target };
    }
  }
  return { value: String(raw) };
}

// Follows `{alias}` references for one color scheme and scale, including composite drop shadows
// and composite typography objects.
export function resolveToken(all, name, colorScheme, scale) {
  const chain = [];
  const axes = new Set();
  let current = name;
  for (let hop = 0; hop < 20; hop++) {
    const entry = all[current];
    if (!entry) return { chain, axes, value: undefined, schema: undefined };
    chain.push(current);
    let node = entry;
    if (entry.sets) {
      const axis = "light" in entry.sets ? "color" : "scale";
      axes.add(axis);
      node = entry.sets[axis === "color" ? colorScheme : scale];
      // A color set without this scheme (most sets have no wireframe) has no value for it.
      if (!node) return { chain, axes, value: undefined, schema: undefined };
    }
    const match =
      typeof node.value === "string" ? ALIAS.exec(node.value) : null;
    if (!match) {
      const schema = node.$schema?.split("/").pop();
      if (schema === "drop-shadow.json" && Array.isArray(node.value)) {
        const shadow = node.value.map((layer) => {
          const x = resolveMaybeAlias(
            all,
            layer.x,
            colorScheme,
            scale,
            axes,
          ).value;
          const y = resolveMaybeAlias(
            all,
            layer.y,
            colorScheme,
            scale,
            axes,
          ).value;
          const blur = resolveMaybeAlias(
            all,
            layer.blur,
            colorScheme,
            scale,
            axes,
          ).value;
          const spread = resolveMaybeAlias(
            all,
            layer.spread,
            colorScheme,
            scale,
            axes,
          ).value;
          const colorRes = resolveMaybeAlias(
            all,
            layer.color,
            colorScheme,
            scale,
            axes,
          );
          const hex = toHex(colorRes.value);
          return {
            x,
            y,
            blur,
            spread,
            color: colorRes.value,
            ...(hex ? { hex } : {}),
            ...(colorRes.token ? { colorToken: colorRes.token } : {}),
          };
        });
        const css = shadow
          .map((l) => `${l.x} ${l.y} ${l.blur} ${l.spread} ${l.color}`)
          .join(", ");
        return { chain, axes, value: css, schema, shadow };
      }
      if (
        schema === "typography.json" &&
        node.value &&
        typeof node.value === "object" &&
        !Array.isArray(node.value)
      ) {
        const fontFamily = resolveMaybeAlias(
          all,
          node.value.fontFamily,
          colorScheme,
          scale,
          axes,
        );
        const fontSize = resolveMaybeAlias(
          all,
          node.value.fontSize,
          colorScheme,
          scale,
          axes,
        );
        const fontWeight = resolveMaybeAlias(
          all,
          node.value.fontWeight,
          colorScheme,
          scale,
          axes,
        );
        const letterSpacing = resolveMaybeAlias(
          all,
          node.value.letterSpacing,
          colorScheme,
          scale,
          axes,
        );
        const lineHeight = resolveMaybeAlias(
          all,
          node.value.lineHeight,
          colorScheme,
          scale,
          axes,
        );
        const typeStyle = {
          fontFamily,
          fontSize,
          fontWeight,
          letterSpacing,
          lineHeight,
        };
        const summary = `${fontSize.value} size, ${lineHeight.value} line height, ${fontWeight.value}, ${fontFamily.value}`;
        return { chain, axes, value: summary, schema, typeStyle };
      }
      return { chain, axes, value: node.value, schema };
    }
    current = match[1];
  }
  return { chain, axes, value: undefined, schema: undefined };
}

// files: { [fileName]: { [tokenName]: entry } } from the canonical legacy projection.
export function buildTokens(files, swcVars) {
  const all = {};
  const fileOf = {};
  for (const [file, tokens] of Object.entries(files)) {
    for (const [name, entry] of Object.entries(tokens)) {
      all[name] = entry;
      fileOf[name] = file;
    }
  }
  const names = Object.keys(all).sort();
  const entries = names.map((name) => {
    const entry = all[name];
    const resolved = CONTEXTS.map(([cs, sc]) =>
      resolveToken(all, name, cs, sc),
    );
    const axes = new Set(resolved.flatMap((r) => [...r.axes]));
    const pick = (r) => {
      const value = formatValue(r.value);
      const hex = toHex(value);
      return {
        value,
        ...(hex ? { hex } : {}),
        chain: r.chain.slice(1),
        ...(r.shadow ? { shadow: r.shadow } : {}),
        ...(r.typeStyle ? { typeStyle: r.typeStyle } : {}),
      };
    };
    const modes = {};
    if (axes.has("color")) {
      modes.light = pick(resolved[0]);
      modes.dark = pick(resolved[1]);
    }
    if (axes.has("scale")) {
      modes.desktop = pick(resolved[0]);
      modes.mobile = pick(resolved[2]);
    }
    if (axes.size === 0) modes.any = pick(resolved[0]);
    // Wireframe is a third color value upstream keeps for mockups and specs, not a page theme.
    const wireframe = axes.has("color")
      ? resolveToken(all, name, "wireframe", "desktop")
      : undefined;
    const schema = resolved[0].schema;
    const kind = KIND_BY_SCHEMA[schema] ?? "dimension";
    const token = {
      name,
      tier: FOUNDATION_TIERS[fileOf[name]] ?? "component",
      kind,
      job: tokenJobOf(name, kind),
      modes,
    };
    const type = entry.$schema
      ?.split("/")
      .pop()
      ?.replace(/\.json$/, "");
    if (type) token.type = type;
    if (wireframe?.value !== undefined) token.wireframe = pick(wireframe);
    if (entry.component) token.component = entry.component;
    if (entry.private) token.private = true;
    if (entry.description) token.description = entry.description;
    if (swcVars?.has(name)) token.swcVar = true;
    if (entry.deprecated) {
      token.deprecated = {};
      if (entry.deprecated_comment)
        token.deprecated.note = entry.deprecated_comment;
      if (entry.renamed) token.deprecated.renamed = entry.renamed;
    }
    return token;
  });
  return { all, entries };
}

// Maps every uuid in the token source (top level and per mode) to its token name.
export function uuidIndex(all) {
  const map = new Map();
  for (const [name, entry] of Object.entries(all)) {
    if (entry.uuid) map.set(entry.uuid, name);
    for (const set of Object.values(entry.sets ?? {}))
      if (set.uuid) map.set(set.uuid, name);
  }
  return map;
}

function extractAliasRefs(value, out) {
  if (typeof value === "string") {
    const m = ALIAS.exec(value);
    if (m) out.add(m[1]);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) extractAliasRefs(item, out);
    return;
  }
  if (value && typeof value === "object") {
    for (const part of Object.values(value)) extractAliasRefs(part, out);
  }
}

// relationshipFiles: arrays from packages/design-data/relationships/.
export function buildUsage(all, relationshipFiles) {
  const byUuid = uuidIndex(all);
  const usage = {};
  const seen = new Set();
  const unmatched = [];
  let live = 0;
  for (const records of relationshipFiles) {
    for (const record of records) {
      if (record.lifecycle?.deprecatedIn || !record.$ref) continue;
      live++;
      const name = byUuid.get(record.$ref);
      if (!name) {
        unmatched.push({
          component: record.scope?.component,
          context: record.context,
          ref: record.$ref,
        });
        continue;
      }
      const use = { component: record.scope.component };
      if (record.scope.part) use.part = record.scope.part;
      use.context = record.context ?? record.scope.property;
      use.property = record.scope.property;
      if (record.scope.options && Object.keys(record.scope.options).length)
        use.options = record.scope.options;
      const key = `${name}|${JSON.stringify(use)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      (usage[name] ??= { usedBy: [], referencedBy: [] }).usedBy.push(use);
    }
  }
  for (const [name, entry] of Object.entries(all)) {
    const values = entry.sets
      ? Object.values(entry.sets).map((s) => s.value)
      : [entry.value];
    const targets = new Set();
    for (const v of values) extractAliasRefs(v, targets);
    for (const target of targets)
      (usage[target] ??= { usedBy: [], referencedBy: [] }).referencedBy.push(
        name,
      );
  }
  for (const entry of Object.values(usage)) entry.referencedBy.sort();
  const sorted = Object.fromEntries(
    Object.entries(usage).sort(([a], [b]) => a.localeCompare(b)),
  );
  return { usage: sorted, live, unmatched };
}

const TOKEN_TERM_REGISTRIES = [
  ["color-roles.json", "role"],
  ["color-families.json", "family"],
  ["token-objects.json", "object"],
  ["property-terms.json", "property"],
  ["states.json", "state"],
  ["sizes.json", "size"],
  ["structures.json", "structure"],
  ["token-terminology.json", "concept"],
  ["glossary.json", "concept"],
];

// Compact glossary dictionary for token name anatomy popovers, grounded in pinned registry files.
export function buildTokenTerms(registry) {
  const terms = {};
  for (const [file, category] of TOKEN_TERM_REGISTRIES) {
    const data = registry[file];
    if (!data?.values) continue;
    const source = `registry/${file}`;
    for (const item of data.values) {
      const description = item.description ?? item.definition?.description;
      if (!item.id || !description) continue;
      const record = {
        label: item.label ?? item.id,
        description,
        category,
        source,
      };
      if (!(item.id in terms)) terms[item.id] = record;
      if (item.tokenName && !(item.tokenName in terms))
        terms[item.tokenName] = record;
      for (const alias of item.aliases ?? []) {
        const key = String(alias).toLowerCase().replace(/\s+/g, "-");
        if (key && !(key in terms)) terms[key] = record;
      }
    }
  }
  return Object.fromEntries(
    Object.entries(terms).sort(([a], [b]) => a.localeCompare(b)),
  );
}

// declarations: component JSON files; catalog: sdk/wasm-visual/catalog.json;
// visuals: { [componentName]: visual recipe JSON } from packages/design-data/visuals/.
export function buildComponents(declarations, catalog, visuals = {}) {
  const visual = new Map(catalog.components.map((c) => [c.name, c]));
  return declarations
    .map((d) => {
      const engine = visual.get(d.name);
      const compiled = catalog.compiled?.[d.name];
      const notVisual = visuals[d.name]?.notVisual;
      const documentationUrl = d.meta?.documentationUrl;
      const component = {
        name: d.name,
        displayName: d.displayName,
        description: d.description,
        category: d.meta?.category ?? "other",
        ...(documentationUrl ? { documentationUrl } : {}),
        options: d.options ?? {},
        states: (d.states ?? []).map((s) => s.name),
        anatomy: (d.anatomy ?? []).map((a) => ({
          name: a.name,
          description: a.description,
          ...(a.presentIn ? { presentIn: a.presentIn } : {}),
        })),
        hasVisual: Boolean(engine?.hasVisual && compiled),
      };
      if (d.accessibility) component.accessibility = d.accessibility;
      if (d.implementations)
        component.implementations = d.implementations.map(
          ({ platform, package: pkg, importPath, componentName }) => ({
            platform,
            package: pkg,
            importPath,
            componentName,
          }),
        );
      if (d.constraints) component.constraints = d.constraints;
      if (d.documentBlocks)
        component.guidelines = d.documentBlocks
          .filter((b) => b.type !== "purpose")
          .map((b) => ({ type: b.type, content: b.content }));
      if (d.lifecycle?.deprecatedIn) {
        component.lifecycle = {
          deprecatedIn: d.lifecycle.deprecatedIn,
          ...(d.lifecycle.deprecatedComment
            ? { deprecatedComment: d.lifecycle.deprecatedComment }
            : {}),
        };
      }
      if (d.subcomponent) component.subcomponent = true;
      if (d.slots?.length) {
        component.slots = d.slots.map((slot) => ({
          name: slot.name,
          ...(slot.description ? { description: slot.description } : {}),
          ...(slot.accepts?.length ? { acceptedComponents: slot.accepts } : {}),
        }));
      }
      if (engine?.usedIn) component.usedIn = engine.usedIn;
      if (notVisual?.length) component.notVisual = [...notVisual].sort();
      if (component.hasVisual) {
        component.sizeScale = compiled.sizeScale;
        component.optionDefaults = compiled.optionDefaults;
        component.variants = compiled.variants;
      }
      return component;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Words a doc should match beyond its title and detail; the variation lowercases and joins them.
const keys = (...parts) => {
  const words = parts.filter(Boolean).join(" ");
  return words ? { keys: words } : {};
};

// Data docs for global search. Token docs are built in the browser from tokens.json, so the token
// list ships once. registry: { [fileName]: { values: [{ id, label, description }] } }
export function buildSearch(components, usage, registry) {
  const docs = [];
  const byName = new Map(components.map((c) => [c.name, c]));
  for (const c of components) {
    docs.push({
      kind: "component",
      title: c.displayName,
      detail: c.description,
      ...keys(c.name, c.category),
      to: { scene: "component", component: c.name },
    });
    for (const part of c.anatomy) {
      docs.push({
        kind: "part",
        title: `${c.displayName} › ${part.name}`,
        detail: part.description,
        to: { scene: "component", component: c.name, part: part.name },
      });
    }
    for (const [option, spec] of Object.entries(c.options)) {
      const values = (spec.values ?? []).map((v) => v.value);
      docs.push({
        kind: "option",
        title: `${c.displayName} › ${option}`,
        detail: values.length ? values.join(", ") : spec.type,
        ...keys(spec.description),
        to: { scene: "component", component: c.name },
      });
    }
    for (const [i, block] of (c.guidelines ?? []).entries()) {
      const text =
        typeof block.content === "string"
          ? block.content
          : JSON.stringify(block.content);
      const [first, ...rest] = text.split("\n");
      docs.push({
        kind: "guideline",
        title: `${c.displayName}: ${first.slice(0, 90)}`,
        ...keys(first.slice(90), rest.join(" ")),
        to: { scene: "component", component: c.name, guideline: i },
      });
    }
  }
  const contexts = new Set();
  for (const entry of Object.values(usage)) {
    for (const use of entry.usedBy) {
      const key = `${use.component}|${use.context}`;
      if (contexts.has(key)) continue;
      contexts.add(key);
      const c = byName.get(use.component);
      docs.push({
        kind: "context",
        title: `${c?.displayName ?? use.component} › ${use.context}`,
        ...(use.part ? { detail: use.part } : {}),
        to: {
          scene: "component",
          component: use.component,
          ...(use.part ? { part: use.part } : {}),
        },
      });
    }
  }
  for (const [file, data] of Object.entries(registry)) {
    for (const v of data.values ?? []) {
      const description = v.description ?? v.definition?.description;
      docs.push({
        kind: "term",
        title: v.label ?? v.id,
        ...(description ? { detail: description } : {}),
        ...keys(v.id, ...(v.aliases ?? []), file.replace(".json", "")),
        to: { scene: "component", query: v.id },
      });
    }
  }
  return docs;
}
