// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { ANDROID } from "./android.mjs";
import { IOS } from "./ios.mjs";
import { RSP } from "./rsp.mjs";
import { SWC } from "./swc.mjs";

export const PLATFORMS = {
  [SWC.id]: SWC,
  [RSP.id]: RSP,
  [IOS.id]: IOS,
  [ANDROID.id]: ANDROID,
};

// Without --only: a remote run covers the platforms that can be read remotely; local-only platforms (private repositories) are left out.
export const defaultIds = (remote) =>
  Object.keys(PLATFORMS).filter((id) => !(remote && PLATFORMS[id].local));
