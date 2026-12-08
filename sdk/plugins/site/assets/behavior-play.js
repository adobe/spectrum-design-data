// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Pure helpers for the explorer's live Behavior playground. DOM events become Session steps
// here and Session snapshots become text; the runner itself is `sdk/wasm-behavior`
// (`design_data_core::behavior`). No transition, guard or key binding is evaluated in this
// file: every state shown comes from a snapshot the runner returned.

import { altText, stepStates, stepText, words } from "./behavior-replay.js";

// `" "` is `Space` in the key bindings; modifiers prefix the key (`Control+Home`).
export const keyName = (e) => {
  const key = e.key === " " ? "Space" : e.key;
  const mods = [
    e.ctrlKey && key !== "Control" && "Control",
    e.altKey && key !== "Alt" && "Alt",
    e.shiftKey && key !== "Shift" && "Shift",
    e.metaKey && key !== "Meta" && "Meta",
  ].filter(Boolean);
  return [...mods, key].join("+");
};

const eachKeyboard = (node, f) => {
  if (!node || typeof node !== "object") return;
  for (const [k, v] of Object.entries(node)) {
    if (k === "keyboard" && Array.isArray(v)) v.forEach(f);
    else eachKeyboard(v, f);
  }
};

// Every key a platform's bindings file binds.
export const boundKeys = (bindings) => {
  const keys = new Set();
  eachKeyboard(bindings?.roles, (b) => keys.add(b.key));
  return keys;
};

// A key event as a Session step, or null when the platform binds no such key.
export const keyStep = (e, phase, keys) => {
  const key = keyName(e);
  return keys.has(key) ? { input: { key, phase } } : null;
};

export const pointerStep = (kind) =>
  ({
    enter: { intent: "pointer-enter" },
    leave: { intent: "pointer-leave" },
    down: { intent: "press-start" },
    up: { intent: "press-end" },
    cancel: { intent: "press-cancel" },
  })[kind];

// A pointer user moves focus too: only focus a keyboard moved there is `via: keyboard`.
export const focusStep = (keyboard) =>
  keyboard ? { intent: "focus", via: "keyboard" } : { intent: "focus" };
export const blurStep = () => ({ intent: "blur" });

// Leaving the drive area mid-press: the runner's `blur` does not end a press, and the key
// release or pointer release will not reach the area, so cancel the press first.
export const blurSteps = (held, pointerDown) => [
  ...(held.size || pointerDown ? [pointerStep("cancel")] : []),
  blurStep(),
];

// Held keys are tracked by physical key (`e.code`) with the name their keydown sent, so a
// modifier released first still releases the key that was pressed.
export const keyDown = (held, e, keys) => {
  const step = keyStep(e, "down", keys);
  if (step) held.set(e.code, step.input.key);
  return step;
};
export const keyUp = (held, e) => {
  const key = held.get(e.code);
  if (key === undefined) return null;
  held.delete(e.code);
  return { input: { key, phase: "up" } };
};

// The intents a contract answers: its transitions and those of the patterns it extends (and of a
// collection's item contracts).
export const intentsOf = (contract, patterns = [], items = []) => {
  const byName = new Map(patterns.map((p) => [p.pattern, p]));
  const seen = new Set();
  const out = new Set();
  const walk = (c) => {
    if (!c || seen.has(c)) return;
    seen.add(c);
    for (const t of c.transitions ?? []) if (t.on) out.add(t.on);
    for (const n of c.extends ?? []) walk(byName.get(n));
  };
  const inline = contract.collection?.item;
  [
    contract,
    ...items,
    ...(inline && typeof inline === "object" ? [inline] : []),
  ].forEach(walk);
  return [...out];
};

// Intents a button cannot send alone: a transition that adjusts "to position" reads the step's
// `position`, and a contract with `ranges` reads the step's `axis` for every adjust. Derived
// from the contract data, not from intent names.
export const paramIntents = (contract, patterns = [], items = []) => {
  const byName = new Map(patterns.map((p) => [p.pattern, p]));
  const seen = new Set();
  const out = new Set();
  const walk = (c, ranged) => {
    if (!c || seen.has(c)) return;
    seen.add(c);
    const needsAxis = ranged || c.ranges != null;
    for (const t of c.transitions ?? []) {
      const a = t.do?.adjust;
      if (t.on && a && (a.to === "position" || needsAxis)) out.add(t.on);
    }
    for (const n of c.extends ?? []) walk(byName.get(n), needsAxis);
  };
  [contract, ...items].forEach((c) => walk(c, false));
  return out;
};

// The buttons for the intents: `focus` has a keyboard and a pointer form.
export const intentButtons = (intents) =>
  intents.flatMap((intent) =>
    intent === "focus"
      ? [
          { label: "focus (keyboard)", step: focusStep(true) },
          { label: "focus (pointer)", step: focusStep(false) },
        ]
      : [{ label: intent, step: { intent } }],
  );

const asList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

// Rows of the keyboard map for the roles the contract's parts (and its items) carry, labeled
// with the platform ("Space (web)"). `bindings` is null on a platform with no key bindings.
export const keyRows = (file, bindings) => {
  if (!bindings) return [];
  const roles = new Set(Object.values(file.parts ?? {}).filter(Boolean));
  const contract = file.runner?.contract;
  const inline = contract?.collection?.item;
  const items = [
    ...(file.runner?.items ?? []),
    ...(inline && typeof inline === "object" ? [inline] : []),
  ];
  for (const item of items)
    for (const p of Object.values(item.parts ?? {}))
      if (p.role) roles.add(p.role);
  for (const p of Object.values(contract?.parts ?? {}))
    if (p.role) roles.add(p.role);
  const platform = bindings.platform;
  const rows = [];
  for (const role of roles)
    for (const b of bindings.roles?.[role]?.keyboard ?? [])
      rows.push({
        key: b.key,
        label: `${b.key} (${platform})`,
        role,
        down: asList(b.down),
        up: asList(b.up),
        axis: b.axis,
      });
  return rows;
};

// The intents a key event reached, read from the bindings (display only: the runner resolves
// the key itself).
export const keyIntents = (rows, step) => {
  const i = step.input;
  if (!i) return [];
  return rows
    .filter((r) => r.key === i.key)
    .flatMap((r) => (i.phase === "up" ? r.up : r.down));
};

// The same step as text a screen reader can say: no arrows, no braces.
export const spoken = (step, raised, rows, alt, platform) => {
  const label = step.input
    ? `${step.input.key} ${step.input.phase}`
    : stepText({ step }, undefined);
  const events = (raised ?? []).map((ev) =>
    typeof ev === "string" ? ev : Object.keys(ev)[0],
  );
  return [label, ...keyIntents(rows, step), ...events, alt].join(", ");
};

const brief = (v) =>
  `{${Object.entries(v)
    .map(([k, x]) => `${k}: ${JSON.stringify(x)}`)
    .join(", ")}}`;

// One line of the event log: `Space (web) key up -> press-end -> change {isSelected: true}`.
export const logLine = (step, raised, rows, platform) => {
  const parts = [stepText({ step }, step.input ? platform : undefined)];
  for (const i of keyIntents(rows, step)) parts.push(i);
  for (const ev of raised ?? []) {
    const [name, data] =
      typeof ev === "string" ? [ev] : (Object.entries(ev)[0] ?? []);
    if (name)
      parts.push(
        data && Object.keys(data).length ? `${name} ${brief(data)}` : name,
      );
  }
  return parts.join(" -> ");
};

const show = (v) => (typeof v === "string" ? v : JSON.stringify(v));
// The runner reports an absent attribute as null: it is not in the DOM, so it is not listed.
const attrList = (attrs) =>
  Object.entries(attrs ?? {})
    .filter(([, v]) => v !== null)
    .map(([k, v]) => `${k}="${show(v)}"`)
    .join(", ");

// The accessibility panel as text lines: role and ARIA attributes by part, and what has focus.
export const a11yLines = (file, snap) => {
  const contractParts = file.runner?.contract?.parts ?? {};
  const lines = [];
  for (const [part, attrs] of Object.entries(snap.aria ?? {})) {
    const role = file.parts?.[part] ?? contractParts[part]?.role;
    const list = attrList(attrs);
    lines.push(
      `${part}${role ? ` (role ${role})` : ""}: ${list || "no ARIA attributes"}`,
    );
  }
  for (const [axis, attrs] of Object.entries(snap.axisAria ?? {}))
    lines.push(`${axis}: ${attrList(attrs)}`);
  const group = snap.group;
  group?.items?.forEach((item, i) => {
    const list = attrList(item.aria);
    lines.push(
      `item ${i + 1}${group.focused === i ? " (focused)" : ""}: ${list || "no ARIA attributes"}`,
    );
  });
  for (const [part, p] of Object.entries(contractParts))
    if (p.focus && p.focus !== "none")
      lines.push(
        `${part} is focusable (${p.focus.replace(/-/g, " ")})${snap.interaction?.focusVisible ? "; it shows keyboard focus now" : ""}`,
      );
  if (group && group.focused != null)
    lines.push(`focused item: ${group.focused + 1} of ${group.items.length}`);
  if (snap.focus) lines.push(`focus: ${show(snap.focus)}`);
  return lines;
};

export const facetRows = (snap) => [
  ...Object.entries(snap.options ?? {}).map(([k, v]) => ({
    group: "option",
    name: k,
    value: show(v),
  })),
  ...Object.entries(snap.facets ?? {}).map(([k, v]) => ({
    group: "facet",
    name: k,
    value: show(v),
  })),
];

// The drawn component's text alternative from a snapshot: `checkbox, checked, keyboard focus`.
export const figureAlt = (name, file, snap) => altText(name, file, snap);
export const figureStates = (file, snap) => stepStates(file, snap);

// ---- collections: every item drawn ---------------------------------------------------------
// A collection component's recipe takes its items one of two ways, read from the component's
// `slots` data, not from a list of names: a slot with a part and no `collection` takes fills
// (`slots: {<slot>: [{component, options}]}`), a slot with a `collection` takes the array option
// it names (`opt.items`). An item's own `state` (one string) draws its hover fill, press or focus ring;
// an item's hover, press and keyboard focus come from its own facets.

const title = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " ");

// How `def` (the component's data) draws the contract's collection, or null when it does not:
// `{ via: "items", option, fields, base }` or `{ via: "slots", slot, component, fields, base }`.
// `itemDef` is the item component's data (fills only); `fields` are the item options the
// drawing takes.
export const collectionPlan = (contract, def, itemDef) => {
  const col = contract?.collection;
  const slot = def?.slots?.find((s) => s.name === col?.slot);
  if (!slot) return null;
  const fieldsOf = (options) =>
    Object.keys(options ?? {}).filter((k) => k !== "state" && k !== "label");
  if (slot.collection)
    return {
      via: "items",
      option: slot.collection,
      fields: fieldsOf(def.options?.[slot.collection]?.items?.properties),
      base: title(slot.part),
      states:
        def.options?.[slot.collection]?.items?.properties?.state?.enum ?? [],
    };
  if (slot.part && typeof col.item === "string" && itemDef)
    return {
      via: "slots",
      slot: slot.name,
      component: col.item,
      fields: fieldsOf(itemDef.options),
      base: title(col.item),
      states: ["hover", "down", "keyboard-focus"],
    };
  return null;
};

const itemLabel = (plan, i) => `${plan.base} ${i + 1}`;

// The state one item draws from its own facets (the runner sets them on an item-targeted step):
// pressed, else keyboard focus, else hover, limited to the values the component allows (an
// unknown one makes the engine drop every state).
const itemState = (plan, it) => {
  const f = it.facets ?? {};
  const want =
    f.pressed === "true"
      ? "down"
      : f.focusVisible === "true"
        ? "keyboard-focus"
        : f.hovered === "true"
          ? "hover"
          : null;
  return plan.states?.includes(want) ? want : null;
};

// The render request keys that draw a snapshot's items: `opt.<option>` for an items option,
// `slots` for fills (none for a snapshot with no items). Labels are numbered; options are the
// item's own, limited to those the drawing takes; `state` is the item's own interaction state.
export const collectionRequest = (plan, snap) => {
  if (!snap.group?.items?.length) return {};
  const items = snap.group.items.map((it, i) => ({
    label: itemLabel(plan, i),
    ...(itemState(plan, it) && { state: itemState(plan, it) }),
    ...Object.fromEntries(
      Object.entries(it.options ?? {}).filter(([k]) => plan.fields.includes(k)),
    ),
  }));
  return plan.via === "items"
    ? { [`opt.${plan.option}`]: items }
    : {
        slots: {
          [plan.slot]: items.map(({ label, state, ...options }) => ({
            component: plan.component,
            options: { label, ...options },
            ...(state && { state }),
          })),
        },
      };
};

// The item facets that name a boolean state ({"unselected": false, "selected": true} or
// {"false": false, "true": true}) in the item contracts: facet name -> the value meaning it is on.
const onValues = (contract, items) => {
  const inline = contract.collection?.item;
  const defs = [
    ...items,
    ...(inline && typeof inline === "object" ? [inline] : []),
  ];
  const out = {};
  for (const d of defs)
    for (const [name, f] of Object.entries(d.facets ?? {})) {
      const on = Object.entries(f.values ?? {}).find(([, v]) => v === true);
      if (typeof f.from === "string" && on) out[name] = on[0];
    }
  return out;
};

// Whether the run has focus on the component: its last focus or blur step says so.
export const hasFocus = (steps) =>
  steps.reduce(
    (on, s) => (s.intent === "focus" ? true : s.intent === "blur" ? false : on),
    false,
  );

// The drawn group's text alternative: `tabs: Tab item 1, selected, focused; Tab item 2; ...`.
// The runner's roving item (`group.focused`) is the tab stop; it reads "focused" once `focused`
// is true (a focus step has happened). The drawing shows it as a ring on that item.
export const collectionAlt = (name, plan, file, snap, focused = false) => {
  if (!snap.group?.items?.length) return altText(name, file, snap);
  const on = onValues(file.runner.contract, file.runner.items ?? []);
  const items = snap.group.items.map((it, i) =>
    [
      itemLabel(plan, i),
      ...Object.entries(on)
        .filter(([f, v]) => it.facets?.[f] === v)
        .map(([f, v]) => (v === "true" ? words(f) : v)),
      ...(snap.group.focused === i ? [focused ? "focused" : "tab stop"] : []),
    ].join(", "),
  );
  return `${name.replace(/-/g, " ")}: ${items.join("; ")}`;
};

// ---- the live diagram: highlight classes only ---------------------------------------------
// The prebuilt graph SVG marks every node (`data-node="<id>"`) and every edge (`data-edge="<index in
// the graph JSON's edges>"`, on the path and its label text); the page finds them by those attributes.

// The node a snapshot is in: the first whose facet values (and per-item facets) all match.
export const nodeOf = (graph, snap) => {
  const i = graph.nodes.findIndex(
    (n) =>
      Object.entries(n.facets ?? {}).every(
        ([k, v]) => snap.facets?.[k] === v,
      ) &&
      (n.items ?? []).every((it, j) =>
        Object.entries(it).every(
          ([k, v]) => snap.group?.items?.[j]?.facets?.[k] === v,
        ),
      ),
  );
  return i < 0 ? -1 : i;
};

// The edge the last step most likely took: from the previous node to this one, an intent edge
// (not a host edge) whose emitted events are the ones the step raised. -1 when none fits.
export const edgeOf = (graph, from, to, step, raised) => {
  if (from < 0 || to < 0) return -1;
  const a = graph.nodes[from].id;
  const b = graph.nodes[to].id;
  const want = (raised ?? []).map((r) =>
    typeof r === "string" ? r : Object.keys(r)[0],
  );
  const fits = graph.edges
    .map((e, i) => [e, i])
    .filter(([e]) => e.kind !== "host" && e.from === a && e.to === b);
  const same = (e) =>
    e.emit.length === want.length && e.emit.every((x, i) => x === want[i]);
  const named = fits.filter(([e]) => e.intent === step.intent);
  const pick = [named, fits].flatMap((l) => l.filter(([e]) => same(e)))[0];
  if (pick) return pick[1];
  return a === b ? -1 : (named[0] ?? fits[0] ?? [, -1])[1];
};
