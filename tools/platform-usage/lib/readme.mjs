// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

/** Backticked names under a heading that mentions "Legacy aliases"; null when there is none. */
export function legacyNamesFromReadme(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^#{2,4} .*Legacy aliases/.test(l));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && /^#{1,4} /.test(l));
  if (end < 0) end = lines.length;
  const names = lines
    .slice(start + 1, end)
    .join("\n")
    .matchAll(/`([a-z0-9][a-z0-9-]*)`/g);
  return [...new Set([...names].map((m) => m[1]))].sort();
}

/** First `name@sha` source reference in the README prose, or null. */
export function sourceRefFromReadme(text) {
  const m = text.match(/\b([A-Za-z][\w.-]*)@([0-9a-f]{7,40})\b/);
  return m ? `${m[1]}@${m[2].slice(0, 9)}` : null;
}

/** Tag and date the README gives next to its source reference, or null. */
export function sourceDetailFromReadme(text) {
  const tag = text.match(/\btag\s+`([^`]+)`/i)?.[1];
  const date = text.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1];
  const parts = [tag && `tag ${tag}`, date].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}
