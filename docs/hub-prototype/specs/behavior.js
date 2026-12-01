// Copyright 2026 Adobe. All rights reserved.

import { fetchV } from "./fetch-v.js";
import { platformNav, renderMap } from "./behavior-view.js";

const res = await fetchV("data/behavior-map.json");
if (!res.ok) {
  document.getElementById("summary").textContent =
    "No behavior map yet. Run the hub-prototype build to generate it.";
  throw new Error(`data/behavior-map.json: ${res.status}`);
}
const map = await res.json();
const { platform, summary, note, html } = renderMap(
  map,
  new URLSearchParams(location.search).get("platform"),
);
document.getElementById("summary").textContent = summary;
document.getElementById("platforms").innerHTML = platformNav(map, platform);
const keysNote = document.getElementById("keys-note");
keysNote.textContent = note;
keysNote.hidden = !note;
document.getElementById("map").innerHTML = html;
