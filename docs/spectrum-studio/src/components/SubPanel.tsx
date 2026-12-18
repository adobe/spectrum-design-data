// Copyright 2026 Adobe. All rights reserved.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtom } from "jotai";
import { useId, useRef, type CSSProperties, type ReactNode } from "react";
import {
  SUB_PANEL_DEFAULT_WIDTH,
  SUB_PANEL_MIN_WIDTH,
  subPanelWidthAtom,
} from "../state/view/navigation";
import { PaneResizer } from "./PaneResizer";
import { usePaneResize } from "./usePaneResize";
import "./SubPanel.css";

const subPanelStyles = style({
  borderWidth: 0,
  borderEndWidth: 1,
  borderStyle: "solid",
  borderColor: "gray-100",
});

export function SubPanel({
  children,
  header,
}: {
  children?: ReactNode;
  /** Pinned above the panel content, such as page breadcrumbs. */
  header?: ReactNode;
}) {
  const [width, setWidth] = useAtom(subPanelWidthAtom);
  const panelRef = useRef<HTMLElement>(null);
  const panelId = useId();
  const resize = usePaneResize({
    paneRef: panelRef,
    width,
    onWidthChange: setWidth,
    minWidth: SUB_PANEL_MIN_WIDTH,
    minRemaining: SUB_PANEL_MIN_WIDTH,
    defaultWidth: SUB_PANEL_DEFAULT_WIDTH,
  });

  return (
    <>
      <aside
        ref={panelRef}
        id={panelId}
        data-component="SubPanel"
        className={`subPanel ${subPanelStyles}`}
        style={
          { "--sub-panel-width": `${resize.paneWidth}px` } as CSSProperties
        }
      >
        {header && <div className="subPanelHeader">{header}</div>}
        {children}
      </aside>
      <PaneResizer resize={resize} paneId={panelId} label="Resize panel" />
    </>
  );
}
