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

export default function Formatting() {
  return (
    <div className="pageMainContent" data-component="Formatting">
      <div className={`${pageStyles} ${PAGE_BODY_CLASS}`}>
        <PageHeader
          title="Formatting"
          description="How generated values are rounded and how scale steps are named."
        />
        <RulesView page="formatting" />
      </div>
    </div>
  );
}
