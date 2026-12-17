// Copyright 2026 Adobe. All rights reserved.
import { parseDetail } from "../../app/location.ts";
import { formatLocation } from "../../app/router.ts";

export function sheetUrl(scene, detail, colorScheme = "light") {
  return formatLocation({
    ...parseDetail(scene, detail),
    colorScheme,
  });
}
