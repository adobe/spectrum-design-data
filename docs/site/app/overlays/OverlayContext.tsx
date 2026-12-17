// Copyright 2026 Adobe. All rights reserved.
import { createContext, useContext, type ReactNode } from "react";
import type { Navigate } from "../location";
import type {
  ComponentDialogRequest,
  TokenDialogRequest,
  TokenPopoverRequest,
} from "./types";

export interface OverlayActions {
  openTokenPopover: (request: Omit<TokenPopoverRequest, "kind">) => void;
  openComponentPreview: (request: Omit<ComponentDialogRequest, "kind">) => void;
  openTokenDetail: (request: Omit<TokenDialogRequest, "kind">) => void;
  openSearch: () => void;
  popOverlay: () => void;
  closeOverlay: () => void;
  // Moves to any sheet. In-site links inside popovers and long-form pages use it.
  navigate: Navigate;
}

const noop = () => undefined;

const OverlayContext = createContext<OverlayActions>({
  openTokenPopover: noop,
  openComponentPreview: noop,
  openTokenDetail: noop,
  openSearch: noop,
  popOverlay: noop,
  closeOverlay: noop,
  navigate: noop,
});

export function OverlayProvider({
  value,
  children,
}: {
  value: OverlayActions;
  children: ReactNode;
}) {
  return (
    <OverlayContext.Provider value={value}>{children}</OverlayContext.Provider>
  );
}

export function useOverlays(): OverlayActions {
  return useContext(OverlayContext);
}
