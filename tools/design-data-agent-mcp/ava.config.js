// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// read.test.js timed out in 3 of 74 attempts on AVA's default 10 s timeout.
export default {
  timeout: "2m",
  files: ["test/**/*.test.js"],
  verbose: true,
  environmentVariables: { NODE_ENV: "test" },
};
