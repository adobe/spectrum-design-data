// Copyright 2026 Adobe. All rights reserved.

/** White or black icon color for a preview surface, matching its text color. */
export function surfaceIconTone(textColor: string | undefined) {
  return textColor?.toLowerCase() === "#ffffff" ? "white" : "black";
}
