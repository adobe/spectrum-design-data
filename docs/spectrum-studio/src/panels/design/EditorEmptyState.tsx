// Copyright 2026 Adobe. All rights reserved.
import { Heading, IllustratedMessage } from "@react-spectrum/s2";
import _3D from "@react-spectrum/s2/illustrations/linear/3D";
import "./DesignPanels.css";

/** The illustrated message an Objects editor shows when nothing is selected. */
export function EditorEmptyState({ heading }: { heading: string }) {
  return (
    <div className="designEmptyState">
      <IllustratedMessage>
        <_3D />
        <Heading>{heading}</Heading>
      </IllustratedMessage>
    </div>
  );
}
