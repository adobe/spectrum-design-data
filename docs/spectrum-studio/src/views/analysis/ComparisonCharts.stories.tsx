// Copyright 2026 Adobe. All rights reserved.
import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, within } from "@storybook/test";
import { Provider } from "@react-spectrum/s2";
import { DerivedContentBoundary } from "../../components/DerivedContentBoundary";
import { ComparisonCharts } from "./ComparisonCharts";

const meta = {
  title: "Migration/Comparison charts",
  component: ComparisonCharts,
  decorators: [
    (Story) => (
      <Provider colorScheme="light">
        <Story />
      </Provider>
    ),
  ],
  args: {
    onInspect: fn(),
    groups: [
      {
        id: "color",
        label: "color",
        foundation: "color",
        counts: { changed: 2, inherited: 6 },
        total: 8,
        recordIds: [],
      },
      {
        id: "dark",
        label: "colorScheme: dark",
        modes: { colorScheme: "dark" },
        counts: { changed: 1, inherited: 3 },
        total: 4,
        recordIds: [],
      },
    ],
  },
} satisfies Meta<typeof ComparisonCharts>;
export default meta;
type Story = StoryObj<typeof meta>;

export const StoredManifest: Story = {
  name: "Stored manifest",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "View Color" }));
    await expect(args.onInspect).toHaveBeenCalledWith(args.groups[0]);
  },
};
export const WorkingAuthoring: Story = {
  name: "Working authoring",
  args: {
    groups: [
      {
        id: "color",
        label: "color",
        foundation: "color",
        counts: { pass: 4, acceptable: 1, fail: 2, unassessable: 1 },
        total: 8,
        recordIds: [],
      },
    ],
  },
};
export const Partial: Story = {
  args: {
    groups: [
      {
        id: "color",
        label: "color",
        foundation: "color",
        counts: { pass: 0, acceptable: 0, fail: 0, unassessable: 8 },
        total: 8,
        recordIds: [],
      },
    ],
  },
};
export const Stale: Story = {
  args: { groups: [] },
  render: (args) => (
    <>
      <p role="status">Last-good reference; current totals are unavailable.</p>
      <ComparisonCharts {...args} />
    </>
  ),
};
export const Unavailable: Story = {
  render: () => (
    <DerivedContentBoundary
      state="unavailable"
      label="Comparing manifest"
      error="The manifest could not be read."
      onRetry={fn()}
    >
      <span />
    </DerivedContentBoundary>
  ),
};
export const Dark: Story = {
  decorators: [
    (Story) => (
      <Provider colorScheme="dark">
        <Story />
      </Provider>
    ),
  ],
};
