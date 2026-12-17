// Copyright 2026 Adobe. All rights reserved.
export type OverlayAnchor =
  | HTMLElement
  | { getBoundingClientRect: () => DOMRect };

export interface TokenPopoverRequest {
  kind: "token-popover";
  tokenName: string;
  anchor: OverlayAnchor;
  commitLabel?: string;
  onCommit?: () => void;
}

export interface ComponentDialogRequest {
  kind: "component-dialog";
  componentName: string;
  part?: string;
  hotToken?: string;
  drawOptions?: Record<string, string | boolean | number>;
  contextNote?: string;
  onOpenFull?: () => void;
}

export interface TokenDialogRequest {
  kind: "token-dialog";
  tokenName: string;
  neighbors?: readonly string[];
  onCommit?: (name: string) => void;
}

export interface SearchOverlayRequest {
  kind: "search";
}

export type OverlayState =
  | null
  | TokenPopoverRequest
  | ComponentDialogRequest
  | TokenDialogRequest
  | SearchOverlayRequest;
