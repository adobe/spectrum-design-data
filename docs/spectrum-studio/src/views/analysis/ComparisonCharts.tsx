// Copyright 2026 Adobe. All rights reserved.
import { Button, Text } from "@react-spectrum/s2";
import { StackedBar } from "../../components/StackedBar";
import type { BarTone } from "../../features/impact/segments";
import {
  comparisonLabels,
  type ComparisonGroup,
} from "../../features/insights/comparisonSummary";
import { termLabel } from "../../features/taxonomy/termPresentation";
import "./ComparisonCharts.css";

const tones: Record<string, BarTone> = {
  changed: "orange",
  inherited: "gray",
  pass: "green",
  acceptable: "orange",
  fail: "red",
  unassessable: "gray",
};

export function ComparisonCharts({
  groups,
  onInspect,
}: {
  groups: ComparisonGroup[];
  onInspect: (group: ComparisonGroup) => void;
}) {
  return (
    <div className="comparisonCharts">
      {groups.length === 0 && <p>Comparison totals are unavailable.</p>}
      {groups.map((group) => {
        const summary = Object.entries(group.counts)
          .map(([key, count]) => `${count} ${comparisonLabels[key] ?? key}`)
          .join(", ");
        return (
          <section key={group.id} className="comparisonChart">
            <h3>{group.foundation ? termLabel(group.label) : group.label}</h3>
            {group.total ? (
              <StackedBar
                aria-label={`${group.label}: ${summary}. Total ${group.total}.`}
                segments={Object.entries(group.counts)
                  .filter(([, count]) => count > 0)
                  .map(([id, count]) => ({
                    id,
                    label: comparisonLabels[id] ?? id,
                    fraction: count / group.total,
                    tone: tones[id] ?? "gray",
                  }))}
              />
            ) : (
              <p>No required values; percentage unavailable.</p>
            )}
            <p>
              {summary}. Total: {group.total}.
            </p>
            <Button variant="secondary" onPress={() => onInspect(group)}>
              <Text>
                View {group.foundation ? termLabel(group.label) : group.label}
              </Text>
            </Button>
          </section>
        );
      })}
    </div>
  );
}
