// Copyright 2026 Adobe. All rights reserved.
import { createIcon } from "@react-spectrum/s2";

/** Spectrum 2 has no branch icon, so Studio draws its own in the same style. */
export const BranchIcon = createIcon((props) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    stroke="var(--iconPrimary, currentColor)"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <circle cx="6" cy="4.5" r="2" />
    <circle cx="6" cy="15.5" r="2" />
    <circle cx="14" cy="6.5" r="2" />
    <path d="M6 6.5v7" />
    <path d="M14 8.5c0 3-8 2-8 5" />
  </svg>
));
