// Copyright 2026 Adobe. All rights reserved.
import { useMemo, useState } from "react";
import { useAtom } from "jotai";
import {
  ActionButton,
  Button,
  Heading,
  PickerItem,
  Text,
} from "@react-spectrum/s2";
import Refresh from "@react-spectrum/s2/icons/Refresh";
import { Picker } from "../../components/fields/Picker";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { comparisonSelectionAtom } from "../../features/design-data/comparisonSelection";
import { useAnalysisReference } from "../../features/design-data/useAnalysisReference";
import { useManifestComparison } from "../../features/design-data/useManifestComparison";
import {
  manifestMarkdown,
  type ManifestComparisonResult,
} from "../../features/design-data/manifestComparison";
import {
  manifestSummary,
  selectComparisonGroup,
} from "../../features/insights/comparisonSummary";
import { ComparisonCharts } from "./ComparisonCharts";
import "./AnalysisView.css";

function download(result: ManifestComparisonResult, format: "json" | "md") {
  const blob = new Blob(
    [
      format === "json"
        ? JSON.stringify(result, null, 2)
        : manifestMarkdown(result),
    ],
    { type: format === "json" ? "application/json" : "text/markdown" },
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `studio-manifest-comparison.${format}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const valueText = (value: unknown) =>
  value === undefined
    ? "Unavailable"
    : typeof value === "string"
      ? value
      : JSON.stringify(value);

export default function ManifestReview() {
  const [selection, setSelection] = useAtom(comparisonSelectionAtom);
  const reference = useAnalysisReference();
  const work = useManifestComparison(
    reference.comparisonReference,
    reference.generation,
    true,
    reference.stale,
  );
  const result = work.result;
  const groups = useMemo(
    () => (result ? manifestSummary(result, reference.stale) : []),
    [result, reference.stale],
  );
  const [selectedId, setSelectedId] = useState<string>();
  const [limit, setLimit] = useState(100);
  const selected =
    selectedId === "all"
      ? undefined
      : (groups.find((group) => group.id === selectedId) ??
        selectComparisonGroup(groups, selection));
  const ids = selected && new Set(selected.recordIds);
  const entries =
    result?.entries.filter((entry) => !ids || ids.has(entry.target)) ?? [];
  const changes =
    result?.changes.filter((row) => !ids || ids.has(row.id)) ?? [];
  const records =
    result?.records.filter(
      (row) => !ids || (row.identity && ids.has(row.identity)),
    ) ?? [];
  return (
    <section className="analysisView" data-component="ManifestReview">
      <header className="analysisHeading">
        <Heading level={1}>Migration analysis</Heading>
        <ActionButton
          aria-label="Refresh reference and manifest"
          onPress={reference.reload}
        >
          <Refresh />
        </ActionButton>
      </header>
      <div className="analysisToolbar">
        <Picker
          label="Comparison source"
          selectedKey="manifest"
          onSelectionChange={(key) => {
            if (key === "defaults" || key === "saved" || key === "working")
              setSelection({ source: key });
          }}
        >
          <PickerItem id="manifest">Stored Studio manifest</PickerItem>
          <PickerItem id="defaults">Shipped defaults</PickerItem>
          <PickerItem id="saved">Saved authoring</PickerItem>
          <PickerItem id="working">Working authoring</PickerItem>
        </Picker>
        <Button
          variant="secondary"
          isDisabled={!result}
          onPress={() => result && download(result, "json")}
        >
          <Text>JSON</Text>
        </Button>
        <Button
          variant="secondary"
          isDisabled={!result}
          onPress={() => result && download(result, "md")}
        >
          <Text>Markdown</Text>
        </Button>
      </div>
      <p>
        Stored platform differences, not a complete Studio authoring inventory.
      </p>
      <p role="status">
        Reference: {reference.status}
        {reference.error && `: ${reference.error}`}
      </p>
      {reference.stale && (
        <p role="status">
          Last-good reference evidence. Chart totals are unavailable.
        </p>
      )}
      <DerivedContentBoundary
        state={work.state}
        label="Comparing Studio manifest"
        error={work.error}
        onRetry={work.retry}
      >
        {result && (
          <>
            <p>
              {result.source.path} ({result.source.origin}); pin:{" "}
              {result.source.foundationVersion ?? "Unavailable"}. Reference:{" "}
              {result.source.reference.version}, revision{" "}
              {result.source.reference.revision}; dirty:{" "}
              {String(result.source.reference.dirty)}.
            </p>
            <p>
              Manifest hash: <code>{result.source.hash}</code>. Reference hash:{" "}
              <code>{result.source.reference.hash}</code>.
            </p>
            {result.limitations.map((message) => (
              <p key={message}>{message}</p>
            ))}
            {result.error && (
              <p role="status" className="analysisError">
                {result.error}
              </p>
            )}
            <Heading level={2}>Manifest diagnostics</Heading>
            {result.diagnostics.length === 0 ? (
              <p>No SDK diagnostics.</p>
            ) : (
              <ul>
                {result.diagnostics.map((diagnostic, index) => (
                  <li key={index}>{valueText(diagnostic)}</li>
                ))}
              </ul>
            )}
            <p>
              {result.entryCount} override entries;{" "}
              {new Set(result.entries.map((entry) => entry.target)).size}{" "}
              distinct declared targets;{" "}
              {result.changes.filter((row) => row.layer === "token").length}{" "}
              changed token records; {new Set(result.resolvedIds).size}{" "}
              SDK-resolved affected token identities. These counts are separate
              and must not be added together.
            </p>
            <Heading level={2}>Foundation and mode comparison</Heading>
            <p>
              Bars count distinct foundation token records. A record can appear
              in several mode-set groups; do not add across axes.
            </p>
            <ComparisonCharts
              groups={groups}
              onInspect={(group) => {
                setSelectedId(group.id);
                setLimit(100);
              }}
            />
            <Picker
              label="Review group"
              selectedKey={selected?.id ?? "all"}
              onSelectionChange={(key) => {
                setSelectedId(String(key));
                setLimit(100);
              }}
            >
              <PickerItem id="all">All records</PickerItem>
              {groups.map((group) => (
                <PickerItem key={group.id} id={group.id}>
                  {group.label}
                </PickerItem>
              ))}
            </Picker>
            <Heading level={2}>Override entries</Heading>
            <p>
              Exact identity targets in the selected group are shown. Query
              targets remain in All records and SDK provenance.
            </p>
            <div className="analysisValueTable">
              <table>
                <thead>
                  <tr>
                    <th>Target</th>
                    <th>Foundation value</th>
                    <th>Manifest value</th>
                    <th>Recorded basis</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.slice(0, limit).map((entry) => (
                    <tr key={entry.index}>
                      <td>{entry.target}</td>
                      <td>{valueText(entry.reference)}</td>
                      <td>{valueText(entry.value)}</td>
                      <td>
                        {valueText(entry.basis)}
                        {entry.basisChanged && " (changed since export)"}
                      </td>
                      <td>{entry.reason ?? "Not provided"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Heading level={2}>SDK changes and provenance</Heading>
            <ul>
              {changes.slice(0, limit).map((row) => (
                <li key={`${row.layer}:${row.id}`}>
                  {row.name}: {row.change}. {valueText(row.fields)}. Manifest
                  entries: {valueText(row.provenance)}
                </li>
              ))}
            </ul>
            <Heading level={2}>Foundation records in this group</Heading>
            <p>
              Unchanged records inherit foundation values; they do not establish
              Studio generation coverage.
            </p>
            <ul>
              {records.slice(0, limit).map((row) => (
                <li key={row.id}>
                  {row.name}: {row.identity}
                </li>
              ))}
            </ul>
            {Math.max(entries.length, changes.length, records.length) >
              limit && (
              <Button
                variant="secondary"
                onPress={() => setLimit((value) => value + 100)}
              >
                <Text>Show more records</Text>
              </Button>
            )}
          </>
        )}
      </DerivedContentBoundary>
    </section>
  );
}
