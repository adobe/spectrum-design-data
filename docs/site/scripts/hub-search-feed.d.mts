// Copyright 2026 Adobe. All rights reserved.
import type { SiteLocation } from "../app/location.ts";

export const CANONICAL_SITE_ORIGIN: string;
export const CANONICAL_BASE_PATH: string;
export function resolveCanonicalPath(
  pathname: string,
  hash?: string,
  search?: string,
): SiteLocation | null;
