// Copyright 2026 Adobe. All rights reserved.
import type { ReactNode } from "react";
import s from "../site.module.css";

interface ExternalLinkProps {
  href: string;
  className?: string;
  children: ReactNode;
}

export function ExternalLink({ href, className, children }: ExternalLinkProps) {
  return (
    <a
      className={
        className
          ? `swc-Link swc-Link--quiet swc-Link--standalone ${s.externalLink} ${className}`
          : `swc-Link swc-Link--quiet swc-Link--standalone ${s.externalLink}`
      }
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
      <svg
        className={s.externalIcon}
        viewBox="0 0 12 12"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M3.5 2.5h6v6M9.25 2.75 2.75 9.25"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className={s.srOnly}> (opens in new tab)</span>
    </a>
  );
}
