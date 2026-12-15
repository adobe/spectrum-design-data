// Copyright 2026 Adobe. All rights reserved.
import { useMemo, useState } from "react";
import { useSetAtom } from "jotai";
import { ActionButton, Heading, PickerItem, Text } from "@react-spectrum/s2";
import Refresh from "@react-spectrum/s2/icons/Refresh";
import { Picker } from "../../components/fields/Picker";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { comparisonSelectionAtom } from "../../features/design-data/comparisonSelection";
import { useAnalysisReference } from "../../features/design-data/useAnalysisReference";
import { useManifestComparison } from "../../features/design-data/useManifestComparison";
import { useAnalysisWork } from "../../features/design-data/useAnalysisWork";
import {
  authoringSummary,
  manifestSummary,
} from "../../features/insights/comparisonSummary";
import { activePageAtom } from "../../state/view/navigation";
import { ComparisonCharts } from "../analysis/ComparisonCharts";

export function LiveComparison() {
  const [source, setSource] = useState<"manifest" | "working">("manifest");
  const reference = useAnalysisReference();
  const manifest = useManifestComparison(
    reference.comparisonReference,
    reference.generation,
    source === "manifest",
    reference.stale,
  );
  const authoring = useAnalysisWork(
    "working",
    source === "working" ? reference.comparisonReference : undefined,
    false,
    reference.stale,
  );
  const navigate = useSetAtom(activePageAtom);
  const setSelection = useSetAtom(comparisonSelectionAtom);
  const work = source === "manifest" ? manifest : authoring;
  const groups = useMemo(
    () =>
      source === "manifest"
        ? manifest.result
          ? manifestSummary(manifest.result, reference.stale)
          : []
        : authoring.result?.report
          ? authoringSummary(authoring.result.report, reference.stale)
          : [],
    [source, manifest.result, authoring.result, reference.stale],
  );
  return (
    <section aria-label="Live Studio comparison">
      <Heading level={2}>Studio comparison</Heading>
      <Picker
        label="Comparison source"
        selectedKey={source}
        onSelectionChange={(key) => {
          if (key === "manifest" || key === "working") setSource(key);
        }}
      >
        <PickerItem id="manifest">Stored Studio manifest</PickerItem>
        <PickerItem id="working">Working authoring</PickerItem>
      </Picker>
      <ActionButton
        aria-label="Refresh reference and manifest"
        onPress={reference.reload}
      >
        <Refresh />
      </ActionButton>
      <p role="status">
        Reference: {reference.status}
        {reference.error && `: ${reference.error}`}
      </p>
      {reference.stale && (
        <p>Last-good reference evidence; current totals are unavailable.</p>
      )}
      <p>
        {source === "manifest"
          ? "Manifest changes and unchanged inherited records are not measures of Studio authoring coverage."
          : "Required mode-value results use the same comparison policies as Migration. Acceptable is not exact agreement."}{" "}
        Do not add counts across independent mode-set groups.
      </p>
      <DerivedContentBoundary
        state={work.state}
        label="Loading Studio comparison"
        error={work.error}
        onRetry={work.retry}
      >
        {source === "manifest" && manifest.result && (
          <>
            <p>
              {manifest.result.source.path} ({manifest.result.source.origin});
              pin {manifest.result.source.foundationVersion}.{" "}
              {manifest.result.entryCount} entries;{" "}
              {
                new Set(manifest.result.entries.map((entry) => entry.target))
                  .size
              }{" "}
              distinct declared targets; {manifest.result.diagnostics.length}{" "}
              SDK diagnostics.
            </p>
            {manifest.result.error && (
              <p role="status">{manifest.result.error}</p>
            )}
            {manifest.result.limitations.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </>
        )}
        <ComparisonCharts
          groups={groups}
          onInspect={(group) => {
            setSelection({
              source,
              foundation: group.foundation,
              modes: group.modes,
            });
            navigate("analysis");
          }}
        />
        {groups.length === 0 && work.state === "ready" && (
          <ActionButton
            onPress={() => {
              setSelection({ source });
              navigate("analysis");
            }}
          >
            <Text>View Migration diagnostics</Text>
          </ActionButton>
        )}
      </DerivedContentBoundary>
    </section>
  );
}
