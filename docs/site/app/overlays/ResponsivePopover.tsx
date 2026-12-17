// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useRef, useState, type ReactNode } from "react";
import s from "../site.module.css";
import { ModalDialog } from "./ModalDialog";
import type { OverlayAnchor } from "./types";
import { useIsWideViewport } from "./useIsWideViewport";

export type PopoverCloseSource = "escape" | "outside" | "programmatic";

function isPopoverRegistered(): boolean {
  return (
    typeof customElements !== "undefined" &&
    Boolean(customElements.get("swc-popover"))
  );
}

// Native `popover="auto"` light-dismisses on `pointerup`, firing `swc-close` before the
// trigger's `click` event arrives. Suppress that single trailing click on the same trigger so
// clicking an open trigger closes the popover instead of immediately reopening it.
function suppressTrailingTriggerClick(triggerNode: Element | null) {
  if (!triggerNode || typeof window === "undefined") return;
  const cleanup = () => {
    window.removeEventListener("click", onClick, true);
    window.clearTimeout(timer);
  };
  const onClick = (event: MouseEvent) => {
    cleanup();
    if (triggerNode.isConnected && event.composedPath().includes(triggerNode)) {
      event.stopPropagation();
      event.preventDefault();
    }
  };
  const timer = window.setTimeout(cleanup, 250);
  window.addEventListener("click", onClick, true);
}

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
  >(() => (isPopoverRegistered() ? "ready" : "idle"));
  const popoverRef = useRef<HTMLElementTagNameMap["swc-popover"]>(null);
  const openerRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  const anchorRef = useRef(anchor);
  const restoreRef = useRef(restoreFocusTo);
  useEffect(() => {
    if (!isWide || popoverState === "ready" || popoverState === "loading")
      return;
    if (isPopoverRegistered()) {
      setPopoverState("ready");
      return;
    }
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
    openerRef.current =
      restoreFocusTo ??
      (anchor instanceof Element ? anchor : document.activeElement);
  }, [anchor, anchorKey, restoreFocusTo]);

  const focusTrigger = () => {
    const target =
      restoreRef.current ??
      (anchorRef.current instanceof Element ? anchorRef.current : null) ??
      openerRef.current;
    if (
      target &&
      target.isConnected &&
      "focus" in target &&
      typeof target.focus === "function"
    ) {
      target.focus({ preventScroll: true });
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
      if (source === "outside") {
        const triggerNode =
          restoreRef.current ??
          (anchorRef.current instanceof Element ? anchorRef.current : null);
        suppressTrailingTriggerClick(triggerNode);
      }
      if (source === "escape") {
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

    // Pass a virtual anchor wrapper rather than the raw HTMLElement so swc-popover positions
    // live against the trigger without stripping React's aria-expanded/aria-haspopup on unmount.
    const virtualAnchor = {
      getBoundingClientRect: () => anchor.getBoundingClientRect(),
    };
    let cancelled = false;
    el.triggerElement = virtualAnchor as unknown as HTMLElement;
    void el.updateComplete.then(() => {
      if (cancelled) return;
      el.triggerElement = virtualAnchor as unknown as HTMLElement;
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
    return (
      <span className={s.srOnly} role="alert">
        This panel could not be loaded.
      </span>
    );
  }
  if (popoverState !== "ready") {
    return (
      <span className={s.srOnly} role="status">
        Loading details
      </span>
    );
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
