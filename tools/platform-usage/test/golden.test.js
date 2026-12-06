// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "ava";
import { buildReport, renderMarkdown } from "../lib/report.mjs";
import { input } from "./fixture.js";

const golden = join(dirname(fileURLToPath(import.meta.url)), "golden.txt");

test("markdown report matches the golden file and is deterministic", (t) => {
  const md = renderMarkdown(buildReport(input));
  t.is(md, renderMarkdown(buildReport(input)));
  if (process.env.UPDATE_GOLDEN) writeFileSync(golden, md);
  t.is(md, readFileSync(golden, "utf8"));
});
