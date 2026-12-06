// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { includeNames } from "../lib/include-names.mjs";

test("keeps usage names that are foundation keys, sorted and unique", (t) => {
  t.deepEqual(
    includeNames(["b", "a", "a", "component-only"], ["a", "b", "c"]),
    {
      tokens: ["a", "b"],
    },
  );
});

test("a foundation key the platform does not use is not declared", (t) => {
  t.deepEqual(includeNames(["a"], ["a", "new-token"]).tokens, ["a"]);
});
