// Copyright 2026 Adobe. All rights reserved.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { PAGE_BODY_CLASS, PageHeader } from "../components/PageHeader";
import { RulesView } from "../views/logic/RulesView";

const pageStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 24,
  height: "full",
  minHeight: 0,
  overflow: "auto",
});

export default function Rules() {
  return (
    <div className="pageMainContent" data-component="Rules">
      <div className={`${pageStyles} ${PAGE_BODY_CLASS}`}>
        <PageHeader
          title="Rules"
          description="System logic and rationale for how styles, sizes, and other design concepts should apply to components."
        />
        <RulesView page="rules" />
      </div>
    </div>
  );
}
