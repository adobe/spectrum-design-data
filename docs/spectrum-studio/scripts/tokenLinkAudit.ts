// Copyright 2026 Adobe. All rights reserved.
import type {
  LinkedToken,
  ReviewRow,
  SkippedAdoption,
} from "../src/features/design-data/exactIdentityAdoption";

/**
 * A self-contained HTML page for reviewing unlinked tokens side by side.
 * Checked tokens produce a plain list and an approvals JSON to paste back.
 */
export interface LinkApproval {
  studio: string;
  designData: string;
}

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );

/** A readable value and, for colors, a CSS color for the swatch. */
export function displayValue(value: unknown): { text: string; css?: string } {
  if (value === undefined || value === null) return { text: "—" };
  if (typeof value === "string") {
    const css = /^(#|rgb|hsl|oklch|lab|lch|color\()/i.test(value.trim())
      ? value
      : undefined;
    return { text: value, ...(css ? { css } : {}) };
  }
  if (typeof value === "number") return { text: String(value) };
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.components) && record.colorSpace === "srgb") {
      const [r, g, b] = (record.components as number[]).map((channel) =>
        Math.round(channel * 255),
      );
      const alpha = typeof record.alpha === "number" ? record.alpha : 1;
      const hex = typeof record.hex === "string" ? record.hex : undefined;
      const css = `rgb(${r} ${g} ${b} / ${alpha})`;
      return { text: hex ?? css, css };
    }
    if ("value" in record && typeof record.unit === "string")
      return { text: `${String(record.value)}${record.unit}` };
  }
  return { text: JSON.stringify(value) };
}

const mode = (context: Record<string, string>) =>
  Object.values(context).join(" · ") || "default";

const cell = (value: unknown) => {
  const shown = displayValue(value);
  return `<td>${shown.css ? `<span class="swatch" style="background:${escape(shown.css)}"></span>` : ""}<code>${escape(shown.text)}</code></td>`;
};

const rowId = (id?: string) =>
  id
    ? `<br><small title="${escape(id)}">row ${escape(id.slice(0, 8))}</small>`
    : "";

const rowHtml = (row: ReviewRow) =>
  `<tr class="${escape(row.verdict)}"><td>${escape(mode(row.context))}</td>${cell(row.studioValue).replace("</td>", `${rowId(row.studioRowId)}</td>`)}${cell(row.designDataValue).replace("</td>", `${rowId(row.designDataRowId)}</td>`)}<td>${escape(row.verdict)}${row.deltaE2000 === undefined ? "" : ` (ΔE ${row.deltaE2000.toFixed(2)})`}</td></tr>`;

/** Structured design-data names read as `field: value · field: value`. */
export function readableName(name: string): string {
  try {
    const parsed = JSON.parse(name) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return Object.entries(parsed)
        .map(([field, value]) => `${field}: ${String(value)}`)
        .join(" · ");
  } catch {
    // Plain names are already readable.
  }
  return name;
}

const names = (item: SkippedAdoption) => ({
  studio: item.rows?.find((row) => row.studioName)?.studioName ?? item.label,
  designData: readableName(item.rows?.[0]?.designDataName ?? "(no match)"),
});

function card(item: SkippedAdoption): string {
  const { studio, designData } = names(item);
  const approvable = item.approvable && item.candidate;
  return `<section class="card" data-search="${escape(`${studio} ${designData} ${item.reason}`.toLowerCase())}">
<header>${
    approvable
      ? `<label><input type="checkbox" data-studio="${escape(item.studioConceptId)}" data-design-data="${escape(item.candidate!)}" data-studio-name="${escape(studio)}" data-design-data-name="${escape(designData)}"> Approve link</label>`
      : `<span class="locked">Review only</span>`
  }
<strong>${escape(studio)}</strong> <span>→</span> <strong>${escape(designData)}</strong></header>
<p class="reason">${escape(item.reason)}</p>
<table><thead><tr><th>Mode</th><th>Studio</th><th>design-data</th><th>Result</th></tr></thead>
<tbody>${(item.rows ?? []).map(rowHtml).join("")}</tbody></table>
</section>`;
}

const groupTitle = (item: SkippedAdoption) =>
  item.approvable
    ? "Can be linked: only names or values differ"
    : "Review only: modes or matches don't line up";

export function renderTokenLinkAudit(
  skipped: readonly SkippedAdoption[],
  linked: readonly LinkedToken[] = [],
) {
  const renamed = linked
    .filter((item) => item.rows?.length)
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  const groups = new Map<string, SkippedAdoption[]>();
  for (const item of [...skipped].sort(
    (a, b) =>
      Number(Boolean(b.approvable)) - Number(Boolean(a.approvable)) ||
      a.label.localeCompare(b.label, "en", { numeric: true }),
  ))
    groups.set(groupTitle(item), [
      ...(groups.get(groupTitle(item)) ?? []),
      item,
    ]);
  const body =
    (skipped.some((item) => item.approvable && item.candidate)
      ? ""
      : "<p><strong>No token can be linked right now.</strong> Each one below has a structural mismatch (mode split, several matches, or a missing mode), so the cards are for review only.</p>") +
    [...groups]
      .map(
        ([title, items]) =>
          `<h2>${escape(title)} (${items.length})</h2>${items.map(card).join("\n")}`,
      )
      .join("\n") +
    (renamed.length
      ? `\n<h2>Linked, but the generated name differs (${renamed.length})</h2>\n<p>These already use design-data's IDs. Studio generates a different name for them; fix the classification or record the difference.</p>\n${renamed
          .map((item) =>
            card({
              studioConceptId: item.conceptId,
              label: item.label,
              reason: item.differences ?? "name differs",
              rows: item.rows,
            }),
          )
          .join("\n")}`
      : "");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Token link audit</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:0 auto;max-width:1000px;padding:16px 16px 320px}
.card{border:1px solid #ccc;border-radius:8px;padding:8px 12px;margin:8px 0}
.card header{display:flex;gap:8px;align-items:center}
.locked{color:#777;font-size:12px}
.reason{color:#555;margin:4px 0}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:2px 6px;border-top:1px solid #eee}
tr.fail td:last-child{color:#b00}tr.acceptable td:last-child{color:#a60}
.swatch{display:inline-block;width:16px;height:16px;border:1px solid #999;border-radius:3px;vertical-align:middle;margin-right:6px}
#out{position:fixed;left:0;right:0;bottom:0;background:#f6f6f6;border-top:1px solid #ccc;padding:8px 16px;max-height:300px;overflow:auto}
textarea{width:100%;height:160px;font:12px monospace}
.hidden{display:none}
</style></head><body>
<h1>Token link audit</h1>
<p>Check "Approve link" for each Studio token that should take its design-data match's IDs. Studio keeps its own value; the difference stays visible for later review. Copy the text at the bottom and paste it into the chat.</p>
<p><input id="search" placeholder="Filter by name or reason" size="40"> <label><input type="checkbox" id="onlyApproved"> Show approved only</label></p>
${body}
<div id="out"><strong id="count">0 approved</strong> <button id="copy">Copy</button>
<textarea id="text" readonly></textarea></div>
<script>
const boxes=[...document.querySelectorAll("input[data-studio]")];
const text=document.getElementById("text"),count=document.getElementById("count");
function update(){
  const picked=boxes.filter(b=>b.checked);
  const lines=picked.map(b=>"Link "+b.dataset.studioName+" to design-data "+b.dataset.designDataName);
  const json={approve:picked.map(b=>({studio:b.dataset.studio,designData:b.dataset.designData}))};
  count.textContent=picked.length+" approved";
  text.value=(lines.length?lines.join("\\n")+"\\n\\n":"")+"APPROVALS "+JSON.stringify(json);
  filter();
}
function filter(){
  const q=document.getElementById("search").value.toLowerCase();
  const only=document.getElementById("onlyApproved").checked;
  for(const card of document.querySelectorAll(".card")){
    const box=card.querySelector("input[data-studio]");
    card.classList.toggle("hidden",!card.dataset.search.includes(q)||(only&&!(box&&box.checked)));
  }
}
boxes.forEach(b=>b.addEventListener("change",update));
document.getElementById("search").addEventListener("input",filter);
document.getElementById("onlyApproved").addEventListener("change",filter);
document.getElementById("copy").addEventListener("click",()=>navigator.clipboard.writeText(text.value));
update();
</script></body></html>
`;
}

/** Reads `APPROVALS {...}` text or bare JSON pasted from the page. */
export function parseLinkApprovals(text: string): LinkApproval[] {
  const start = text.indexOf("{", Math.max(0, text.indexOf("APPROVALS")));
  const parsed = JSON.parse(text.slice(start)) as { approve?: unknown };
  if (!Array.isArray(parsed.approve))
    throw new Error("Approvals must contain an approve list.");
  return parsed.approve.map((entry) => {
    const { studio, designData } = entry as Record<string, unknown>;
    if (typeof studio !== "string" || typeof designData !== "string")
      throw new Error("Each approval needs studio and designData IDs.");
    return { studio, designData };
  });
}
