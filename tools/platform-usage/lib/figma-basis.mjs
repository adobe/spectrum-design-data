// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// What each Figma file is compared with, in words. Shared by the Markdown
// report and the docs page; read through Object.hasOwn, never `in`.

export const WEB_RULE = "strip-first-segment";

export const BASIS = {
  web: "Compared with the whole foundation (default data, no manifest). Figma-only variables and design-data tokens with no Figma variable are outside the share.",
  ios: "Compared with the tokens the iOS manifest resolves, not the whole foundation. Figma-only variables are outside the share.",
  android:
    "Compared with the whole foundation (Android has no manifest). Figma-only variables are outside the share.",
};

export const BASIS_NOTE =
  "The three shares have different baselines and are not coverage figures: compare a file only with its own earlier figures, not with the other files.";

export const DESIGN_DATA_ONLY_NOTE =
  "Design data only is n/a for iOS and Android: the pass that finds it runs only for the web file, so a zero there would mean not computed.";

export const basisOf = (id) => (Object.hasOwn(BASIS, id) ? BASIS[id] : "");

/**
 * Figma-only variables as a whole-number percent of the file's variables
 * (compared + Figma only + skipped). They are outside the matched share, so
 * this puts the unlike bases in view. Null when nothing was compared.
 */
export function figmaOnlyPercent({ figmaOnly, compared, skipped }) {
  const ok = (n) => Number.isFinite(n) && n >= 0;
  if (!ok(figmaOnly) || !ok(compared) || compared === 0) return null;
  const of = compared + figmaOnly + (ok(skipped) ? skipped : 0);
  return { percent: Math.round((100 * figmaOnly) / of), figmaOnly, of };
}
