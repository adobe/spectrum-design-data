// Copyright 2026 Adobe. All rights reserved.
import type {
  LinkedToken,
  ReviewRow,
  SkippedAdoption,
} from "../src/features/design-data/exactIdentityAdoption";

/**
 * A self-contained HTML page for reviewing token links side by side. Each
 * card takes one decision (accept the recommendation, match design-data's
 * value, keep separate, or link to another design-data token). The page
 * turns the decisions into a plain request plus `DECISIONS {...}` JSON to
 * paste back to the agent, and remembers them in the browser between visits.
 */
export interface LinkApproval {
  studio: string;
  designData: string;
}

export type ReviewKind =
  | "linked-values"
  | "linked-name"
  | "approvable"
  | "review-only";

export interface ReviewDecision {
  studio: string;
  label: string;
  kind: ReviewKind;
  action: "accept" | "match-value" | "separate" | "other";
  recommendation?: string;
  designData?: string;
  designDataName?: string;
  note?: string;
}

/** A design-data token offered by the "link to another token" search. */
export interface DesignDataOption {
  conceptId: string;
  name: string;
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
  `<tr class="${escape(row.verdict)}"><td>${escape(mode(row.context))}</td>${side(row.studioValue, row.studioAlias, row.studioRowId)}${side(row.designDataValue, row.designDataAlias, row.designDataRowId)}<td>${escape(row.verdict)}${row.deltaE2000 === undefined ? "" : ` (ΔE ${row.deltaE2000.toFixed(2)})`}</td></tr>`;

/** An alias shows the token it points to; only fixed values show a value. */
const side = (value: unknown, alias: string | undefined, id?: string) =>
  (alias
    ? `<td>alias → <code>${escape(readableName(alias))}</code></td>`
    : cell(value)
  ).replace("</td>", `${rowId(id)}</td>`);

const aliasDiffers = (rows: readonly ReviewRow[]) =>
  rows.some(
    (row) => row.studioAlias && row.designDataAlias && row.verdict === "fail",
  );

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

interface ReviewItem {
  kind: ReviewKind;
  studio: string;
  label: string;
  reason: string;
  candidate?: string;
  rows: ReviewRow[];
}

const groupText: Record<ReviewKind, { title: string; help: string }> = {
  "linked-values": {
    title: "Linked, but values or alias targets differ",
    help: "These already share design-data's ID. Aliases are compared by the token they point to; fixed values by their value.",
  },
  "linked-name": {
    title: "Linked, but the generated name differs",
    help: "These already share design-data's ID, but Studio names them differently.",
  },
  approvable: {
    title: "Not linked: can be linked",
    help: "Only names or values differ. Linking keeps Studio's value and records the difference.",
  },
  "review-only": {
    title: "Not linked: modes or matches don't line up",
    help: "Studio's modes, or the possible matches, don't pair one-to-one. Accepting asks me to line them up first.",
  },
};

const kinds = Object.keys(groupText) as ReviewKind[];

function reviewItems(
  skipped: readonly SkippedAdoption[],
  linked: readonly LinkedToken[],
): ReviewItem[] {
  const items: ReviewItem[] = [
    ...linked
      .filter((item) => item.rows?.length)
      .map((item) => ({
        kind: (item.rows!.some(
          (row) => row.verdict === "fail" || row.verdict === "acceptable",
        )
          ? "linked-values"
          : "linked-name") as ReviewKind,
        studio: item.conceptId,
        label: item.label,
        reason: item.differences ?? "",
        candidate: item.conceptId,
        rows: item.rows!,
      })),
    ...skipped.map((item) => {
      // A design-data token without a concept ID is linked by its row ID.
      const rowIds = new Set(
        (item.rows ?? []).flatMap((row) =>
          row.designDataRowId ? [row.designDataRowId] : [],
        ),
      );
      const candidate =
        item.candidate ??
        (item.approvable && rowIds.size === 1 ? [...rowIds][0] : undefined);
      return {
        kind: (item.approvable && candidate
          ? "approvable"
          : "review-only") as ReviewKind,
        studio: item.studioConceptId,
        label: item.label,
        reason: item.reason,
        ...(candidate ? { candidate } : {}),
        rows: item.rows ?? [],
      };
    }),
  ];
  return items.sort(
    (a, b) =>
      kinds.indexOf(a.kind) - kinds.indexOf(b.kind) ||
      a.label.localeCompare(b.label, "en", { numeric: true }),
  );
}

/** What the agent suggests; "Accept" on the page means this. */
export function recommendation(
  item: Pick<ReviewItem, "kind" | "candidate" | "rows"> & { reason?: string },
): string | undefined {
  const target = readableName(item.rows[0]?.designDataName ?? "");
  if (item.kind === "linked-values") {
    if (item.reason?.includes("isn't linked"))
      return "Link the token Studio's alias points to first, then check this again.";
    if (aliasDiffers(item.rows))
      return "Keep the link and point Studio's alias at the same token as design-data.";
    const worst = Math.max(0, ...item.rows.map((row) => row.deltaE2000 ?? 0));
    return item.rows.every(
      (row) => row.verdict === "pass" || row.verdict === "acceptable",
    )
      ? "Keep the link and Studio's value; the difference is too small to see (ΔE under 2)."
      : `Keep the link and Studio's value, and record the difference${worst ? ` (largest ΔE ${worst.toFixed(1)})` : ""}.`;
  }
  if (item.kind === "linked-name")
    return "Keep the link and rename Studio's token to match design-data.";
  if (!item.candidate) return undefined;
  return item.kind === "approvable"
    ? `Link to ${target}.`
    : `Link to ${target} after lining up the modes.`;
}

function card(item: ReviewItem, index: number): string {
  const studio =
    item.rows.find((row) => row.studioName)?.studioName ?? item.label;
  const target = item.candidate
    ? readableName(item.rows[0]?.designDataName ?? item.candidate)
    : "(several possible matches)";
  const advice = recommendation(item);
  const linked = item.kind.startsWith("linked");
  const radio = (value: string, label: string) =>
    `<label><input type="radio" name="d${index}" value="${value}"> ${escape(label)}</label>`;
  return `<section class="card" data-group="${item.kind}" data-studio="${escape(item.studio)}" data-label="${escape(item.label)}" data-kind="${item.kind}" data-rec="${escape(advice ?? "")}" data-candidate="${escape(item.candidate ?? "")}" data-candidate-name="${escape(item.candidate ? target : "")}" data-search="${escape(`${item.label} ${studio} ${target} ${item.reason}`.toLowerCase())}">
<header><strong>${escape(item.label)}</strong> <span>→</span> <strong>${escape(target)}</strong></header>
<p class="reason">${escape(item.reason)}</p>
<p class="rec">${advice ? `Recommendation: ${escape(advice)}` : "No single match to recommend. Pick a design-data token or keep it separate."}</p>
<table><thead><tr><th>Mode</th><th>Studio</th><th>design-data</th><th>Result</th></tr></thead>
<tbody>${item.rows.map(rowHtml).join("")}</tbody></table>
<div class="choices">${advice ? radio("accept", "Accept recommendation") : ""}${
    linked ? radio("match-value", "Change Studio to match design-data") : ""
  }${radio("separate", linked ? "Unlink and keep separate" : "Keep separate")}${radio(
    "other",
    "Link to another token:",
  )} <input class="other" list="dd-tokens" placeholder="Search design-data tokens" size="36">
<input class="note" placeholder="Note (optional)" size="40"></div>
</section>`;
}

export function renderTokenLinkAudit(
  skipped: readonly SkippedAdoption[],
  linked: readonly LinkedToken[] = [],
  options: readonly DesignDataOption[] = [],
) {
  const items = reviewItems(skipped, linked);
  const ids = Object.fromEntries(
    options.map((option) => [option.name, option.conceptId]),
  );
  const body = kinds
    .map((kind) => {
      const group = items.filter((item) => item.kind === kind);
      if (!group.length) return "";
      const start = items.indexOf(group[0]);
      return `<h2>${escape(groupText[kind].title)} (${group.length})</h2>
<p>${escape(groupText[kind].help)} <button class="acceptAll" data-group="${kind}">Accept all undecided recommendations here</button></p>
${group.map((item, index) => card(item, start + index)).join("\n")}`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Token link review</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:0 auto;max-width:1000px;padding:16px 16px 320px}
.card{border:1px solid #ccc;border-radius:8px;padding:8px 12px;margin:8px 0}
.card.decided{border-color:#2d9d78;background:#f4fbf8}
.card header{display:flex;gap:8px;align-items:center}
.reason{color:#555;margin:4px 0}.rec{margin:4px 0;font-weight:600}
.choices{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;margin-top:6px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:2px 6px;border-top:1px solid #eee}
tr.fail td:last-child{color:#b00}tr.acceptable td:last-child{color:#a60}
.swatch{display:inline-block;width:16px;height:16px;border:1px solid #999;border-radius:3px;vertical-align:middle;margin-right:6px}
#out{position:fixed;left:0;right:0;bottom:0;background:#f6f6f6;border-top:1px solid #ccc;padding:8px 16px;max-height:300px;overflow:auto}
textarea{width:100%;height:160px;font:12px monospace}
.hidden{display:none}
</style></head><body>
<h1>Token link review</h1>
<p>For each token, accept the recommendation or choose another option. Your choices are saved in this browser. When you're done, press Copy and paste the text into the chat; I'll make the changes.</p>
<p><input id="search" placeholder="Filter by name or reason" size="40"> <label>Show <select id="show"><option value="all">all</option><option value="undecided">undecided</option><option value="decided">decided</option></select></label> <button id="reset">Clear all choices</button></p>
${items.length ? body : "<p>Nothing to review.</p>"}
<datalist id="dd-tokens">${options.map((option) => `<option value="${escape(option.name)}">`).join("")}</datalist>
<script type="application/json" id="dd-ids">${JSON.stringify(ids).replace(/</g, "\\u003c")}</script>
<div id="out"><strong id="count"></strong> <button id="copy">Copy</button>
<textarea id="text" readonly></textarea></div>
<script>
const KEY="token-link-review";
const ids=JSON.parse(document.getElementById("dd-ids").textContent);
const cards=[...document.querySelectorAll(".card")];
const text=document.getElementById("text"),count=document.getElementById("count");
const search=document.getElementById("search"),show=document.getElementById("show");
function state(card){
  const picked=card.querySelector("input[type=radio]:checked");
  return {action:picked?picked.value:"",other:card.querySelector(".other").value.trim(),note:card.querySelector(".note").value.trim()};
}
function update(){
  const store={},lines=[],decisions=[];
  for(const card of cards){
    const s=state(card),d=card.dataset;
    if(s.action||s.other||s.note)store[d.studio]=s;
    card.classList.toggle("decided",Boolean(s.action));
    if(!s.action)continue;
    const decision={studio:d.studio,label:d.label,kind:d.kind,action:s.action};
    let line=d.label+": ";
    if(s.action==="accept"){
      decision.recommendation=d.rec;
      if(d.candidate){decision.designData=d.candidate;decision.designDataName=d.candidateName;}
      line+="accept ("+d.rec+")";
    }else if(s.action==="other"){
      if(s.other)decision.designDataName=s.other;
      if(ids[s.other])decision.designData=ids[s.other];
      line+="link to "+(s.other||"(no token chosen)")+(s.other&&!ids[s.other]?" (not a design-data token name)":"");
    }else if(s.action==="separate")line+=d.kind.startsWith("linked")?"unlink and keep separate":"keep separate";
    else line+="change Studio's value to match design-data";
    if(s.note){decision.note=s.note;line+=". Note: "+s.note;}
    lines.push("- "+line);decisions.push(decision);
  }
  localStorage.setItem(KEY,JSON.stringify(store));
  count.textContent=decisions.length+" of "+cards.length+" decided";
  text.value=(lines.length?"Please apply these token link decisions:\\n"+lines.join("\\n")+"\\n\\n":"")+"DECISIONS "+JSON.stringify({decisions});
  filter();
}
function filter(){
  const q=search.value.toLowerCase();
  for(const card of cards){
    const decided=card.classList.contains("decided");
    card.classList.toggle("hidden",!card.dataset.search.includes(q)||(show.value==="undecided"&&decided)||(show.value==="decided"&&!decided));
  }
}
const saved=JSON.parse(localStorage.getItem(KEY)||"{}");
for(const card of cards){
  const s=saved[card.dataset.studio];if(!s)continue;
  const radio=card.querySelector("input[type=radio][value='"+s.action+"']");if(radio)radio.checked=true;
  card.querySelector(".other").value=s.other||"";card.querySelector(".note").value=s.note||"";
}
document.addEventListener("input",event=>{
  const target=event.target;
  if(target===search)return filter();
  if(target.classList.contains("other")&&target.value)target.closest(".card").querySelector("input[value=other]").checked=true;
  update();
});
show.addEventListener("change",filter);
for(const button of document.querySelectorAll("button.acceptAll"))button.addEventListener("click",()=>{
  for(const card of cards.filter(card=>card.dataset.group===button.dataset.group&&!card.classList.contains("hidden"))){
    const accept=card.querySelector("input[value=accept]");
    if(accept&&!card.querySelector("input[type=radio]:checked"))accept.checked=true;
  }
  update();
});
document.getElementById("reset").addEventListener("click",()=>{
  if(!confirm("Clear every choice on this page?"))return;
  for(const card of cards){for(const input of card.querySelectorAll("input")){if(input.type==="radio")input.checked=false;else input.value="";}}
  update();
});
document.getElementById("copy").addEventListener("click",()=>navigator.clipboard.writeText(text.value));
update();
</script></body></html>
`;
}

const pastedJson = (text: string) => {
  const marker = /(?:APPROVALS|DECISIONS)\s*(?=\{)/.exec(text);
  const start = marker ? marker.index + marker[0].length : text.indexOf("{");
  return JSON.parse(text.slice(start)) as Record<string, unknown>;
};

const actions = new Set(["accept", "match-value", "separate", "other"]);

/** Reads `DECISIONS {...}` text pasted from the review page. */
export function parseReviewDecisions(text: string): ReviewDecision[] {
  const { decisions } = pastedJson(text);
  if (!Array.isArray(decisions))
    throw new Error("Decisions must contain a decisions list.");
  return decisions.map((entry) => {
    const decision = entry as ReviewDecision;
    if (
      typeof decision.studio !== "string" ||
      !kinds.includes(decision.kind) ||
      !actions.has(decision.action)
    )
      throw new Error(
        "Each decision needs a studio ID, a known kind and a known action.",
      );
    return decision;
  });
}

/**
 * Reads `APPROVALS {...}` or `DECISIONS {...}` text. From decisions, only
 * accepted links of tokens that can be linked count as approvals; every other
 * decision needs the agent.
 */
export function parseLinkApprovals(text: string): LinkApproval[] {
  const parsed = pastedJson(text);
  if (Array.isArray(parsed.decisions))
    return parseReviewDecisions(text).flatMap((decision) =>
      decision.kind === "approvable" &&
      decision.action === "accept" &&
      decision.designData
        ? [{ studio: decision.studio, designData: decision.designData }]
        : [],
    );
  if (!Array.isArray(parsed.approve))
    throw new Error("Approvals must contain an approve list.");
  return parsed.approve.map((entry) => {
    const { studio, designData } = entry as Record<string, unknown>;
    if (typeof studio !== "string" || typeof designData !== "string")
      throw new Error("Each approval needs studio and designData IDs.");
    return { studio, designData };
  });
}
