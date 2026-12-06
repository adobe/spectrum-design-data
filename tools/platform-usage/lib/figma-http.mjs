// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Exit codes: 1 usage/config, 3 network/HTTP, 4 malformed response.
export class FigmaError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function validateToken(token) {
  if (typeof token !== "string" || !/^[\x21-\x7E]+$/.test(token))
    throw new FigmaError(
      1,
      "FIGMA_TOKEN is missing or contains invalid characters",
    );
  return token;
}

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
  validateToken(token);
  // Defense in depth: no error message from below may carry the token.
  const redact = (e) => String(e?.message ?? e).replaceAll(token, "***");
  return async function request(path, { method = "GET" } = {}) {
    if (method !== "GET")
      throw new FigmaError(1, `figma client is read-only: refused ${method}`);
    if (typeof path !== "string" || !ALLOWED.test(path))
      throw new FigmaError(1, "figma client: path not allowed");
    for (let i = 0; i < MAX_TRIES; i++) {
      let res;
      try {
        res = await fetchImpl(host + path, {
          method: "GET",
          redirect: "error",
          signal: AbortSignal.timeout(timeoutMs),
          headers: { "X-Figma-Token": token },
        });
      } catch (e) {
        throw new FigmaError(3, `GET ${path} failed: ${redact(e)}`);
      }
      if (res.status === 429) {
        const ra = Number(res.headers.get("retry-after"));
        if (ra > MAX_RETRY_AFTER_S)
          throw new FigmaError(
            3,
            `GET ${path} failed: Retry-After ${ra}s exceeds ${MAX_RETRY_AFTER_S}s cap`,
          );
        if (i === MAX_TRIES - 1) break;
        await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2 ** i * 1000);
        continue;
      }
      if (!res.ok)
        throw new FigmaError(3, `GET ${path} failed: HTTP ${res.status}`);
      try {
        return await res.json();
      } catch (e) {
        throw new FigmaError(4, `GET ${path}: response is not JSON`);
      }
    }
    throw new FigmaError(
      3,
      `GET ${path} failed: rate limited after ${MAX_TRIES} tries`,
    );
  };
}

// Value of a `FIGMA_TOKEN=` env-file line: quotes and an inline ` # comment` are not part of the token.
export function parseValue(raw) {
  const v = raw.trim();
  const q = v.match(/^(["'])(.*?)\1/);
  return q ? q[2] : v.replace(/\s+#.*$/, "").trim();
}
