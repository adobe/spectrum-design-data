// Copyright 2026 Adobe. All rights reserved.
import { Checkbox, Text } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue } from "jotai";
import { useState } from "react";
import {
  generatedElevationAtom,
  resolvedElevationAtom,
} from "../../features/elevation/state";
import { taxonomyDocumentAtom } from "../../features/taxonomy/state";
import { elevationTokenName } from "../../features/elevation/output";
import { FoundationsElementsHeader } from "../FoundationsElementsHeader";
import { ShadowSample } from "./ShadowSample";
import { elementsSurfaceStyleAtom } from "../../state/view/elementsSurface";
import { elementsSurfaceStyles } from "../elementsSurfaceStyles";
import { previewLabelStyles } from "../previewLabelStyles";
import { useNumericRuntime } from "../../features/edit-session/numericContext";
import { useEditorPreview } from "../../features/edit-session/useEditorPreview";
import type { EditorPreviewOutput } from "../../features/edit-session/editorPreviewWork";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { TokenNameTag } from "../../components/tokens/TokenNameTag";

const container = style({
  display: "flex",
  flexDirection: "column",
  gap: 20,
  padding: 16,
  minWidth: 0,
  minHeight: "full",
  overflow: "auto",
});
const list = style({
  display: "flex",
  flexDirection: "column",
  gap: 40,
  padding: 32,
  margin: 0,
  listStyleType: "none",
});
const row = style({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 32,
  minWidth: 0,
});
export function ElevationElements() {
  return useNumericRuntime() ? (
    <LiveElevationElements />
  ) : (
    <AcceptedElevationElements />
  );
}
function LiveElevationElements() {
  const result = useEditorPreview("elevation", null);
  return (
    <DerivedContentBoundary
      state={result.status}
      label="Updating elevation preview"
      error={result.error}
      onRetry={result.retry}
    >
      {result.ready?.value.kind === "elevation" && (
        <ElevationElementsContent data={result.ready.value} />
      )}
    </DerivedContentBoundary>
  );
}
function AcceptedElevationElements() {
  const document = useAtomValue(resolvedElevationAtom);
  const levels = useAtomValue(generatedElevationAtom);
  const registry = useAtomValue(taxonomyDocumentAtom);
  return (
    <ElevationElementsContent
      data={{ kind: "elevation", document, levels, registry }}
    />
  );
}
function ElevationElementsContent({
  data,
}: {
  data: Extract<EditorPreviewOutput, { kind: "elevation" }>;
}) {
  const { document, levels, registry } = data;
  const surfaceStyle = useAtomValue(elementsSurfaceStyleAtom);
  const [showValues, setShowValues] = useState(true);
  return (
    <div className={container} data-component="ElevationElements">
      <FoundationsElementsHeader title="Elevation" />
      <Checkbox isSelected={showValues} onChange={setShowValues}>
        Show values
      </Checkbox>
      {!levels.length && (
        <Text>
          No shadows. Add a shadow in the Elevation panel to create a scale.
        </Text>
      )}
      <ul
        className={`${list} ${elementsSurfaceStyles}`}
        style={{
          ...surfaceStyle,
          colorScheme: surfaceStyle.color === "#000000" ? "light" : "dark",
        }}
        data-elements-surface
        aria-label="Elevation values"
      >
        {levels.map((level) => {
          const name = elevationTokenName(document, level, registry);
          return (
            <li key={level.id} className={row} data-elevation-id={level.id}>
              <ShadowSample shadows={level.shadows} label={`${name} shadow`} />
              <div>
                <Text>
                  <TokenNameTag name={name} />
                  {level.index === 0 ? " (base)" : ""}
                </Text>
                {showValues &&
                  level.shadows.map((shadow) => {
                    const layer = document.layers.find(
                      (item) => item.id === shadow.layerId,
                    )?.label;
                    return (
                      <p
                        key={shadow.layerId}
                        className={previewLabelStyles}
                        data-shadow-values
                      >
                        {level.shadows.length > 1 && layer && (
                          <>
                            {layer}
                            <br />
                          </>
                        )}
                        blur: {shadow.blur}px
                        <br />
                        vertical offset: {shadow.offsetY}px
                        <br />
                        opacity: {shadow.opacity * 100}%
                      </p>
                    );
                  })}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
