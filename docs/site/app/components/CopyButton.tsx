// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useRef, useState } from "react";
import s from "./Schedule.module.css";

let lastCopyAnnouncement = "";

// A "Copy" action that confirms in place for two seconds, handles clipboard failures gracefully,
// and keeps its polite live region outside the button element for reliable screen-reader output.
export function CopyButton({
  text,
  label,
  quiet = true,
  children = "Copy",
}: {
  text: string;
  label?: string;
  quiet?: boolean;
  children?: string;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const trigger = async () => {
    window.clearTimeout(timer.current);
    let ok: boolean;
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = false;
    }
    let msg = ok ? "Copied" : "Copy failed";
    if (msg === lastCopyAnnouncement) msg += "\u00A0";
    lastCopyAnnouncement = msg;
    setStatus(ok ? "copied" : "failed");
    setAnnouncement(msg);
    timer.current = window.setTimeout(() => {
      setStatus("idle");
      setAnnouncement("");
    }, 2000);
  };

  const buttonText =
    status === "copied"
      ? "Copied"
      : status === "failed"
        ? "Copy failed"
        : children;
  return (
    <>
      <swc-action-button
        quiet={quiet || undefined}
        size="s"
        className={quiet ? s.copy : undefined}
        accessibleLabel={status === "idle" ? (label ?? children) : buttonText}
        onClick={() => void trigger()}
      >
        {buttonText}
      </swc-action-button>
      <span className={s.srOnly} role="status" aria-live="polite">
        {announcement}
      </span>
    </>
  );
}
