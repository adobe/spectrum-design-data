// Copyright 2026 Adobe. All rights reserved.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue } from "jotai";
import { PAGE_BODY_CLASS, PageHeader } from "../components/PageHeader";
import { editingScaleTypeIdAtom } from "../state/view/logicView";
import { FormulasView } from "../views/logic/FormulasView";
import { ScaleTypeEditorLayout } from "./logic/ScaleTypeEditorLayout";

const pageStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 24,
  height: "full",
  minHeight: 0,
  overflow: "auto",
});
export default function Formulas() {
  const editingScaleTypeId = useAtomValue(editingScaleTypeIdAtom);

  if (editingScaleTypeId !== null)
    return (
      <ScaleTypeEditorLayout
        key={editingScaleTypeId}
        scaleTypeId={editingScaleTypeId}
      />
    );

  return (
    <div className="pageMainContent" data-component="Formulas">
      <div className={`${pageStyles} ${PAGE_BODY_CLASS}`}>
        <PageHeader
          title="Formulas"
          description="Reusable formulas that foundations reference."
        />
        <FormulasView />
      </div>
    </div>
  );
}
