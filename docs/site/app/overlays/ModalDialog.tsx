// Copyright 2026 Adobe. All rights reserved.
import { useId, useRef, type CSSProperties, type ReactNode } from "react";
import d from "./ModalDialog.module.css";
import { useNativeModalDialog } from "./useNativeModalDialog";

export interface ModalDialogProps {
  title: ReactNode;
  titleClassName?: string;
  subtitle?: ReactNode;
  headerStart?: ReactNode;
  headerMeta?: ReactNode;
  footer?: ReactNode;
  width?: string;
  dataAttrs?: Record<string, string | undefined>;
  onClose: () => void;
  onCancel?: (event: Event) => void;
  children: ReactNode;
}

export function ModalDialog({
  title,
  titleClassName,
  subtitle,
  headerStart,
  headerMeta,
  footer,
  width,
  dataAttrs,
  onClose,
  onCancel,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useNativeModalDialog(dialogRef, onClose, { onCancel });

  const style = width
    ? ({ "--site-dialog-width": width } as CSSProperties)
    : undefined;
  const dialogProps: Record<string, unknown> = {
    closedby: "any",
    ...dataAttrs,
  };

  return (
    <dialog
      ref={dialogRef}
      className={d.dialog}
      style={style}
      aria-labelledby={titleId}
      {...dialogProps}
    >
      <header className={d.header}>
        <div className={d.headerLeading}>
          {headerStart}
          <div className={d.headerText}>
            <div className={d.titleRow}>
              <h2
                id={titleId}
                className={
                  titleClassName ? `${d.title} ${titleClassName}` : d.title
                }
              >
                {title}
              </h2>
              {headerMeta}
            </div>
            {subtitle ? <p className={d.subtitle}>{subtitle}</p> : null}
          </div>
        </div>
        <swc-close-button
          className={d.close}
          size="m"
          accessibleLabel="Close"
          onClick={() => dialogRef.current?.close()}
        />
      </header>
      <div className={d.body} data-scroll-fade="y">
        {children}
      </div>
      {footer ? <footer className={d.footer}>{footer}</footer> : null}
    </dialog>
  );
}
