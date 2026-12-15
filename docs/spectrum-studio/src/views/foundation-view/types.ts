// Copyright 2026 Adobe. All rights reserved.
import type { ReactNode } from "react";

export interface FoundationViewProps {
  header: ReactNode;
  title: string;
  description: string;
  /** Opens another foundation page by id. */
  onNavigate: (id: string) => void;
}
