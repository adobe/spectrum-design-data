// Copyright 2026 Adobe. All rights reserved.
import type { CSSProperties, ReactNode } from "react";
import type { StaticExplainerId } from "../content/explainers";
import s from "../site.module.css";
import { InfoTip } from "./InfoTip";

// The ruled sheet: cells sit on a gray layer and the grid gap shows it as full hairlines.
export function SheetGrid({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={`${s.grid} ${className}`}>{children}</div>;
}

interface CellProps {
  className?: string;
  // Entrance order within the sheet, for the staggered rise.
  order?: number;
  as?: "div" | "section" | "aside" | "figure";
  label?: string;
  dataSection?: string;
  children: ReactNode;
}

export function Cell({
  className = "",
  order = 0,
  as: Tag = "div",
  label,
  dataSection,
  children,
}: CellProps) {
  return (
    <Tag
      className={`${s.cell} ${s.enter} ${className}`}
      style={{ "--site-order": order } as CSSProperties}
      aria-label={label}
      data-site-section={dataSection}
    >
      {children}
    </Tag>
  );
}

// The caption strip under a drawing: a title and one measured fact.
export function Caption({
  title,
  meta,
}: {
  title: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <figcaption className={s.caption}>
      <span className={s.captionTitle}>{title}</span>
      {meta ? <span className={s.captionMeta}>{meta}</span> : null}
    </figcaption>
  );
}

export function SectionHead({
  title,
  aside,
  order,
  as: Tag = "h2",
  info,
}: {
  title: string;
  aside?: ReactNode;
  order?: number;
  as?: "h1" | "h2";
  // An i button right after the title, explaining it.
  info?: StaticExplainerId;
}) {
  return (
    <Cell className={s.sectionHead} order={order}>
      <Tag className={s.sectionTitle}>
        {title}
        {info ? <InfoTip id={info} label={title} size="s" /> : null}
      </Tag>
      {aside ? <div>{aside}</div> : null}
    </Cell>
  );
}
