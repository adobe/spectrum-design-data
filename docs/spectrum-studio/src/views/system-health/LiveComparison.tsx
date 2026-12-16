// Copyright 2026 Adobe. All rights reserved.
import { useMemo } from "react";
import { useSetAtom } from "jotai";
import { ActionButton, Heading, Text } from "@react-spectrum/s2";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { comparisonSelectionAtom } from "../../features/design-data/comparisonSelection";
import { useAnalysisReport } from "../../features/design-data/useAnalysisReport";
import { manifestSummary } from "../../features/insights/comparisonSummary";
import { activePageAtom } from "../../state/view/navigation";
import { ComparisonCharts } from "../analysis/ComparisonCharts";
import { AnalysisReportStatus } from "../analysis/AnalysisReportStatus";

export function LiveComparison() {
  const work = useAnalysisReport();
  const navigate = useSetAtom(activePageAtom);
  const setSelection = useSetAtom(comparisonSelectionAtom);
  const manifest = work.report?.manifest;
  const stale = work.freshness ? !work.freshness.current : false;
  const groups = useMemo(
    () => (manifest ? manifestSummary(manifest, stale) : []),
    [manifest, stale],
  );
  const source = "manifest" as const;
  return (
    <section aria-label="Studio comparison">
      <Heading level={2}>Studio comparison</Heading>
      <AnalysisReportStatus
        report={work.report}
        freshness={work.freshness}
        onReload={work.retry}
      />
      <p>
        Manifest changes and unchanged inherited records are not measures of
        Studio authoring coverage. Do not add counts across independent mode-set
        groups.
      </p>
      <DerivedContentBoundary
        state={work.state}
        label="Loading the Analysis report"
        error={work.error}
        onRetry={work.retry}
      >
        {manifest && (
          <>
            <p>
              {manifest.source.path} ({manifest.source.origin}); pin{" "}
              {manifest.source.foundationVersion}. {manifest.entryCount}{" "}
              entries;{" "}
              {new Set(manifest.entries.map((entry) => entry.target)).size}{" "}
              distinct declared targets; {manifest.diagnostics.length}{" "}
              diagnostics.
            </p>
            {manifest.error && <p role="status">{manifest.error}</p>}
            {manifest.limitations.map((message) => (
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
