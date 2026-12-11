// Copyright 2026 Adobe. All rights reserved.
import type { ReactNode } from "react";
import { useBodyTextStyles } from "../src/utils/spectrumChrome";

export function BodyTextStyles({
  colorScheme,
  children,
}: {
  colorScheme: "light" | "dark";
  children: ReactNode;
}) {
  useBodyTextStyles(colorScheme);
  return children;
}
