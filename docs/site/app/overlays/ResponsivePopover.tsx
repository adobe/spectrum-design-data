// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ModalDialog } from "./ModalDialog";
import type { OverlayAnchor } from "./types";
import { useIsWideViewport } from "./useIsWideViewport";

export type PopoverCloseSource = "escape" | "outside" | "programmatic";

export interface ResponsivePopoverProps {
  anchor: OverlayAnchor;
  anchorKey: string;
  accessibleLabel: string;
  placement?: HTMLElementTagNameMap["swc-popover"]["placement"];
  popoverClassName?: string;
  modalTitle: ReactNode;
  modalTitleClassName?: string;
  modalHeaderMeta?: ReactNode;
  modalFooter?: ReactNode;
  modalWidth?: string;
  modalDataAttrs?: Record<string, string | undefined>;
  restoreFocusTo?: Element | null;
  onClose: (source?: PopoverCloseSource) => void;
  renderPopoverContent: () => ReactNode;
  renderModalContent: () => ReactNode;
}

// Unified responsive popover: renders an anchored <swc-popover> on wide viewports (>= 40rem) and
// falls back to a native <ModalDialog> on narrow viewports, handling trigger wiring and Escape
// focus restoration in one place.
export function ResponsivePopover({
  anchor,
  anchorKey,
  accessibleLabel,
  placement = "bottom",
  popoverClassName,
  modalTitle,
  modalTitleClassName,
  modalHeaderMeta,
  modalFooter,
  modalWidth = "min(30rem, calc(100vw - var(--swc-spacing-400)))",
  modalDataAttrs,
  restoreFocusTo,
  onClose,
  renderPopoverContent,
  renderModalContent,
}: ResponsivePopoverProps) {
  const isWide = useIsWideViewport();
  const [popoverState, setPopoverState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const popoverRef = useRef<HTMLElementTagNameMap["swc-popover"]>(null);
  const openerRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  const anchorRef = useRef(anchor);
  const restoreRef = useRef(restoreFocusTo);
  useEffect(() => {
    if (!isWide || popoverState === "ready" || popoverState === "loading")
      return;
    setPopoverState("loading");
    void import("../swc-popover").then(
      () => setPopoverState("ready"),
      (error) => {
        console.error("Could not load the Spectrum popover.", error);
        setPopoverState("error");
      },
    );
  }, [isWide, popoverState]);
  useEffect(() => {
    onCloseRef.current = onClose;
    anchorRef.current = anchor;
    restoreRef.current = restoreFocusTo;
  });

  useEffect(() => {
    openerRef.current = restoreFocusTo ?? document.activeElement;
  }, [anchor, anchorKey, restoreFocusTo]);

  const focusTrigger = () => {
    const target = restoreRef.current ?? openerRef.current;
    if (
      target &&
      target.isConnected &&
      "focus" in target &&
      typeof target.focus === "function"
    ) {
      target.focus();
    }
  };

  useEffect(() => {
    if (!isWide || popoverState !== "ready") return;
    const el = popoverRef.current;
    if (!el) return;

    const handleClose = (event: Event) => {
      const source = (event as CustomEvent<{ source?: PopoverCloseSource }>)
        .detail?.source;
      if (source === "programmatic") return;
      if (
        source === "escape" &&
        (restoreRef.current || !(anchorRef.current instanceof HTMLElement))
      ) {
        focusTrigger();
      }
      onCloseRef.current(source);
    };

    el.addEventListener("swc-close", handleClose);
    return () => {
      el.removeEventListener("swc-close", handleClose);
    };
  }, [isWide, popoverState]);

  useEffect(() => {
    if (!isWide || popoverState !== "ready") return;
    const el = popoverRef.current;
    if (!el) return;

    let cancelled = false;
    el.triggerElement = anchor as HTMLElement;
    void el.updateComplete.then(() => {
      if (cancelled) return;
      el.triggerElement = anchor as HTMLElement;
      if (!el.open) el.open = true;
    });

    return () => {
      cancelled = true;
    };
  }, [isWide, popoverState, anchor, anchorKey]);

  if (!isWide) {
    return (
      <ModalDialog
        title={modalTitle}
        titleClassName={modalTitleClassName}
        headerMeta={modalHeaderMeta}
        footer={modalFooter}
        width={modalWidth}
        dataAttrs={modalDataAttrs}
        onClose={() => {
          onCloseRef.current("programmatic");
          if (restoreRef.current) {
            queueMicrotask(focusTrigger);
          }
        }}
      >
        {renderModalContent()}
      </ModalDialog>
    );
  }

  if (popoverState === "error") {
    return <div role="alert">This panel could not be loaded.</div>;
  }
  if (popoverState !== "ready") {
    return <div role="status">Loading details</div>;
  }

  return (
    <swc-popover
      ref={popoverRef}
      className={popoverClassName}
      manual
      placement={placement}
      shouldFlip
      size="s"
      accessibleLabel={accessibleLabel}
    >
      {renderPopoverContent()}
    </swc-popover>
  );
}
