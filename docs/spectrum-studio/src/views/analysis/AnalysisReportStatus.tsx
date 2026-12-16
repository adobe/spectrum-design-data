// Copyright 2026 Adobe. All rights reserved.
import { ActionButton, Text } from "@react-spectrum/s2";
import Refresh from "@react-spectrum/s2/icons/Refresh";
import {
  ANALYSIS_REPORT_REFRESH,
  type StoredAnalysisReport,
} from "../../features/design-data/analysisReport";

/** When the report was made, from what, and how to refresh it. */
export function AnalysisReportStatus({
  report,
  freshness,
  onReload,
}: {
  report?: StoredAnalysisReport;
  freshness?: { current: boolean; reasons: string[] };
  onReload: () => void;
}) {
  return (
    <div role="status" className="analysisProvenance">
      {report && (
        <p>
          Report made {new Date(report.stamps.generatedAt).toLocaleString()}{" "}
          from design-data main {report.stamps.mainRevision.slice(0, 12)} with{" "}
          {report.stamps.cliVersion}.
        </p>
      )}
      {freshness && !freshness.current && (
        <>
          <p className="analysisError">
            This report is out of date. {freshness.reasons.join(" ")}
          </p>
          <p>
            To refresh it, run <code>{ANALYSIS_REPORT_REFRESH}</code>
          </p>
        </>
      )}
      <ActionButton aria-label="Reload report" onPress={onReload}>
        <Refresh />
        <Text>Reload report</Text>
      </ActionButton>
    </div>
  );
}
