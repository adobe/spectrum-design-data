// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Test helper: wait for the go file, try to take the history lock, hold it
// briefly, and report "won" or "lost".
import { existsSync } from "node:fs";
import { acquireLock } from "../lib/validate-history.mjs";

const [file, go] = process.argv.slice(2);
while (!existsSync(go)) {
  // spin until the parent says go, so both children race
}
try {
  const release = acquireLock(file);
  console.log("won");
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
  release();
} catch (e) {
  console.log(/in progress/.test(e.message) ? "lost" : `error ${e.message}`);
}
