// Copyright 2026 Adobe. All rights reserved.

import { fetchV } from "./fetch-v.js";
import { renderCoverage } from "./behavior-view.js";

const res = await fetchV("data/behavior-map.json");
if (!res.ok) {
  document.getElementById("summary").textContent =
    "No coverage data yet. Run the hub-prototype build to generate it.";
  throw new Error(`data/behavior-map.json: ${res.status}`);
}
const { summary, html } = renderCoverage(await res.json());
document.getElementById("summary").textContent = summary;
document.getElementById("board").innerHTML = html;
