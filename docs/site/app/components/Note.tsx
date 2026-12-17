// Copyright 2026 Adobe. All rights reserved.
import type { ReactNode } from "react";
import s from "./Note.module.css";

// A drawing's general note: content that must stay on the sheet but isn't the main task. Lead with
// the rule in bold, then the reason in one or two sentences.
export function Note({
  tone = "info",
  lead,
  children,
}: {
  tone?: "notice" | "info";
  lead: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className={`${s.note} ${tone === "notice" ? s.notice : s.info}`}
      role="note"
    >
      <p className={s.lead}>{lead}</p>
      {children ? <div className={s.body}>{children}</div> : null}
    </div>
  );
}
