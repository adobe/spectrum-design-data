// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useId, useRef, useState } from "react";
import {
  EXPLAINERS,
  type Explainer,
  type StaticExplainerId,
} from "../content/explainers";
import { useOverlays } from "../overlays/OverlayContext";
import site from "../site.module.css";
import { ExternalLink } from "./ExternalLink";
import s from "./InfoTip.module.css";

function isPopoverRegistered(): boolean {
  return (
    typeof customElements !== "undefined" &&
    Boolean(customElements.get("swc-popover"))
  );
}

type InfoTipProps = {
  // The visible label it explains, for "About <label>" on the button.
  label: string;
  size?: "xs" | "s";
  kind?: "info" | "help";
} & (
  | { id: StaticExplainerId; explainer?: never }
  | { explainer: Explainer; id?: never }
);

function InfoGlyph({ kind }: { kind: "info" | "help" }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M10 1a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 1.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15Z"
      />
      {kind === "info" ? (
        <>
          <circle cx="10" cy="6.25" r="1.1" fill="currentColor" />
          <rect
            x="9.25"
            y="8.5"
            width="1.5"
            height="6"
            rx="0.75"
            fill="currentColor"
          />
        </>
      ) : (
        <>
          <path
            d="M7.6 7.6a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.9-1.1 1.6v.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="10" cy="14.4" r="1" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

// Spectrum contextual help: a quiet icon button that loads its title, body, and optional link on
// demand when the user opens it.
export function InfoTip({
  label,
  size = "xs",
  kind = "info",
  ...rest
}: InfoTipProps) {
  const entry: Explainer = rest.explainer ?? EXPLAINERS[rest.id];
  const buttonId = useId();
  const popoverRef = useRef<HTMLElementTagNameMap["swc-popover"]>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [popoverState, setPopoverState] = useState<
    "idle" | "loading" | "ready" | "error"
  >(() => (isPopoverRegistered() ? "ready" : "idle"));
  const { navigate } = useOverlays();
  const close = () => {
    if (popoverRef.current) popoverRef.current.open = false;
    setIsOpen(false);
  };
  useEffect(() => {
    if (!isOpen || popoverState !== "idle") return;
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
  }, [isOpen, popoverState]);
  useEffect(() => {
    if (popoverState !== "ready") return;
    const popover = popoverRef.current;
    if (!popover) return;
    const handleClose = () => setIsOpen(false);
    popover.addEventListener("swc-close", handleClose);
    return () => popover.removeEventListener("swc-close", handleClose);
  }, [popoverState]);
  const toggle = () => {
    if (isOpen) {
      close();
      return;
    }
    if (popoverState === "error") setPopoverState("idle");
    setIsOpen(true);
  };
  return (
    <span className={s.anchor}>
      <swc-action-button
        id={buttonId}
        className={`${s.button} ${size === "s" ? s.buttonS : ""}`}
        quiet
        size={size}
        accessibleLabel={`About ${label}`}
        aria-expanded={isOpen}
        onClick={toggle}
        data-site-infotip=""
      >
        <swc-icon slot="icon">
          <InfoGlyph kind={kind} />
        </swc-icon>
      </swc-action-button>
      {isOpen && popoverState === "loading" ? (
        <span className={site.srOnly} role="status">
          Loading explanation
        </span>
      ) : null}
      {isOpen && popoverState === "error" ? (
        <span className={site.srOnly} role="alert">
          This explanation could not be loaded.
        </span>
      ) : null}
      {isOpen && popoverState === "ready" ? (
        <swc-popover
          ref={popoverRef}
          for={buttonId}
          accessibleLabel={entry.title}
          placement="bottom-start"
          open
        >
          <span className={s.body}>
            <span className={`swc-Title swc-Title--sizeS ${s.title}`}>
              {entry.title}
            </span>
            <span className={s.text}>{entry.body}</span>
            {entry.link ? (
              "href" in entry.link ? (
                <ExternalLink href={entry.link.href}>
                  {entry.link.label}
                </ExternalLink>
              ) : (
                <button
                  type="button"
                  className={s.link}
                  onClick={() => {
                    const to = (
                      entry.link as { to: Parameters<typeof navigate>[0] }
                    ).to;
                    close();
                    navigate(to);
                  }}
                >
                  {entry.link.label}
                </button>
              )
            ) : null}
          </span>
        </swc-popover>
      ) : null}
    </span>
  );
}
