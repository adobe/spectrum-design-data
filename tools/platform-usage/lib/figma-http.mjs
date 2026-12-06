// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

const MAX_TRIES = 5;
const MAX_RETRY_AFTER_S = 60;
// Only the two endpoints the extractor uses; the regex also rules out "..", "%" and query strings.
const ALLOWED = /^\/v1\/files\/[A-Za-z0-9]+\/(meta|variables\/local)$/;

// GET only: the token also carries write scopes, so any other method is refused here.
export function makeClient({
  token,
  host = "https://api.figma.com",
  timeoutMs = 60_000,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  return async function request(path, { method = "GET" } = {}) {
    if (method !== "GET")
      throw new Error(`figma client is read-only: refused ${method}`);
    if (!ALLOWED.test(path)) throw new Error("figma client: path not allowed");
    for (let i = 0; i < MAX_TRIES; i++) {
      const res = await fetchImpl(host + path, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { "X-Figma-Token": token },
      });
      if (res.status === 429) {
        const ra = Number(res.headers.get("retry-after"));
        if (ra > MAX_RETRY_AFTER_S)
          throw new Error(
            `GET ${path} failed: Retry-After ${ra}s exceeds ${MAX_RETRY_AFTER_S}s cap`,
          );
        await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2 ** i * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`GET ${path} failed: HTTP ${res.status}`);
      return res.json();
    }
    throw new Error(
      `GET ${path} failed: rate limited after ${MAX_TRIES} tries`,
    );
  };
}
