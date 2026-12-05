// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import "@harness-work/stylesheets/swc.css";
import "@harness-work/stylesheets/typography.css";
import "@harness-work/stylesheets/link.css";
import "@harness-work/stylesheets/global/global-elements.css";
import "@harness-swc/components/badge/swc-badge.ts";
import "@harness-swc/components/button/swc-button.ts";

// Playwright drives this: set the theme, then replace the stage markup.
(window as any).mount = (html: string, theme: string, scale: string) => {
  const root = document.documentElement;
  root.className = `swc-theme--${theme} ${scale === "mobile" ? "swc-theme--sizeL" : "swc-theme--sizeM"}`;
  document.getElementById("stage")!.innerHTML = html;
};
