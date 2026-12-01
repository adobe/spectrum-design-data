// Copyright 2026 Adobe. All rights reserved.

// HTML for the keyboard and ARIA map and the coverage board, from data/behavior-map.json
// (docs/hub-prototype/behavior-map.mjs). Pure functions of that JSON, so they run in Node tests
// as well as in the page. Nothing here knows a component: every row comes from the data.

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const table = (caption, head, rows, cls = "grid") =>
  `<table class="${cls}"><caption>${esc(caption)}</caption><thead><tr>${head
    .map((h) => `<th scope="col">${esc(h)}</th>`)
    .join("")}</tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr><th scope="row">${r[0]}</th>${r
          .slice(1)
          .map((c) => `<td>${c}</td>`)
          .join("")}</tr>`,
    )
    .join("")}</tbody></table>`;

export const ADAPTER_OWNED = "adapter-owned";

export const KEYS_NOTE =
  "Keys are listed without their phase (down or up: Space acts on release on a checkbox, switch, radio and button) and without right-to-left mirroring of ArrowLeft and ArrowRight; the platform's key bindings carry the phase.";

export const ADAPTER_NOTE =
  "Adapter-owned behavior (tooltip delays, a toast that pauses on hover) is not in the contract, so it does not appear on these pages.";

const valueText = (s) => {
  if (s.map)
    return Object.entries(s.map)
      .map(([from, to]) => `${esc(from)} \u2192 ${esc(to)}`)
      .join("; ");
  const bits = ["copies the current value"];
  if (s.axis) bits.push(`axis ${esc(s.axis)}`);
  if (s.absentWhen)
    bits.push(`absent when ${esc(Object.keys(s.absentWhen).join(", "))}`);
  return bits.join(", ");
};

const partName = (x) =>
  `${esc(x.part ?? x.name)}${x.item ? " (each item)" : ""}`;

function contractSection(c, platform, label, displayName) {
  const heading = `<h2 id="${esc(c.component)}">${esc(displayName)}</h2>`;
  const meta = `<p class="meta">Contract <code>${esc(c.component)}</code>${c.patterns.length ? `, built on ${c.patterns.map((p) => `<code>${esc(p)}</code>`).join(", ")}` : ""}.</p>`;
  const parts = c.parts.length
    ? table(
        `Parts of ${displayName}`,
        ["Part", "Role", "Focus"],
        c.parts.map((p) => [
          partName(p),
          esc(p.role ?? "none"),
          esc(p.focus ?? "none"),
        ]),
      )
    : "";
  let intents = "";
  if (c.intents.length) {
    if (platform.hasKeys) {
      intents = table(
        `Intents and keys on ${label} for ${displayName}`,
        ["Intent", `Keys on ${label}`, "Binding role"],
        c.intents.flatMap((i) => {
          const e = c.keys[platform.id]?.[i] ?? [];
          return e.length
            ? e.map((x, n) => [
                n ? `<span class="sr-only">${esc(i)}</span>` : esc(i),
                esc(x.keys.join(", ")),
                esc(x.role),
              ])
            : [[esc(i), ADAPTER_OWNED, "\u2013"]];
        }),
      );
    } else {
      intents = table(
        `Intents for ${displayName} (${label} has no key bindings file)`,
        ["Intent"],
        c.intents.map((i) => [esc(i)]),
      );
    }
  } else {
    intents = `<p>No keyboard intents: the contract names none.</p>`;
  }
  const semantics = c.semantics.length
    ? table(
        `Accessibility semantics of ${displayName}`,
        ["Part", "Source", "Attribute", "Values"],
        c.semantics.map((s) => [
          partName(s),
          esc(s.source),
          `<code>${esc(s.ariaState)}</code>`,
          valueText(s),
        ]),
      )
    : "";
  const wcag = c.wcag.length
    ? `<p class="meta">WCAG: ${c.wcag.map((w) => `${esc(w.criterion)} ${esc(w.title)} (level ${esc(w.level)})`).join("; ")}.</p>`
    : "";
  return `<section aria-labelledby="${esc(c.component)}">${heading}${meta}${parts}${intents}${semantics}${wcag}</section>`;
}

export function platformNav(map, current) {
  return map.platforms
    .map(
      (p) =>
        `<a href="?platform=${encodeURIComponent(p.id)}"${p.id === current.id ? ' aria-current="page"' : ""}>${esc(p.label)}</a>`,
    )
    .join("");
}

export function mapSummary(map, platform) {
  const n = map.contracts.length;
  return platform.hasKeys
    ? `${plural(n, "component")} with a behavior contract, with the keys the ${platform.bindingsPlatform} key bindings give each intent. An intent the bindings leave out is ${ADAPTER_OWNED}.`
    : `${plural(n, "component")} with a behavior contract. ${platform.label} has no key bindings file, so this view lists intents only: keys are ${ADAPTER_OWNED} there.`;
}

export function renderMap(map, platformId) {
  const platform =
    map.platforms.find((p) => p.id === platformId) ?? map.platforms[0];
  const label = platform.hasKeys
    ? `${platform.bindingsPlatform} (${platform.label})`
    : platform.label;
  const names = new Map(
    map.components.map((c) => [c.component, c.displayName]),
  );
  const nav = `<nav aria-label="Components"><ul class="jump">${map.contracts
    .map(
      (c) =>
        `<li><a href="#${esc(c.component)}">${esc(names.get(c.component) ?? c.component)}</a></li>`,
    )
    .join("")}</ul></nav>`;
  return {
    platform,
    summary: mapSummary(map, platform),
    note: platform.hasKeys ? KEYS_NOTE : "",
    html: `${nav}${map.contracts.map((c) => contractSection(c, platform, label, names.get(c.component) ?? c.component)).join("")}`,
  };
}

export function coverageCounts(map) {
  const by = (s) => map.components.filter((c) => c.status === s);
  const contract = by("contract");
  const exempt = by("exempt");
  const neither = by("neither");
  return {
    total: map.components.length,
    contract,
    exempt,
    neither,
    legacy: neither.filter((c) => c.legacyRole),
  };
}

const links = (c) => {
  const out = [];
  out.push(
    c.sheet
      ? `<a href="sheet.html?component=${encodeURIComponent(c.component)}">Spec sheet</a>`
      : "no spec sheet",
  );
  if (c.visual)
    out.push(
      `<a href="../rsp/?c=${encodeURIComponent(c.component)}">Explorer</a>`,
    );
  return out.join(", ");
};

export function coverageSummary(map) {
  const k = coverageCounts(map);
  const reasons = Object.entries(
    k.exempt.reduce(
      (m, c) => ({ ...m, [c.reason]: (m[c.reason] ?? 0) + 1 }),
      {},
    ),
  )
    .map(([r, n]) => `${n} ${(map.reasons[r]?.label ?? r).toLowerCase()}`)
    .join(", ");
  return `${plural(k.total, "component")}: ${k.contract.length} with a behavior contract, ${k.exempt.length} exempt (${reasons}), ${k.neither.length} with neither, of which ${k.legacy.length} carry only a legacy accessibility role.`;
}

export function renderCoverage(map) {
  const k = coverageCounts(map);
  const name = (c) => esc(c.displayName);
  const neither = table(
    `Components with neither a contract nor an exemption (${k.neither.length})`,
    ["Component", "Accessibility today", "Pages"],
    k.neither.map((c) => [
      name(c),
      c.legacyRole
        ? `legacy role only: ${esc(c.legacyRole)}`
        : "nothing declared",
      links(c),
    ]),
  );
  const exempt = table(
    `Exempt components (${k.exempt.length})`,
    ["Component", "Reason", "Pages"],
    k.exempt.map((c) => [
      name(c),
      `${esc(map.reasons[c.reason]?.label ?? c.reason)}`,
      links(c),
    ]),
  );
  const contract = table(
    `Components with a behavior contract (${k.contract.length})`,
    ["Component", "Keyboard and ARIA map", "Pages"],
    k.contract.map((c) => [
      name(c),
      map.platforms
        .map(
          (p) =>
            `<a href="behavior.html?platform=${encodeURIComponent(p.id)}#${esc(c.component)}">${esc(p.label)}</a>`,
        )
        .join(", "),
      links(c),
    ]),
  );
  const defs = `<dl class="reasons">${Object.values(map.reasons)
    .filter((r) => k.exempt.some((c) => c.reason === r.id))
    .map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.description)}</dd>`)
    .join("")}</dl>`;
  return {
    summary: coverageSummary(map),
    html: `<p>${esc(ADAPTER_NOTE)}</p><h2>No contract yet</h2>${neither}<h2>Exempt</h2>${exempt}${defs}<h2>With a contract</h2>${contract}`,
  };
}
